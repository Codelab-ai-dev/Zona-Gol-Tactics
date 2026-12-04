import type {
  AgentState,
  BallState,
  EntityId,
  PlayerState,
  Scenario,
  Score,
  SimulationEvent,
  Vector3,
  WorldSnapshot,
} from '@zgt/shared-types'
import {
  AGENT_DRIBBLE_SPEED,
  AGENT_MAX_SPEED,
  initialAgentState,
  integrateAgent,
  INTERCEPT_RADIUS,
  sanitizeKick,
  TACKLE_RADIUS,
  TACKLE_RECOVERY_TICKS,
  TOUCH_COOLDOWN_TICKS,
  type AgentController,
  type AgentIntent,
  type AgentKick,
} from './agents.ts'
import { BALL_RADIUS, DRIBBLE_DISTANCE, nextSpeed, RECEIVE_RADIUS, ticksToCover } from './ball.ts'
import { GOAL_SIZE } from './pitch.ts'
import { compileTracks, scriptEndTick, trackPosition, type Track } from './script.ts'
import { secondsToTicks } from './time.ts'
import { MAX_SCRIPT_SECONDS, PATH_MARGIN } from './validation.ts'

// Copias explícitas en vez de structuredClone: el núcleo no depende de APIs del navegador ni de Node.
const vec = (v: Vector3): Vector3 => Object.freeze({ x: v.x, y: v.y, z: v.z })
const ZERO = vec({ x: 0, y: 0, z: 0 })
const NO_EVENTS: readonly SimulationEvent[] = Object.freeze([])

// Solo copia los campos de estado: el guion (`path`, `controller`) del escenario no forma parte del snapshot.
const makePlayer = (p: PlayerState | Scenario['players'][number], position: Vector3, velocity: Vector3): PlayerState =>
  Object.freeze({ id: p.id, team: p.team, number: p.number, role: p.role, position: vec(position), velocity: velocity === ZERO ? ZERO : vec(velocity) })

const makeBall = (b: BallState): BallState =>
  Object.freeze({
    position: vec(b.position),
    velocity: vec(b.velocity),
    owner: b.owner,
    receiver: b.receiver,
    lastTouch: b.lastTouch ? Object.freeze({ player: b.lastTouch.player, tick: b.lastTouch.tick }) : null,
    inPlay: b.inPlay,
  })

/** Snapshot inicial (tick 0). Es una copia profunda y congelada: el escenario original no se toca. */
export function createInitialSnapshot(scenario: Scenario): WorldSnapshot {
  const owner = scenario.ball.owner ?? null
  return Object.freeze({
    tick: 0,
    pitch: Object.freeze({ length: scenario.pitch.length, width: scenario.pitch.width }),
    players: Object.freeze(scenario.players.map((p) => makePlayer(p, p.position, ZERO))),
    ball: makeBall({
      position: scenario.ball.position,
      // Un balón con dueño va con él: su velocidad inicial no se usa.
      velocity: owner ? ZERO : scenario.ball.velocity,
      owner,
      receiver: null,
      lastTouch: owner ? { player: owner, tick: 0 } : null,
      inPlay: true,
    }),
    score: Object.freeze({ home: 0, away: 0 }),
    events: NO_EVENTS,
    agents: Object.freeze(scenario.players.filter((p) => p.controller === 'agent').map((p) => initialAgentState(p.id))),
  })
}

/** Pase ya convertido a ticks. */
export interface CompiledPass {
  readonly tick: number
  readonly speed: number
  readonly to: EntityId | null
  readonly target: { readonly x: number; readonly z: number } | null
}

