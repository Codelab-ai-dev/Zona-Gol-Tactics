import type { EntityId, PlayerState, WorldSnapshot } from '@zgt/shared-types'
import { INTERCEPT_RADIUS, nextSpeed } from '@zgt/simulation-core'
import { timeToReach, type P } from './reach.ts'

/** Estado de una línea de pase según su margen (ver docs/metrics.md). */
export type LaneStatus = 'open' | 'risky' | 'blocked'

/** Con menos margen que este, la línea es arriesgada, s. */
export const RISKY_MARGIN = 0.4

export interface PassingLane {
  readonly from: EntityId
  readonly to: EntityId
  /** Donde está el balón. */
  readonly start: P
  /** Donde está el destinatario. */
  readonly end: P
  readonly distance: number
  /** Velocidad de pase supuesta, m/s. */
  readonly speed: number
  /** Cuándo llegaría el balón; null si se para antes. */
  readonly ballTime: number | null
  /**
   * Ventaja del balón sobre el rival que mejor corta la línea: mínimo, a lo largo del
   * recorrido, de (llegada del rival al punto − paso del balón por él), s. Infinity sin rivales.
   */
  readonly margin: number
  /** Ese rival, si lo hay. */
  readonly interceptor: EntityId | null
  readonly status: LaneStatus
}

/** Velocidad supuesta de un pase de `distance` metros: más fuerte cuanto más lejos (la de la IA). */
export const lanePassSpeed = (distance: number) => Math.min(25, Math.max(8, 8 + 0.5 * distance))

/** Estado de una línea con ese margen y ese tiempo de llegada. */
export function laneStatus(margin: number, ballTime: number | null): LaneStatus {
  if (ballTime === null || margin <= 0) return 'blocked'
  return margin <= RISKY_MARGIN ? 'risky' : 'open'
}

/**
 * Una línea de pase: el balón rueda tick a tick con la física del núcleo hacia el
 * destinatario y, en cada posición, se compara con lo que tarda cada rival en ponerse a
 * INTERCEPT_RADIUS de ella.
 */
export function passingLane(from: PlayerState, start: P, to: PlayerState, opponents: readonly PlayerState[], timestep: number): PassingLane {
  const end = { x: to.position.x, z: to.position.z }
  const distance = Math.hypot(end.x - start.x, end.z - start.z)
  const speed = lanePassSpeed(distance)
  const ux = distance > 0 ? (end.x - start.x) / distance : 0
  const uz = distance > 0 ? (end.z - start.z) / distance : 0
  let margin = Infinity
  let interceptor: EntityId | null = null
  const check = (s: number, t: number) => {
    const point = { x: start.x + ux * s, z: start.z + uz * s }
    for (const o of opponents) {
      const m = timeToReach(o, point, INTERCEPT_RADIUS) - t
      if (m < margin) {
        margin = m
        interceptor = o.id
      }
    }
  }
  let s = 0
  let v = speed
  let tick = 0
  let ballTime: number | null = null
  check(0, 0)
  while (distance > 0) {
    v = nextSpeed(v, timestep)
    if (v === 0) break
    tick++
    s = Math.min(distance, s + v * timestep)
    check(s, tick * timestep)
    if (s >= distance) {
      ballTime = tick * timestep
      break
    }
  }
  if (distance === 0) ballTime = 0
  return { from: from.id, to: to.id, start, end, distance, speed, ballTime, margin, interceptor, status: laneStatus(margin, ballTime) }
}

const cache = new WeakMap<WorldSnapshot, Map<number, readonly PassingLane[]>>()

/**
 * Líneas de pase de quien tiene el balón a cada compañero, en el orden del snapshot.
 * Vacío si el balón está suelto o muerto. Se guarda por snapshot (la caché no cambia nada).
 */
export function passingLanes(snapshot: WorldSnapshot, timestep: number): readonly PassingLane[] {
  let byStep = cache.get(snapshot)
  if (!byStep) {
    byStep = new Map()
    cache.set(snapshot, byStep)
  }
  const cached = byStep.get(timestep)
  if (cached) return cached
  const { ball, players } = snapshot
  const carrier = ball.inPlay && ball.owner !== null ? players.find((p) => p.id === ball.owner) : undefined
  const lanes = carrier
    ? players
        .filter((p) => p.team === carrier.team && p.id !== carrier.id)
        .map((mate) =>
          Object.freeze(
            passingLane(
              carrier,
              { x: ball.position.x, z: ball.position.z },
              mate,
              players.filter((p) => p.team !== carrier.team),
              timestep,
            ),
          ),
        )
    : []
  const frozen = Object.freeze(lanes)
  byStep.set(timestep, frozen)
  return frozen
}
