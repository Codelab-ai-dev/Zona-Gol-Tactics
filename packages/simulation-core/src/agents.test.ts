import type { AgentState, Scenario, ScenarioPlayer, WorldSnapshot } from '@zgt/shared-types'
import { describe, expect, it } from 'vitest'
import {
  AGENT_DRIBBLE_SPEED,
  AGENT_MAX_ACCEL,
  AGENT_MAX_SPEED,
  aiScenario,
  ballSettled,
  createPlayback,
  createSimulation,
  integrateAgent,
  isFinished,
  sanitizeKick,
  step,
  testScenario,
  TOUCH_COOLDOWN_TICKS,
  validateScenario,
  type AgentController,
  type Simulation,
} from './index.ts'

const dt = 1 / 60
const zero = { x: 0, y: 0, z: 0 }
const at = (x: number, z: number) => ({ x, y: 0, z })

function p(id: string, team: 'home' | 'away', number: number, x: number, z: number, controller?: 'agent'): ScenarioPlayer {
  return { id, team, number, role: 'outfield', position: at(x, z), ...(controller ? { controller } : {}) }
}

function scenario(players: ScenarioPlayer[], ball: Scenario['ball'], extra: Partial<Scenario> = {}): Scenario {
  const r = validateScenario({ ...testScenario, players, ball, passes: undefined, ...extra })
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.scenario
}

function run(sim: Simulation, ticks: number): WorldSnapshot[] {
  const out = [sim.initial]
  for (let i = 0; i < ticks; i++) out.push(step(sim, out[out.length - 1]!))
  return out
}

/** Corre hacia un punto fijo. */
const runTo = (x: number, z: number, speed = 20): AgentController => ({ self, memory }) => {
  const dx = x - self.position.x
  const dz = z - self.position.z
  const d = Math.hypot(dx, dz) || 1
  return { state: memory, intent: { velocity: { x: (dx / d) * speed, z: (dz / d) * speed } } }
}

describe('escenario con agentes', () => {
  it('valida controller y prohíbe la ruta a un agente', () => {
    expect(validateScenario(aiScenario).ok).toBe(true)
    const bad = validateScenario({ ...testScenario, players: [{ ...testScenario.players[0]!, controller: 'robot' }] })
    expect(bad.ok ? [] : bad.errors).toContain('players[0].controller: "script" o "agent"')
    const both = validateScenario({ ...testScenario, players: [{ ...testScenario.players[0]!, controller: 'agent' }], ball: { position: at(0, 0), velocity: zero }, passes: undefined })
    expect(both.ok ? [] : both.errors).toContain('players[0].path: un jugador con controller "agent" no tiene ruta')
  })

  it('normaliza: "script" no se escribe, "agent" sí', () => {
    const r = validateScenario({ ...aiScenario, players: [{ ...aiScenario.players[0]!, controller: 'agent' }, { ...p('x', 'away', 3, 0, 0), controller: 'script' }] })
    expect(r.ok && r.scenario.players.map((q) => q.controller)).toEqual(['agent', undefined])
  })

  it('el snapshot inicial lleva una memoria por agente, en el orden de los jugadores', () => {
    const sim = createSimulation(aiScenario)
    expect(sim.agentIds).toEqual(aiScenario.players.map((q) => q.id))
    expect(sim.initial.agents.map((a: AgentState) => [a.id, a.action, a.decidedAt])).toEqual(aiScenario.players.map((q) => [q.id, 'idle', -1]))
  })

  it('sin controlador los agentes se quedan quietos y la jugada dura hasta el límite', () => {
    const sim = createSimulation(aiScenario)
    const s = run(sim, 120)
    expect(s[120]!.players).toEqual(sim.initial.players)
    expect(ballSettled(sim, s[120]!)).toBe(false)
    expect(sim.endTick).toBe(36000)
  })
})

describe('integrateAgent', () => {
  const still = { id: 'a', team: 'home' as const, number: 2, role: 'outfield' as const, position: at(0, 0), velocity: zero }
  const bounds = { x: 57.5, z: 39 }

  it('limita la aceleración y la rapidez', () => {
    const one = integrateAgent(still, { x: 100, z: 0 }, dt, AGENT_MAX_SPEED, bounds)
    expect(one.velocity.x).toBeCloseTo(AGENT_MAX_ACCEL * dt, 12)
    let s = { ...still }
    for (let i = 0; i < 200; i++) s = { ...s, ...integrateAgent(s, { x: 0, z: 100 }, dt, AGENT_MAX_SPEED, bounds) }
    expect(Math.hypot(s.velocity.x, s.velocity.z)).toBeCloseTo(AGENT_MAX_SPEED, 9)
  })

  it('no sale del campo más el margen y trata NaN como 0', () => {
    const edge = { ...still, position: at(57.4, 0), velocity: at(8, 0) }
    const r = integrateAgent(edge, { x: 8, z: 0 }, dt, AGENT_MAX_SPEED, bounds)
    expect(r.position.x).toBe(57.5)
    expect(r.velocity.x).toBe(0)
    const n = integrateAgent(still, { x: Number.NaN, z: Infinity }, dt, AGENT_MAX_SPEED, bounds)
    expect(n.position).toEqual(at(0, 0))
  })

  it('sanea patadas', () => {
    expect(sanitizeKick(undefined)).toBeNull()
    expect(sanitizeKick({ target: { x: Number.NaN, z: 0 }, speed: 10, to: null })).toBeNull()
    expect(sanitizeKick({ target: { x: 1, z: 0 }, speed: 999, to: null })?.speed).toBe(35)
  })
})