/** Escenario preparado para simular: datos inmutables que no cambian durante la reproducción. */
export interface Simulation {
  readonly scenario: Scenario
  /** Paso fijo en segundos. */
  readonly timestep: number
  readonly initial: WorldSnapshot
  readonly tracks: ReadonlyMap<EntityId, Track>
  /** Pases por tick (la validación garantiza como mucho uno por tick). */
  readonly passes: ReadonlyMap<number, CompiledPass>
  /**
   * Sin agentes: tick del último movimiento o pase guionizado (0 si no hay guion).
   * Con agentes: el límite de duración (MAX_SCRIPT_SECONDS), porque la jugada no tiene un final escrito.
   */
  readonly endTick: number
  /** Jugadores con `controller: "agent"`, en el orden de `players`. */
  readonly agentIds: readonly EntityId[]
  /** Quién decide por los agentes. Sin controlador se quedan quietos. */
  readonly agents: AgentController
}

export interface SimulationOptions {
  /** Inteligencia de los jugadores con `controller: "agent"` (por ejemplo, la de @zgt/player-ai). */
  readonly agents?: AgentController
}

/** Controlador por defecto: no decide nada y frena. */
const idleController: AgentController = ({ memory }) => ({ state: memory, intent: { velocity: { x: 0, z: 0 } } })

/** Prepara un escenario ya validado (ver validateScenario). */
export function createSimulation(scenario: Scenario, options: SimulationOptions = {}): Simulation {
  const timestep = scenario.simulation.timestep
  const tracks = compileTracks(scenario)
  const passes = new Map<number, CompiledPass>()
  for (const p of scenario.passes ?? []) {
    const tick = secondsToTicks(p.time, timestep)
    passes.set(tick, Object.freeze({ tick, speed: p.speed, to: p.to ?? null, target: p.target ? Object.freeze({ ...p.target }) : null }))
  }
  const agentIds = Object.freeze(scenario.players.filter((p) => p.controller === 'agent').map((p) => p.id))
  const scriptEnd = Math.max(scriptEndTick(tracks), ...passes.keys())
  return Object.freeze({
    scenario,
    timestep,
    initial: createInitialSnapshot(scenario),
    tracks,
    passes,
    endTick: agentIds.length ? Math.max(scriptEnd, secondsToTicks(MAX_SCRIPT_SECONDS, timestep)) : scriptEnd,
    agentIds,
    agents: options.agents ?? idleController,
  })
}

/** Posición en el suelo de un jugador en cualquier tick: según su guion, o la actual si no lo sigue. */
function groundPositionAt(sim: Simulation, players: readonly PlayerState[], id: EntityId, tick: number): { x: number; z: number } {
  const track = sim.tracks.get(id)
  if (track) return trackPosition(track, tick)
  const p = players.find((q) => q.id === id)!
  return { x: p.position.x, z: p.position.z }
}

/**
 * Punto al que apuntar un pase a un jugador guionizado en movimiento: donde estará cuando
 * llegue el balón. Se refina unas pocas veces con el mismo integrador que la simulación.
 * A un agente se le apunta a donde está: él mismo va a buscar el balón.
 */
function leadTarget(sim: Simulation, players: readonly PlayerState[], to: EntityId, origin: Vector3, speed: number, kickTick: number) {
  let target = groundPositionAt(sim, players, to, kickTick)
  if (!sim.tracks.has(to)) return target
  for (let i = 0; i < 6; i++) {
    const ticks = ticksToCover(Math.hypot(target.x - origin.x, target.z - origin.z), speed, sim.timestep)
    if (ticks === null) break // no llega: se apunta a la última estimación
    const next = groundPositionAt(sim, players, to, kickTick + ticks - 1)
    if (next.x === target.x && next.z === target.z) break
    target = next
  }
  return target
}

/** Distancia en el suelo del punto `c` al segmento a–b. */
function segmentDistance(a: Vector3, b: Vector3, c: { x: number; z: number }): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const len2 = dx * dx + dz * dz
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((c.x - a.x) * dx + (c.z - a.z) * dz) / len2)) : 0
  return Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z)
}

type BallUpdate = { ball: BallState; events: SimulationEvent[] }
const touch = (player: EntityId, tick: number) => ({ player, tick })

