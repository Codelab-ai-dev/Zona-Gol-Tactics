import type { AgentState } from '@zgt/shared-types'
import type { AgentController, AgentIntent } from '@zgt/simulation-core'
import { choose, options, shouldDecide } from './decide.ts'
import { perceive } from './perception.ts'
import { steer } from './steering.ts'

/**
 * Inteligencia individual de los jugadores, en tres capas:
 * percepción (qué pasa, desde el snapshot anterior) → decisión por utilidad (cada 6 ticks,
 * o antes si la situación cambia) → steering (cada tick, hacia el objetivo de la acción).
 * Es una función pura del contexto: misma entrada, misma decisión.
 */
export const playerAgent: AgentController = (context) => {
  const p = perceive(context)
  const { memory } = context
  let state: AgentState = memory
  let kick: AgentIntent['kick']
  if (shouldDecide(p, memory)) {
    const o = choose(options(p), memory)
    state = { id: memory.id, action: o.action, targetPlayer: o.targetPlayer, targetPoint: o.targetPoint, utility: Math.min(1, Math.max(0, o.utility)), decidedAt: p.tick }
    kick = o.kick
  }
  const velocity = steer(p, state)
  return { state, intent: kick ? { velocity, kick } : { velocity } }
}

export {
  choose,
  CLOSE_SHOT_DISTANCE,
  DECISION_INTERVAL_TICKS,
  guardPoint,
  HYSTERESIS,
  IDEAL_PASS_DISTANCE,
  MAX_SHOT_DISTANCE,
  options,
  passSpeed,
  shotQuality,
  shouldDecide,
  SHOT_SPEED,
  supportPoint,
  type Option,
} from './decide.ts'
export { add, dist, norm, segmentDistance, sub, type P } from './geometry.ts'
export { fastestTo, intercept, laneClearance, openness, perceive, RUN_SPEED, type Intercept, type Perception, type Possession } from './perception.ts'
export { arrive, DRIBBLE_SPEED, SEPARATION_RADIUS, separation, steer, steeringTarget } from './steering.ts'
export {
  COUNTERPRESS_RADIUS,
  formationLines,
  HIGH_PRESS_TRIGGER,
  lastTurnover,
  LINE_GAP,
  MARK_ZONE,
  possessionTeam,
  screenPoint,
  shapeSlots,
  simulationLines,
  teamPhase,
  teamPlan,
  TRANSITION_TICKS,
  type Duty,
  type Line,
  type TeamPhase,
  type TeamPlan,
} from './team.ts'
