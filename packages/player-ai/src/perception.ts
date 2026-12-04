import type { BallState, EntityId, PlayerState, WorldSnapshot } from '@zgt/shared-types'
import { INTERCEPT_RADIUS, nextSpeed, type AgentContext } from '@zgt/simulation-core'
import { clamp01, dist, ground, lerp, segmentDistance, type P } from './geometry.ts'
import { teamPlan, type TeamPlan } from './team.ts'

/** Rapidez de carrera que la IA pide (el núcleo permite algo más: margen para separarse). */
export const RUN_SPEED = 7
/** Tiempo de reacción que se suma al estimar quién llega antes a un balón, s. */
const REACTION = 0.15
/** Horizonte de predicción del balón suelto, s. */
const HORIZON = 4
/** A esta distancia de un rival ya no hay presión. */
const PRESSURE_RADIUS = 6

/**
 * Quién tiene el balón desde el punto de vista del agente. Un pase en vuelo cuenta para el
 * equipo del destinatario.
 */
export type Possession = 'self' | 'team' | 'opponent' | 'loose' | 'dead'

export interface Intercept {
  /** Dónde alcanza el jugador el balón. */
  readonly point: P
  /** Cuándo, en segundos desde ahora. */
  readonly time: number
}

/** Lo que un agente sabe del mundo en un tick. Todo sale del snapshot anterior. */
export interface Perception {
  readonly snapshot: WorldSnapshot
  /** Tick que se está calculando (el siguiente al snapshot). */
  readonly tick: number
  readonly dt: number
  readonly self: PlayerState
  readonly ball: BallState
  /** +1 si ataca hacia +X (local), -1 si hacia -X. */
  readonly dir: 1 | -1
  readonly goal: P
  readonly ownGoal: P
  readonly possession: Possession
  /** Quien tiene el balón o va a recibirlo, si alguien. */
  readonly focus: PlayerState | null
  /** El pase en vuelo va hacia mí. */
  readonly incoming: boolean
  readonly teammates: readonly PlayerState[]
  readonly opponents: readonly PlayerState[]
  /** Agentes de mi equipo, yo incluido, en el orden del snapshot (para repartirse tareas). */
  readonly teamAgents: readonly PlayerState[]
  /** 0 sin rivales cerca, 1 con un rival encima. */
  readonly pressure: number
  /** Plan de mi equipo: fase, forma y tareas. Es el mismo para todos sus agentes. */
  readonly plan: TeamPlan
}

export function perceive({ sim, snapshot, self }: AgentContext): Perception {
  const { ball, pitch } = snapshot
  const dir = self.team === 'home' ? 1 : -1
  const byId = (id: EntityId | null) => (id === null ? null : (snapshot.players.find((p) => p.id === id) ?? null))
  const focus = byId(ball.owner) ?? byId(ball.receiver)
  const possession: Possession = !ball.inPlay
    ? 'dead'
    : focus === null
      ? 'loose'
      : focus.id === self.id
        ? ball.owner === self.id
          ? 'self'
          : 'loose'
        : focus.team === self.team
          ? 'team'
          : 'opponent'
  const teammates = snapshot.players.filter((p) => p.team === self.team && p.id !== self.id)
  const opponents = snapshot.players.filter((p) => p.team !== self.team)
  const nearestOpponent = Math.min(Infinity, ...opponents.map((o) => dist(o.position, self.position)))
  return {
    snapshot,
    tick: snapshot.tick + 1,
    dt: sim.timestep,
    self,
    ball,
    dir,
    goal: { x: (dir * pitch.length) / 2, z: 0 },
    ownGoal: { x: (-dir * pitch.length) / 2, z: 0 },
    possession,
    focus,
    incoming: ball.inPlay && ball.owner === null && ball.receiver === self.id,
    teammates,
    opponents,
    teamAgents: snapshot.players.filter((p) => p.team === self.team && sim.agentIds.includes(p.id)),
    pressure: 1 - clamp01(nearestOpponent / PRESSURE_RADIUS),
    plan: teamPlan(sim, snapshot, self.team),
  }
}

/**
 * Primer punto de la trayectoria del balón al que el jugador puede llegar a tiempo,
 * integrando el rodar del balón tick a tick con la misma física que el núcleo. Si no
 * llega antes de que se pare (o del horizonte), el punto final y el tiempo que tarda.
 */
export function intercept(player: PlayerState, ball: BallState, dt: number): Intercept {
  const me = ground(player.position)
  let pos = ground(ball.position)
  const reach = (p: P) => Math.max(0, dist(me, p) - INTERCEPT_RADIUS) / RUN_SPEED + REACTION
  if (ball.owner !== null) return { point: pos, time: reach(pos) }
  let speed = Math.hypot(ball.velocity.x, ball.velocity.z)
  const ux = speed > 0 ? ball.velocity.x / speed : 0
  const uz = speed > 0 ? ball.velocity.z / speed : 0
  const steps = Math.round(HORIZON / dt)
  for (let i = 1; i <= steps && speed > 0; i++) {
    speed = nextSpeed(speed, dt)
    pos = { x: pos.x + ux * speed * dt, z: pos.z + uz * speed * dt }
    if (reach(pos) <= i * dt) return { point: pos, time: i * dt }
  }
  return { point: pos, time: reach(pos) }
}

/** El que antes llega al balón entre `players`; a igual tiempo, el primero de la lista. */
export function fastestTo(players: readonly PlayerState[], ball: BallState, dt: number): { player: PlayerState; at: Intercept } | null {
  let best: { player: PlayerState; at: Intercept } | null = null
  for (const player of players) {
    const at = intercept(player, ball, dt)
    if (!best || at.time < best.at.time) best = { player, at }
  }
  return best
}

/** Las líneas de pase y tiro empiezan a esta distancia del balón: el que presiona encima no las tapa todas. */
const LANE_START = 1.5

/** 0 si un rival corta la línea a–b, 1 si el rival más cercano a ella está a 3 m o más. */
export function laneClearance(a: P, b: P, opponents: readonly PlayerState[]): number {
  const length = dist(a, b)
  const start = length > LANE_START ? lerp(a, b, LANE_START / length) : b
  const d = Math.min(Infinity, ...opponents.map((o) => segmentDistance(start, b, o.position)))
  return clamp01((d - 0.6) / 2.4)
}

/** 0 con un rival encima, 1 con el rival más cercano a 8 m o más. */
export function openness(p: P, opponents: readonly PlayerState[]): number {
  return clamp01(Math.min(Infinity, ...opponents.map((o) => dist(o.position, p))) / 8)
}
