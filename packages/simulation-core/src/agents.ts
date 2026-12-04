import type { AgentState, EntityId, PlayerState, Vector3, WorldSnapshot } from '@zgt/shared-types'
import { MAX_PASS_SPEED, MIN_PASS_SPEED } from './ball.ts'
import type { Simulation } from './world.ts'

/**
 * Contrato entre el núcleo y la inteligencia de los jugadores. El núcleo no sabe cómo decide
 * un agente: recibe un `AgentController` al crear la simulación, le pregunta cada tick qué
 * quiere hacer cada agente y aplica la respuesta con sus propios límites físicos. Así la IA
 * vive en otro paquete (player-ai) y no puede saltarse la física.
 */

/** Rapidez máxima de un agente, m/s (un sprint de élite ronda los 9–10). */
export const AGENT_MAX_SPEED = 8
/** Rapidez máxima conduciendo el balón, m/s. */
export const AGENT_DRIBBLE_SPEED = 6
/** Aceleración (y frenada) máxima, m/s². */
export const AGENT_MAX_ACCEL = 5
/** Un agente controla un balón suelto o interceptado a esta distancia de su trayectoria, m. */
export const INTERCEPT_RADIUS = 0.6
/** Un agente roba el balón al rival que lo conduce a esta distancia del balón, m. */
export const TACKLE_RADIUS = 0.5
/** Tras cualquier toque, nadie puede robar ni el que pateó recuperar el balón durante estos ticks. */
export const TOUCH_COOLDOWN_TICKS = 30
/** Quien pierde el balón en un robo tarda esto en poder robarlo de vuelta (se rehace del choque). */
export const TACKLE_RECOVERY_TICKS = 90

export interface AgentKick {
  /** Punto del suelo al que se patea. */
  readonly target: { readonly x: number; readonly z: number }
  readonly speed: number
  /** Destinatario (pase) o null (tiro o pase al espacio). */
  readonly to: EntityId | null
}

export interface AgentIntent {
  /** Velocidad deseada en el suelo, m/s. El núcleo limita rapidez y aceleración. */
  readonly velocity: { readonly x: number; readonly z: number }
  /** Solo se aplica si el agente tiene el balón en ese tick. */
  readonly kick?: AgentKick
}

export interface AgentContext {
  readonly sim: Simulation
  /** Estado del tick anterior: lo que el agente percibe. */
  readonly snapshot: WorldSnapshot
  readonly self: PlayerState
  /** Su decisión vigente. */
  readonly memory: AgentState
}

export interface AgentDecision {
  readonly state: AgentState
  readonly intent: AgentIntent
}

/** Debe ser una función pura y determinista de su contexto. */
export type AgentController = (context: AgentContext) => AgentDecision

export const initialAgentState = (id: EntityId): AgentState =>
  Object.freeze({ id, action: 'idle', targetPlayer: null, targetPoint: null, utility: 0, decidedAt: -1 })

const finite = (v: number) => (Number.isFinite(v) ? v : 0)

/**
 * Mueve a un agente un tick hacia la velocidad que pide, sin superar la aceleración ni la
 * rapidez máximas, y sin salir del campo más `margin`. Valores no finitos cuentan como 0.
 */
export function integrateAgent(
  p: PlayerState,
  wanted: { x: number; z: number },
  dt: number,
  maxSpeed: number,
  bounds: { x: number; z: number },
): { position: Vector3; velocity: Vector3 } {
  let wx = finite(wanted.x)
  let wz = finite(wanted.z)
  const ws = Math.hypot(wx, wz)
  if (ws > maxSpeed) {
    wx = (wx / ws) * maxSpeed
    wz = (wz / ws) * maxSpeed
  }
  let dx = wx - p.velocity.x
  let dz = wz - p.velocity.z
  const dv = Math.hypot(dx, dz)
  const maxDv = AGENT_MAX_ACCEL * dt
  if (dv > maxDv) {
    dx = (dx / dv) * maxDv
    dz = (dz / dv) * maxDv
  }
  let vx = p.velocity.x + dx
  let vz = p.velocity.z + dz
  let x = p.position.x + vx * dt
  let z = p.position.z + vz * dt
  if (Math.abs(x) > bounds.x) {
    x = Math.sign(x) * bounds.x
    vx = 0
  }
  if (Math.abs(z) > bounds.z) {
    z = Math.sign(z) * bounds.z
    vz = 0
  }
  return { position: { x, y: p.position.y, z }, velocity: { x: vx, y: 0, z: vz } }
}

/** Patada pedida por un agente, saneada: null si no es utilizable. */
export function sanitizeKick(kick: AgentKick | undefined): AgentKick | null {
  if (!kick || !Number.isFinite(kick.target.x) || !Number.isFinite(kick.target.z) || !Number.isFinite(kick.speed)) return null
  return { target: kick.target, speed: Math.min(MAX_PASS_SPEED, Math.max(MIN_PASS_SPEED, kick.speed)), to: kick.to }
}