/** Golpea el balón hacia `aim`. Sin dirección posible, un pase llega en el acto y un tiro no sale. */
function strike(ball: BallState, aim: { x: number; z: number }, speed: number, to: EntityId | null, tick: number): BallUpdate {
  const origin = ball.position
  const dx = aim.x - origin.x
  const dz = aim.z - origin.z
  const distance = Math.hypot(dx, dz)
  const passEvent: SimulationEvent = { type: 'pass', tick, from: ball.owner, to }
  const lastTouch = ball.owner !== null ? touch(ball.owner, tick) : ball.lastTouch
  if (distance < 1e-6) {
    if (to === null) return { ball, events: [] }
    return {
      ball: { ...ball, velocity: ZERO, owner: to, receiver: null, lastTouch: touch(to, tick) },
      events: [passEvent, { type: 'reception', tick, player: to }],
    }
  }
  const velocity = { x: (dx / distance) * speed, y: 0, z: (dz / distance) * speed }
  return { ball: { ...ball, velocity, owner: null, receiver: to, lastTouch }, events: [passEvent] }
}

/**
 * Patada del tick: la que pide el agente que tiene el balón o, si el balón no lo tiene un
 * agente, el pase programado para este tick.
 */
function kick(sim: Simulation, ball: BallState, players: readonly PlayerState[], agentKick: AgentKick | null, tick: number): BallUpdate {
  if (!ball.inPlay) return { ball, events: [] }
  if (ball.owner !== null && sim.agentIds.includes(ball.owner)) {
    if (!agentKick || agentKick.to === ball.owner) return { ball, events: [] }
    const to = agentKick.to !== null && players.some((p) => p.id === agentKick.to) ? agentKick.to : null
    return strike(ball, agentKick.target, agentKick.speed, to, tick)
  }
  const pass = sim.passes.get(tick)
  if (!pass || (pass.to !== null && pass.to === ball.owner)) return { ball, events: [] }
  const aim = pass.to !== null ? leadTarget(sim, players, pass.to, ball.position, pass.speed, tick) : pass.target!
  return strike(ball, aim, pass.speed, pass.to, tick)
}

/** Movimiento del tick: pegado a su dueño o rodando con rozamiento. */
function roll(sim: Simulation, ball: BallState, before: WorldSnapshot, players: readonly PlayerState[]): BallState {
  const dt = sim.timestep
  if (ball.owner !== null) {
    const now = players.find((p) => p.id === ball.owner)!.position
    const prev = before.players.find((p) => p.id === ball.owner)!.position
    const mx = now.x - prev.x
    const mz = now.z - prev.z
    const moved = Math.hypot(mx, mz)
    // El balón se coloca delante, en la dirección de la carrera; al girar, el desfase se suaviza.
    const ox = ball.position.x - prev.x
    const oz = ball.position.z - prev.z
    const wantX = moved > 1e-9 ? (mx / moved) * DRIBBLE_DISTANCE : ox
    const wantZ = moved > 1e-9 ? (mz / moved) * DRIBBLE_DISTANCE : oz
    const position = { x: now.x + ox + (wantX - ox) * 0.2, y: ball.position.y, z: now.z + oz + (wantZ - oz) * 0.2 }
    const velocity = { x: (position.x - ball.position.x) / dt, y: 0, z: (position.z - ball.position.z) / dt }
    return { ...ball, position, velocity }
  }
  const { x: vx, z: vz } = ball.velocity
  const speed = Math.hypot(vx, vz)
  if (speed === 0) return ball
  const next = nextSpeed(speed, dt)
  if (next === 0) return { ...ball, velocity: ZERO }
  const k = next / speed
  const velocity = { x: vx * k, y: 0, z: vz * k }
  return { ...ball, velocity, position: { x: ball.position.x + velocity.x * dt, y: ball.position.y, z: ball.position.z + velocity.z * dt } }
}

