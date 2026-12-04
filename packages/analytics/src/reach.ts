import type { PlayerState } from '@zgt/shared-types'
import { AGENT_MAX_SPEED } from '@zgt/simulation-core'

/** Punto del suelo (X largo, Z ancho), en metros. */
export interface P {
  readonly x: number
  readonly z: number
}

/** Tiempo de reacción supuesto: durante él, el jugador sigue con su velocidad actual, s. */
export const REACTION_TIME = 0.3
/** Rapidez supuesta de un jugador que va a por un punto: la máxima del núcleo, m/s. */
export const RUN_SPEED = AGENT_MAX_SPEED

/**
 * Tiempo que tarda un jugador en llegar a `point` (a `radius` metros de él): reacciona
 * siguiendo su velocidad actual y luego corre en línea recta a RUN_SPEED. Es el modelo de
 * tiempo de llegada habitual en el control del espacio (simplificado: sin aceleración ni giro).
 */
export function timeToReach(player: PlayerState, point: P, radius = 0): number {
  const x = player.position.x + player.velocity.x * REACTION_TIME
  const z = player.position.z + player.velocity.z * REACTION_TIME
  return REACTION_TIME + Math.max(0, Math.hypot(point.x - x, point.z - z) - radius) / RUN_SPEED
}
