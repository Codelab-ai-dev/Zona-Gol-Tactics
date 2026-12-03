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

/**
 * Punto de paso de un movimiento guionizado. El jugador llega a (x, z) en `time` segundos
 * desde el inicio, moviéndose en línea recta y a velocidad constante desde el punto anterior
 * (el primero parte de su posición inicial). Tras el último, se queda quieto.
 */
export interface PathKeyframe {
  readonly time: number
  readonly x: number
  readonly z: number
}

/** Jugador tal como se define en un escenario: estado inicial y, opcionalmente, su guion. */
export interface ScenarioPlayer extends PlayerState {
  readonly path?: readonly PathKeyframe[]
}

export interface BallState {
  /** Centro del balón. Rueda por el suelo: `y` se mantiene (no hay balones aéreos en v0.1). */
  readonly position: Vector3
  /** m/s. */
  readonly velocity: Vector3
  /** Jugador que lo conduce; mientras tanto el balón va pegado delante de él. */
  readonly owner: EntityId | null
  /** Destinatario del último pase: lo controla al pasar a su alcance. */
  readonly receiver: EntityId | null
  /** Falso tras un gol o al salir del campo: el balón se queda quieto y se ignoran los pases. */
  readonly inPlay: boolean
}

/** Balón tal como se define en un escenario. */
export interface ScenarioBall {
  readonly position: Vector3
  readonly velocity: Vector3
  /** Jugador que tiene el balón al empezar. */
  readonly owner?: EntityId
}

/**
 * Pase o tiro guionizado: en `time` segundos el balón sale desde donde esté, a `speed` m/s,
 * hacia un jugador (`to`, con el pase adelantado a donde estará) o hacia un punto (`target`).
 * Exactamente uno de los dos.
 */
export interface ScriptedPass {
  readonly time: number
  readonly speed: number
  readonly to?: EntityId
  readonly target?: { readonly x: number; readonly z: number }
}

export type SimulationEvent =
  | { readonly type: 'pass'; readonly tick: number; readonly from: EntityId | null; readonly to: EntityId | null }
  | { readonly type: 'reception'; readonly tick: number; readonly player: EntityId }
  /** `team` es el equipo que marca. El local ataca hacia +X y el visitante hacia -X. */
  | { readonly type: 'goal'; readonly tick: number; readonly team: TeamId }
  | { readonly type: 'out'; readonly tick: number; readonly line: 'touch' | 'goal' }

export const SCENARIO_SCHEMA_VERSION = 1

export interface Scenario {
  readonly schemaVersion: typeof SCENARIO_SCHEMA_VERSION
  readonly id: string
  readonly name: string
  readonly pitch: PitchConfig
  readonly simulation: SimulationConfig
  /** `path`, `ball.owner` y `passes` son opcionales y compatibles hacia atrás: no cambian la versión del esquema. */
  readonly players: readonly ScenarioPlayer[]
  readonly ball: ScenarioBall
  readonly passes?: readonly ScriptedPass[]
}

export type Score = Readonly<Record<TeamId, number>>

/** Estado inmutable del mundo en un tick; es lo único que ve el renderizador. */
export interface WorldSnapshot {
  readonly tick: number
  readonly pitch: PitchConfig
  readonly players: readonly PlayerState[]
  readonly ball: BallState
  readonly score: Score
  /** Todos los eventos desde el tick 0, en orden. Solo cambia de referencia cuando hay uno nuevo. */
  readonly events: readonly SimulationEvent[]
}