describe('agentes en la simulación', () => {
  it('el núcleo limita la velocidad del agente que conduce', () => {
    const sim = createSimulation(scenario([p('a', 'home', 2, 0, 0, 'agent')], { position: at(0.5, 0), velocity: zero, owner: 'a' }), { agents: runTo(200, 0) })
    const last = run(sim, 300).at(-1)!
    expect(last.players[0]!.velocity.x).toBeCloseTo(AGENT_DRIBBLE_SPEED, 9)
    expect(last.ball.owner).toBe('a')
  })

  it('un agente patea hacia un compañero y este controla el pase', () => {
    let kicked = false
    const ctl: AgentController = ({ self, memory, snapshot }) => {
      const kick = self.id === 'a' && snapshot.ball.owner === 'a' && !kicked ? { target: { x: 20, z: 0 }, speed: 15, to: 'b' } : undefined
      if (kick) kicked = true
      return { state: memory, intent: { velocity: { x: 0, z: 0 }, ...(kick ? { kick } : {}) } }
    }
    const sim = createSimulation(scenario([p('a', 'home', 2, 0, 0, 'agent'), p('b', 'home', 3, 20, 0, 'agent')], { position: at(0.5, 0), velocity: zero, owner: 'a' }), { agents: ctl })
    const last = run(sim, 180).at(-1)!
    expect(last.events.map((e) => e.type)).toEqual(['pass', 'reception'])
    expect(last.ball.owner).toBe('b')
    expect(last.ball.lastTouch?.player).toBe('b')
  })

  it('un rival agente en la línea de pase lo intercepta', () => {
    const sim = createSimulation(
      scenario([p('a', 'home', 2, 0, 0), p('b', 'home', 3, 20, 0), p('x', 'away', 4, 10, 0.3, 'agent')], { position: at(0.5, 0), velocity: zero, owner: 'a' }, {
        passes: [{ time: 0.5, to: 'b', speed: 15 }],
      }),
    )
    const last = run(sim, 120).at(-1)!
    expect(last.events.map((e) => e.type)).toEqual(['pass', 'interception'])
    expect(last.ball.owner).toBe('x')
  })

  it('el que patea no puede recuperar su propio balón enseguida', () => {
    const sim = createSimulation(scenario([p('a', 'home', 2, 0, 0, 'agent')], { position: at(0.5, 0), velocity: zero, owner: 'a' }), {
      agents: ({ memory }) => ({ state: memory, intent: { velocity: { x: 0, z: 0 }, kick: { target: { x: 30, z: 0 }, speed: 3, to: null } } }),
    })
    const s = run(sim, TOUCH_COOLDOWN_TICKS - 1)
    expect(s.at(-1)!.ball.owner).toBeNull()
  })

  it('un agente rival pegado al balón lo roba pasado el tiempo de gracia', () => {
    const sim = createSimulation(scenario([p('a', 'home', 2, 0, 0), p('x', 'away', 4, 1.5, 0, 'agent')], { position: at(0.7, 0), velocity: zero, owner: 'a' }), { agents: runTo(0.7, 0, 3) })
    const s = run(sim, 120)
    const tackle = s.at(-1)!.events.find((e) => e.type === 'tackle')
    expect(tackle).toMatchObject({ player: 'x', from: 'a' })
    expect(tackle!.tick).toBeGreaterThanOrEqual(TOUCH_COOLDOWN_TICKS)
    expect(s.at(-1)!.ball.owner).toBe('x')
  })

  it('un agente con balón ignora el pase programado', () => {
    const sim = createSimulation(scenario([p('a', 'home', 2, 0, 0, 'agent'), p('b', 'home', 3, 20, 0)], { position: at(0.5, 0), velocity: zero, owner: 'a' }, { passes: [{ time: 0.5, to: 'b', speed: 15 }] }))
    expect(run(sim, 120).at(-1)!.events).toEqual([])
  })

  it('las velocidades de los jugadores guionizados salen de su guion', () => {
    const sim = createSimulation(testScenario)
    const s1 = step(sim, sim.initial)
    const nine = s1.players[0]!
    expect(nine.velocity.x).toBeCloseTo((nine.position.x - 20) / dt, 9)
  })

  it('la reproducción con agentes termina cuando el balón sale', () => {
    const sim = createSimulation(scenario([p('a', 'home', 2, 50, 0, 'agent')], { position: at(50.5, 0), velocity: zero, owner: 'a' }), {
      agents: ({ memory }) => ({ state: memory, intent: { velocity: { x: 0, z: 0 }, kick: { target: { x: 60, z: 0 }, speed: 20, to: null } } }),
    })
    let pb = createPlayback(sim)
    let s = sim.initial
    while (s.ball.inPlay && s.tick < 600) s = step(sim, s)
    expect(s.events.at(-1)).toMatchObject({ type: 'goal', team: 'home' })
    pb = { ...pb, current: s, previous: s }
    expect(isFinished(pb)).toBe(true)
  })

  it('una memoria sin cambios conserva la referencia; una nueva queda congelada', () => {
    const ctl: AgentController = ({ memory, snapshot }) => ({
      state: snapshot.tick === 5 ? { ...memory, action: 'hold', decidedAt: 6, targetPoint: { x: 1, z: 2 } } : memory,
      intent: { velocity: { x: 0, z: 0 } },
    })
    const sim = createSimulation(aiScenario, { agents: ctl })
    const s = run(sim, 8)
    expect(s[3]!.agents).toBe(sim.initial.agents)
    expect(s[6]!.agents[0]!.action).toBe('hold')
    expect(Object.isFrozen(s[6]!.agents[0]!.targetPoint)).toBe(true)
    expect(s[7]!.agents).toBe(s[6]!.agents)
  })
})