/**
 * Gol o fuera: el balón entero cruza una línea (su centro, a un radio más allá). Se usa el
 * punto exacto de cruce dentro del tick. No se modelan postes ni larguero (balón a ras de suelo).
 */
function lines(sim: Simulation, from: Vector3, ball: BallState, tick: number): BallUpdate {
  const { length, width } = sim.initial.pitch
  const halfL = length / 2 + BALL_RADIUS
  const halfW = width / 2 + BALL_RADIUS
  const to = ball.position
  const crossAt = (a: number, b: number, limit: number) =>
    Math.abs(b) > limit ? Math.min(1, Math.max(0, (Math.sign(b) * limit - a) / (b - a || 1))) : Infinity
  const tGoal = crossAt(from.x, to.x, halfL)
  const tTouch = crossAt(from.z, to.z, halfW)
  const t = Math.min(tGoal, tTouch)
  if (t === Infinity) return { ball, events: [] }
  const at = { x: from.x + (to.x - from.x) * t, y: to.y, z: from.z + (to.z - from.z) * t }
  const dead: BallState = { position: at, velocity: ZERO, owner: null, receiver: null, lastTouch: ball.lastTouch, inPlay: false }
  if (tGoal <= tTouch && Math.abs(at.z) <= GOAL_SIZE.width / 2 - BALL_RADIUS) {
    return { ball: dead, events: [{ type: 'goal', tick, team: at.x > 0 ? 'home' : 'away' }] }
  }
  return { ball: dead, events: [{ type: 'out', tick, line: tGoal <= tTouch ? 'goal' : 'touch' }] }
}

/** El que acaba de golpear el balón no puede volver a controlarlo ni robarlo enseguida. */
const cooling = (ball: BallState, id: EntityId, tick: number) =>
  ball.lastTouch !== null && ball.lastTouch.player === id && tick - ball.lastTouch.tick < TOUCH_COOLDOWN_TICKS

/** El más cercano a `point` entre los candidatos a `radius`; a igual distancia, el primero en `players`. */
function nearest(players: readonly PlayerState[], candidates: (p: PlayerState) => boolean, distance: (p: PlayerState) => number, radius: number) {
  let best: PlayerState | null = null
  let bestD = Infinity
  for (const p of players) {
    if (!candidates(p)) continue
    const d = distance(p)
    if (d <= radius && d < bestD) {
      best = p
      bestD = d
    }
  }
  return best
}

/**
 * Control de un balón suelto o en vuelo. Primero el destinatario del pase (a RECEIVE_RADIUS);
 * si no, el agente más cercano a su trayectoria (a INTERCEPT_RADIUS): si iba dirigido a
 * otro, es una interceptación.
 */
function receive(sim: Simulation, ball: BallState, from: Vector3, players: readonly PlayerState[], tick: number): BallUpdate {
  if (!ball.inPlay || ball.owner !== null) return { ball, events: [] }
  const take = (player: EntityId, type: 'reception' | 'interception'): BallUpdate => ({
    ball: { ...ball, velocity: ZERO, owner: player, receiver: null, lastTouch: touch(player, tick) },
    events: [{ type, tick, player }],
  })
  if (ball.receiver !== null) {
    const r = players.find((p) => p.id === ball.receiver)!
    if (!cooling(ball, r.id, tick) && segmentDistance(from, ball.position, r.position) <= RECEIVE_RADIUS) return take(r.id, 'reception')
  }
  const agent = nearest(
    players,
    (p) => sim.agentIds.includes(p.id) && !cooling(ball, p.id, tick),
    (p) => segmentDistance(from, ball.position, p.position),
    INTERCEPT_RADIUS,
  )
  if (!agent) return { ball, events: [] }
  return take(agent.id, ball.receiver === null || ball.receiver === agent.id ? 'reception' : 'interception')
}

/** Quien perdió el balón en un robo hace menos de TACKLE_RECOVERY_TICKS, si alguien. */
function recovering(events: readonly SimulationEvent[], tick: number): EntityId | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!
    if (tick - e.tick >= TACKLE_RECOVERY_TICKS) return null
    if (e.type === 'tackle') return e.from
  }
  return null
}

