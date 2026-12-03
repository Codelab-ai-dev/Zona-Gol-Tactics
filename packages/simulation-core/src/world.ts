import type {
  BallState,
  EntityId,
  PlayerState,
  Scenario,
  Score,
  SimulationEvent,
  Vector3,
  WorldSnapshot,
} from '@zgt/shared-types'
import { BALL_RADIUS, DRIBBLE_DISTANCE, nextSpeed, RECEIVE_RADIUS, ticksToCover } from './ball.ts'
import { GOAL_SIZE } from './pitch.ts'
import { compileTracks, scriptEndTick, trackPosition, type Track } from './script.ts'
import { secondsToTicks } from './time.ts'

// Copias explícitas en vez de structuredClone: el núcleo no depende de APIs del navegador ni de Node.
const vec = (v: Vector3): Vector3 => Object.freeze({ x: v.x, y: v.y, z: v.z })
const ZERO = vec({ x: 0, y: 0, z: 0 })
const NO_EVENTS: readonly SimulationEvent[] = Object.freeze([])

// Solo copia los campos de estado: el guion (`path`) del escenario no forma parte del snapshot.
const copyPlayer = (p: PlayerState, position: Vector3 = p.position): PlayerState =>
  Object.freeze({ id: p.id, team: p.team, number: p.number, role: p.role, position: vec(position) })

const makeBall = (b: BallState): BallState =>
  Object.freeze({
    position: vec(b.position),
    velocity: vec(b.velocity),
    owner: b.owner,
    receiver: b.receiver,
    inPlay: b.inPlay,
  })

