/**
 * Tipos de dominio compartidos entre el núcleo de simulación y las apps.
 *
 * Convenciones: metros, plano de suelo X/Z con Y hacia arriba, cancha centrada en el
 * origen. El tiempo interno es un número entero de ticks; los segundos solo aparecen
 * en los bordes de la API.
 */

export interface Vector3 {
  readonly x: number
  readonly y: number
  readonly z: number
}

export type TeamId = 'home' | 'away'

export type PlayerRole = 'goalkeeper' | 'outfield'

export type EntityId = string

export interface PitchConfig {
  /** Largo sobre el eje X, en metros. */
  readonly length: number
  /** Ancho sobre el eje Z, en metros. */
  readonly width: number
}

export interface SimulationConfig {
  /** Paso fijo de simulación en segundos (1/60 por defecto). */
  readonly timestep: number
  /** Semilla del generador aleatorio; la misma semilla reproduce la misma partida. */
  readonly seed: number
}

export interface PlayerState {
  readonly id: EntityId
  readonly team: TeamId
  readonly number: number
  readonly role: PlayerRole
  readonly position: Vector3
}

export interface BallState {
  readonly position: Vector3
  readonly velocity: Vector3
}

export const SCENARIO_SCHEMA_VERSION = 1

export interface Scenario {
  readonly schemaVersion: typeof SCENARIO_SCHEMA_VERSION
  readonly id: string
  readonly name: string
  readonly pitch: PitchConfig
  readonly simulation: SimulationConfig
  readonly players: readonly PlayerState[]
  readonly ball: BallState
}

/** Estado inmutable del mundo en un tick; es lo único que ve el renderizador. */
export interface WorldSnapshot {
  readonly tick: number
  readonly pitch: PitchConfig
  readonly players: readonly PlayerState[]
  readonly ball: BallState
}
