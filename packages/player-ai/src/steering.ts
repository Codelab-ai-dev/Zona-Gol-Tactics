import type { AgentAction, AgentState } from '@zgt/shared-types'
import { add, dist, ground, norm, scale, sub, type P } from './geometry.ts'
import { guardPoint } from './decide.ts'
import { screenPoint } from './team.ts'
import { intercept, RUN_SPEED, type Perception } from './perception.ts'

/** Rapidez de conducción que pide la IA, m/s. */
export const DRIBBLE_SPEED = 5.5
/** Radio de separación entre compañeros, m. */
export const SEPARATION_RADIUS = 2.5
/** Distancia a la que se empieza a frenar al llegar, m. */
const SLOW_RADIUS = 3
/** Por debajo de esto se considera que ya ha llegado, m. */
const ARRIVED = 0.2
/** Distancia de marca: entre el rival y mi portería. */
const MARK_DISTANCE = 1.5

const SPEED: Record<AgentAction, number> = {
  idle: 0,
  hold: 0,
  pass: 0,
  shoot: 0,
  dribble: DRIBBLE_SPEED,
  support: 6,
  press: RUN_SPEED,
  mark: 6.5,
  screen: RUN_SPEED,
  shape: 5.5,
  chase: RUN_SPEED,
  guard: 6,
}

/** Velocidad para llegar a `target` frenando al final (comportamiento "arrive"). */
export function arrive(from: P, target: P, maxSpeed: number, slowRadius = SLOW_RADIUS): P {
  const d = dist(from, target)
  if (d < ARRIVED || maxSpeed === 0) return { x: 0, z: 0 }
  return scale(norm(sub(target, from)), maxSpeed * Math.min(1, d / slowRadius))
}

/** Empuje para no pisarse con compañeros: más fuerte cuanto más cerca. */
export function separation(p: Perception): P {
  let push: P = { x: 0, z: 0 }
  for (const t of p.teammates) {
    const away = sub(ground(p.self.position), ground(t.position))
    const d = Math.hypot(away.x, away.z)
    if (d >= SEPARATION_RADIUS) continue
    // Dos jugadores en el mismo punto: se separan en una dirección fija según el orden de sus ids.
    const dir = d > 1e-6 ? norm(away) : { x: 0, z: p.self.id < t.id ? 1 : -1 }
    push = add(push, scale(dir, 3 * (1 - d / SEPARATION_RADIUS)))
  }
  return push
}

/** Punto al que se dirige el agente en este tick según su acción vigente. */
export function steeringTarget(p: Perception, state: AgentState): P | null {
  const me = ground(p.self.position)
  const target = (id: string | null) => p.snapshot.players.find((q) => q.id === id) ?? null
  switch (state.action) {
    case 'dribble':
    case 'support':
      return state.targetPoint
    case 'press':
      return ground(p.ball.position)
    case 'mark': {
      const opp = target(state.targetPlayer)
      if (!opp) return null
      return add(ground(opp.position), scale(norm(sub(p.ownGoal, ground(opp.position))), MARK_DISTANCE))
    }
    case 'screen': {
      const opp = target(state.targetPlayer)
      return opp ? screenPoint(ground(p.ball.position), ground(opp.position)) : null
    }
    case 'shape':
      // El puesto se mueve con el balón: se lee del plan de este tick.
      return p.plan.slots.get(p.self.id) ?? state.targetPoint
    case 'chase':
      return intercept(p.self, p.ball, p.dt).point
    case 'guard':
      return guardPoint(p)
    default:
      return me
  }
}

/** Velocidad deseada del tick. Se recalcula cada tick aunque la decisión sea de antes. */
export function steer(p: Perception, state: AgentState): P {
  const me = ground(p.self.position)
  const target = steeringTarget(p, state) ?? me
  // Lejos de su puesto y sin balón, se vuelve corriendo (repliegue).
  const recovering = state.action === 'shape' && dist(me, target) > 10 && (p.plan.phase === 'defend' || p.plan.phase === 'counterpress')
  const speed = recovering ? RUN_SPEED : SPEED[state.action]
  if (state.action === 'press') {
    // Persecución: se iguala la velocidad del conductor y se corrige hacia donde estará el balón;
    // así se cierra la distancia sin pasarse de largo.
    const carrier = ground(p.ball.velocity)
    const lead = add(target, scale(carrier, Math.min(1, dist(me, target) / RUN_SPEED)))
    return add(add(carrier, arrive(me, lead, speed, 1)), separation(p))
  }
  // A por el balón suelto no se frena: hay que llegar antes que nadie.
  const slow = state.action === 'chase' ? 0.5 : SLOW_RADIUS
  return add(arrive(me, target, speed, slow), separation(p))
}