/**
 * Un agente rival pegado al balón se lo quita a quien lo conduce, pasado el tiempo de gracia
 * del último toque. Quien acaba de perderlo en un robo no puede devolverlo enseguida.
 */
function tackle(sim: Simulation, ball: BallState, players: readonly PlayerState[], events: readonly SimulationEvent[], tick: number): BallUpdate {
  if (!ball.inPlay || ball.owner === null) return { ball, events: [] }
  if (ball.lastTouch !== null && tick - ball.lastTouch.tick < TOUCH_COOLDOWN_TICKS) return { ball, events: [] }
  const owner = players.find((p) => p.id === ball.owner)!
  const shaken = recovering(events, tick)
  const tackler = nearest(
    players,
    (p) => p.team !== owner.team && p.id !== shaken && sim.agentIds.includes(p.id),
    (p) => Math.hypot(p.position.x - ball.position.x, p.position.z - ball.position.z),
    TACKLE_RADIUS,
  )
  if (!tackler) return { ball, events: [] }
  return {
    ball: { ...ball, velocity: ZERO, owner: tackler.id, receiver: null, lastTouch: touch(tackler.id, tick) },
    events: [{ type: 'tackle', tick, player: tackler.id, from: owner.id }],
  }
}

/** Pregunta a cada agente qué quiere hacer, a partir del snapshot anterior (lo que perciben). */
function decide(sim: Simulation, snapshot: WorldSnapshot) {
  const states: AgentState[] = []
  const intents = new Map<EntityId, AgentIntent>()
  snapshot.agents.forEach((memory) => {
    const self = snapshot.players.find((p) => p.id === memory.id)!
    const { state, intent } = sim.agents({ sim, snapshot, self, memory })
    // El controlador no puede cambiar la identidad del agente.
    states.push(state.id === memory.id ? state : memory)
    intents.set(memory.id, intent)
  })
  return { states, intents }
}

const sameAgent = (a: AgentState, b: AgentState) =>
  a.action === b.action &&
  a.targetPlayer === b.targetPlayer &&
  a.utility === b.utility &&
  a.decidedAt === b.decidedAt &&
  a.targetPoint?.x === b.targetPoint?.x &&
  a.targetPoint?.z === b.targetPoint?.z

const freezeAgent = (a: AgentState): AgentState =>
  Object.freeze({
    id: a.id,
    action: a.action,
    targetPlayer: a.targetPlayer,
    targetPoint: a.targetPoint ? Object.freeze({ x: a.targetPoint.x, z: a.targetPoint.z }) : null,
    utility: a.utility,
    decidedAt: a.decidedAt,
  })

/**
 * Avanza exactamente un tick de paso fijo. Es una función pura: el mismo snapshot produce
 * siempre el mismo resultado y el anterior no se modifica. Orden dentro del tick:
 * decisiones de los agentes (sobre el snapshot anterior) → jugadores → patada (del agente
 * con balón o pase programado) → movimiento del balón → líneas (gol/fuera) → control o
 * interceptación → robo.
 */