/** Snapshot inicial (tick 0). Es una copia profunda y congelada: el escenario original no se toca. */
export function createInitialSnapshot(scenario: Scenario): WorldSnapshot {
  const owner = scenario.ball.owner ?? null
  return Object.freeze({
    tick: 0,
    pitch: Object.freeze({ length: scenario.pitch.length, width: scenario.pitch.width }),
    players: Object.freeze(scenario.players.map((p) => copyPlayer(p))),
    ball: makeBall({
      position: scenario.ball.position,
      // Un balón con dueño va con él: su velocidad inicial no se usa.
      velocity: owner ? ZERO : scenario.ball.velocity,
      owner,
      receiver: null,
      inPlay: true,
    }),
    score: Object.freeze({ home: 0, away: 0 }),
    events: NO_EVENTS,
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
  /** Tick del último movimiento o pase guionizado; 0 si no hay guion. */
  readonly endTick: number
}

/** Prepara un escenario ya validado (ver validateScenario). */
export function createSimulation(scenario: Scenario): Simulation {
  const timestep = scenario.simulation.timestep
  const tracks = compileTracks(scenario)
  const passes = new Map<number, CompiledPass>()
  for (const p of scenario.passes ?? []) {
    const tick = secondsToTicks(p.time, timestep)
    passes.set(tick, Object.freeze({ tick, speed: p.speed, to: p.to ?? null, target: p.target ? Object.freeze({ ...p.target }) : null }))
  }
  return Object.freeze({
    scenario,
    timestep,
    initial: createInitialSnapshot(scenario),
    tracks,
    passes,
    endTick: Math.max(scriptEndTick(tracks), ...passes.keys()),
  })
}

/** Posición en el suelo de un jugador en cualquier tick, según su guion. */
function groundPositionAt(sim: Simulation, id: EntityId, tick: number): { x: number; z: number } {
  const track = sim.tracks.get(id)
  if (track) return trackPosition(track, tick)
  const p = sim.initial.players.find((q) => q.id === id)!
  return { x: p.position.x, z: p.position.z }
}

/**
 * Punto al que apuntar un pase a un jugador en movimiento: donde estará cuando llegue el
 * balón. Se refina unas pocas veces con el mismo integrador que la simulación.
 */
function leadTarget(sim: Simulation, to: EntityId, origin: Vector3, speed: number, kickTick: number) {
  let target = groundPositionAt(sim, to, kickTick)
  for (let i = 0; i < 6; i++) {
    const ticks = ticksToCover(Math.hypot(target.x - origin.x, target.z - origin.z), speed, sim.timestep)
    if (ticks === null) break // no llega: se apunta a la última estimación
    const next = groundPositionAt(sim, to, kickTick + ticks - 1)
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

/** Patada del pase programado en este tick, si lo hay y el balón está en juego. */
function kick(sim: Simulation, ball: BallState, tick: number): BallUpdate {
  const pass = sim.passes.get(tick)
  if (!pass || !ball.inPlay || (pass.to !== null && pass.to === ball.owner)) return { ball, events: [] }
  const origin = ball.position
  const aim = pass.to !== null ? leadTarget(sim, pass.to, origin, pass.speed, tick) : pass.target!
  const dx = aim.x - origin.x
  const dz = aim.z - origin.z
  const distance = Math.hypot(dx, dz)
  const passEvent: SimulationEvent = { type: 'pass', tick, from: ball.owner, to: pass.to }
  if (distance < 1e-6) {
    // Sin dirección posible: el destinatario ya está sobre el balón; un punto así no se patea.
    if (pass.to === null) return { ball, events: [] }
    return {
      ball: { ...ball, velocity: ZERO, owner: pass.to, receiver: null },
      events: [passEvent, { type: 'reception', tick, player: pass.to }],
    }
  }
  const velocity = { x: (dx / distance) * pass.speed, y: 0, z: (dz / distance) * pass.speed }
  return { ball: { ...ball, velocity, owner: null, receiver: pass.to }, events: [passEvent] }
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
  const dead: BallState = { position: at, velocity: ZERO, owner: null, receiver: null, inPlay: false }
  if (tGoal <= tTouch && Math.abs(at.z) <= GOAL_SIZE.width / 2 - BALL_RADIUS) {
    return { ball: dead, events: [{ type: 'goal', tick, team: at.x > 0 ? 'home' : 'away' }] }
  }
  return { ball: dead, events: [{ type: 'out', tick, line: tGoal <= tTouch ? 'goal' : 'touch' }] }
}

/** El destinatario controla el balón si su trayectoria de este tick le pasa al alcance. */
function receive(ball: BallState, from: Vector3, players: readonly PlayerState[], tick: number): BallUpdate {
  if (!ball.inPlay || ball.owner !== null || ball.receiver === null) return { ball, events: [] }
  const r = players.find((p) => p.id === ball.receiver)!.position
  if (segmentDistance(from, ball.position, r) > RECEIVE_RADIUS) return { ball, events: [] }
  return {
    ball: { ...ball, velocity: ZERO, owner: ball.receiver, receiver: null },
    events: [{ type: 'reception', tick, player: ball.receiver }],
  }
}

/**
 * Avanza exactamente un tick de paso fijo. Es una función pura: el mismo snapshot produce
 * siempre el mismo resultado y el anterior no se modifica. Orden dentro del tick:
 * jugadores → pase programado → movimiento del balón → líneas (gol/fuera) → recepción.
 */
export function step(sim: Simulation, snapshot: WorldSnapshot): WorldSnapshot {
  const tick = snapshot.tick + 1
  const players = Object.freeze(
    snapshot.players.map((p) => {
      const track = sim.tracks.get(p.id)
      if (!track) return p
      const { x, z } = trackPosition(track, tick)
      return x === p.position.x && z === p.position.z ? p : copyPlayer(p, { x, y: p.position.y, z })
    }),
  )

  let ball = snapshot.ball
  const events: SimulationEvent[] = []
  if (ball.inPlay) {
    const kicked = kick(sim, ball, tick)
    events.push(...kicked.events)
    const from = kicked.ball.position
    const crossed = lines(sim, from, roll(sim, kicked.ball, snapshot, players), tick)
    events.push(...crossed.events)
    const received = receive(crossed.ball, from, players, tick)
    events.push(...received.events)
    ball = received.ball === snapshot.ball ? ball : makeBall(received.ball)
  }

  let score = snapshot.score
  for (const e of events) if (e.type === 'goal') score = Object.freeze({ ...score, [e.team]: score[e.team] + 1 }) as Score

  return Object.freeze({
    tick,
    pitch: snapshot.pitch,
    players,
    ball,
    score,
    events: events.length ? Object.freeze([...snapshot.events, ...events.map((e) => Object.freeze(e))]) : snapshot.events,
  })
}

/** El balón ya no se moverá por sí solo: está muerto, parado o con un dueño quieto. */
export function ballSettled(sim: Simulation, snapshot: WorldSnapshot): boolean {
  const { ball } = snapshot
  if (!ball.inPlay) return true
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
      return prev === p ? p : { ...p, position: lerpVec(prev.position, p.position, t) }
    }),
    ball: { ...to.ball, position: lerpVec(from.ball.position, to.ball.position, t) },
  }
}
