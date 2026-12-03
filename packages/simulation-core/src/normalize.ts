import type { PathKeyframe, Scenario, ScenarioPlayer, ScriptedPass, Vector3 } from '@zgt/shared-types'

const vec = (v: Vector3): Vector3 => Object.freeze({ x: v.x, y: v.y, z: v.z })

/**
 * Copia profunda y congelada de un escenario ya validado, con los campos en orden canónico
 * y sin opcionales vacíos (`path: []`, `passes: []` desaparecen). Así dos escenarios
 * equivalentes se serializan exactamente igual.
 */
export function normalizeScenario(s: Scenario): Scenario {
  const players = s.players.map((p): ScenarioPlayer => {
    const base = { id: p.id, team: p.team, number: p.number, role: p.role, position: vec(p.position) }
    const path = p.path?.map((k): PathKeyframe => Object.freeze({ time: k.time, x: k.x, z: k.z }))
    // "script" es el valor por defecto: solo se escribe "agent".
    if (p.controller === 'agent') return Object.freeze({ ...base, controller: 'agent' as const })
    return Object.freeze(path?.length ? { ...base, path: Object.freeze(path) } : base)
  })
  const ball = Object.freeze({
    position: vec(s.ball.position),
    velocity: vec(s.ball.velocity),
    ...(s.ball.owner !== undefined ? { owner: s.ball.owner } : {}),
  })
  const passes = s.passes?.map(
    (p): ScriptedPass =>
      Object.freeze({
        time: p.time,
        speed: p.speed,
        ...(p.to !== undefined ? { to: p.to } : {}),
        ...(p.target !== undefined ? { target: Object.freeze({ x: p.target.x, z: p.target.z }) } : {}),
      }),
  )
  return Object.freeze({
    schemaVersion: s.schemaVersion,
    id: s.id,
    name: s.name,
    pitch: Object.freeze({ length: s.pitch.length, width: s.pitch.width }),
    simulation: Object.freeze({ timestep: s.simulation.timestep, seed: s.simulation.seed }),
    players: Object.freeze(players),
    ball,
    ...(passes?.length ? { passes: Object.freeze(passes) } : {}),
  })
}