export function step(sim: Simulation, snapshot: WorldSnapshot): WorldSnapshot {
  const tick = snapshot.tick + 1
  const dt = sim.timestep
  const { states, intents } = decide(sim, snapshot)
  const bounds = { x: snapshot.pitch.length / 2 + PATH_MARGIN, z: snapshot.pitch.width / 2 + PATH_MARGIN }

  const players = Object.freeze(
    snapshot.players.map((p) => {
      const intent = intents.get(p.id)
      if (intent) {
        const max = snapshot.ball.owner === p.id ? AGENT_DRIBBLE_SPEED : AGENT_MAX_SPEED
        const next = integrateAgent(p, intent.velocity, dt, max, bounds)
        return makePlayer(p, next.position, next.velocity)
      }
      const track = sim.tracks.get(p.id)
      if (!track) return p.velocity === ZERO ? p : makePlayer(p, p.position, ZERO)
      const { x, z } = trackPosition(track, tick)
      if (x === p.position.x && z === p.position.z && p.velocity === ZERO) return p
      const velocity = { x: (x - p.position.x) / dt, y: 0, z: (z - p.position.z) / dt }
      return makePlayer(p, { x, y: p.position.y, z }, x === p.position.x && z === p.position.z ? ZERO : velocity)
    }),
  )

  let ball = snapshot.ball
  const events: SimulationEvent[] = []
  if (ball.inPlay) {
    const owner = ball.owner
    const kicked = kick(sim, ball, players, owner !== null ? sanitizeKick(intents.get(owner)?.kick) : null, tick)
    events.push(...kicked.events)
    const from = kicked.ball.position
    const crossed = lines(sim, from, roll(sim, kicked.ball, snapshot, players), tick)
    events.push(...crossed.events)
    const received = receive(sim, crossed.ball, from, players, tick)
    events.push(...received.events)
    const tackled = tackle(sim, received.ball, players, snapshot.events, tick)
    events.push(...tackled.events)
    ball = tackled.ball === snapshot.ball ? ball : makeBall(tackled.ball)
  }

  let score = snapshot.score
  for (const e of events) if (e.type === 'goal') score = Object.freeze({ ...score, [e.team]: score[e.team] + 1 }) as Score

  const agents = states.some((a, i) => a !== snapshot.agents[i] && !sameAgent(a, snapshot.agents[i]!))
    ? Object.freeze(states.map((a, i) => (sameAgent(a, snapshot.agents[i]!) ? snapshot.agents[i]! : freezeAgent(a))))
    : snapshot.agents

  return Object.freeze({
    tick,
    pitch: snapshot.pitch,
    players,
    ball,
    score,
    events: events.length ? Object.freeze([...snapshot.events, ...events.map((e) => Object.freeze(e))]) : snapshot.events,
    agents,
  })
}

/**
 * La jugada ha terminado: el balón está muerto, o parado o con un dueño quieto pasado el
 * final del guion. Con agentes, el balón en juego nunca se da por quieto (los agentes van a
 * por él); la jugada acaba con gol o fuera, o al llegar al límite de duración.
 */
export function ballSettled(sim: Simulation, snapshot: WorldSnapshot): boolean {
  const { ball } = snapshot
  if (!ball.inPlay) return true
  if (sim.agentIds.length) return snapshot.tick >= sim.endTick
  if (ball.owner !== null) return snapshot.tick >= sim.endTick
  return ball.velocity.x === 0 && ball.velocity.z === 0
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerpVec = (a: Vector3, b: Vector3, t: number): Vector3 =>
  a === b ? a : { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) }

/**
 * Estado intermedio entre dos snapshots consecutivos para dibujar entre ticks
 * (`alpha` 0 = `from`, 1 = `to`). Solo sirve para mostrar: nunca vuelve a la simulación.
 * Ambos snapshots deben venir de la misma simulación (mismos jugadores en el mismo orden).
 * Marcador, eventos y estado discreto del balón son los de `to`.
 */
export function interpolateSnapshots(from: WorldSnapshot, to: WorldSnapshot, alpha: number): WorldSnapshot {
  const t = Math.min(1, Math.max(0, alpha))
  if (t === 1 || from === to) return to
  return {
    ...to,
    players: to.players.map((p, i) => {
      const prev = from.players[i]!
      if (prev.id !== p.id) throw new Error(`snapshots incompatibles: ${prev.id} ≠ ${p.id}`)
      return prev === p ? p : { ...p, position: lerpVec(prev.position, p.position, t), velocity: lerpVec(prev.velocity, p.velocity, t) }
    }),
    ball: { ...to.ball, position: lerpVec(from.ball.position, to.ball.position, t) },
  }
}
