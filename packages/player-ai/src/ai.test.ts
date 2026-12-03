import type { AgentState, Scenario, ScenarioPlayer, WorldSnapshot } from '@zgt/shared-types'
import {
  AGENT_MAX_SPEED,
  aiScenario,
  createRng,
  createSimulation,
  GOAL_SIZE,
  initialAgentState,
  PATH_MARGIN,
  step,
  testScenario,
  validateScenario,
  type AgentDecision,
  type Simulation,
} from '@zgt/simulation-core'
import { describe, expect, it } from 'vitest'
import {
  arrive,
  DECISION_INTERVAL_TICKS,
  fastestTo,
  guardPoint,
  intercept,
  laneClearance,
  openness,
  passSpeed,
  perceive,
  playerAgent,
  separation,
  SHOT_SPEED,
} from './index.ts'

const zero = { x: 0, y: 0, z: 0 }
const at = (x: number, z: number) => ({ x, y: 0, z })

type Spec = [id: string, x: number, z: number, opts?: { keeper?: boolean; script?: boolean }]

/** Escenario de prueba: ids "h…" locales, "a…" visitantes; todos agentes salvo `script`. */
function build(players: Spec[], ball: Scenario['ball']): Simulation {
  const list: ScenarioPlayer[] = players.map(([id, x, z, o], i) => ({
    id,
    team: id.startsWith('h') ? 'home' : 'away',
    number: o?.keeper ? 1 : i + 2,
    role: o?.keeper ? 'goalkeeper' : 'outfield',
    position: at(x, z),
    ...(o?.script ? {} : { controller: 'agent' as const }),
  }))
  const r = validateScenario({ ...testScenario, players: list, ball, passes: undefined })
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return createSimulation(r.scenario, { agents: playerAgent })
}

/** Lo que decide `id` en el primer tick. */
function decide(sim: Simulation, id: string, snapshot: WorldSnapshot = sim.initial, memory: AgentState = initialAgentState(id)): AgentDecision {
  const self = snapshot.players.find((p) => p.id === id)!
  return playerAgent({ sim, snapshot, self, memory })
}

const owned = (x: number, z: number, owner: string): Scenario['ball'] => ({ position: at(x, z), velocity: zero, owner })
const loose = (x: number, z: number, vx = 0, vz = 0): Scenario['ball'] => ({ position: at(x, z), velocity: at(vx, vz) })

function run(sim: Simulation, ticks: number): WorldSnapshot[] {
  const out = [sim.initial]
  for (let i = 0; i < ticks; i++) out.push(step(sim, out[out.length - 1]!))
  return out
}

describe('percepción', () => {
  it('distingue quién tiene el balón desde el punto de vista de cada uno', () => {
    const sim = build([['h1', 0, 0], ['h2', 10, 0], ['a1', 20, 0]], owned(0.5, 0, 'h1'))
    const of = (id: string) => perceive({ sim, snapshot: sim.initial, self: sim.initial.players.find((p) => p.id === id)!, memory: initialAgentState(id) })
    expect(of('h1').possession).toBe('self')
    expect(of('h2').possession).toBe('team')
    expect(of('a1').possession).toBe('opponent')
    expect(of('h1').dir).toBe(1)
    expect(of('a1').goal).toEqual({ x: -52.5, z: 0 })
  })

  it('un pase en vuelo cuenta para el equipo del destinatario; el balón muerto, para nadie', () => {
    const sim = build([['h1', 0, 0], ['h2', 10, 0], ['a1', 20, 5]], loose(3, 0))
    const flying = { ...sim.initial, ball: { ...sim.initial.ball, velocity: at(10, 0), receiver: 'h2' } }
    const of = (id: string, s: WorldSnapshot) => perceive({ sim, snapshot: s, self: s.players.find((p) => p.id === id)!, memory: initialAgentState(id) })
    expect(of('h1', flying).possession).toBe('team')
    expect(of('h2', flying)).toMatchObject({ possession: 'loose', incoming: true })
    expect(of('a1', flying).possession).toBe('opponent')
    expect(of('h1', sim.initial).possession).toBe('loose')
    expect(of('h1', { ...sim.initial, ball: { ...sim.initial.ball, inPlay: false } }).possession).toBe('dead')
  })

  it('mide líneas de pase, espacio y presión', () => {
    const rival = (x: number, z: number) => ({ id: 'r', team: 'away' as const, number: 2, role: 'outfield' as const, position: at(x, z), velocity: zero })
    expect(laneClearance({ x: 0, z: 0 }, { x: 20, z: 0 }, [rival(10, 0)])).toBe(0)
    expect(laneClearance({ x: 0, z: 0 }, { x: 20, z: 0 }, [rival(10, 6)])).toBe(1)
    // Un rival al lado del pasador no tapa la línea del todo: la línea empieza a 1,5 m del balón.
    expect(laneClearance({ x: 0, z: 0 }, { x: 20, z: 0 }, [rival(0, -1)])).toBeGreaterThan(0.2)
    expect(openness({ x: 0, z: 0 }, [rival(4, 0)])).toBe(0.5)
    const sim = build([['h1', 0, 0], ['a1', 1.5, 0]], owned(0.5, 0, 'h1'))
    expect(perceive({ sim, snapshot: sim.initial, self: sim.initial.players[0]!, memory: initialAgentState('h1') }).pressure).toBeCloseTo(0.75, 9)
  })

  it('predice dónde alcanza cada uno un balón que rueda, con desempate por orden', () => {
    const sim = build([['h1', 10, 3], ['h2', 10, -3], ['a1', -10, 0]], loose(0, 0, 10, 0))
    const ball = sim.initial.ball
    const h1 = intercept(sim.initial.players[0]!, ball, sim.timestep)
    expect(h1.point.x).toBeGreaterThan(0)
    expect(h1.point.x).toBeLessThan(10)
    expect(Math.abs(h1.point.z)).toBeLessThan(1e-9)
    // h1 y h2 son simétricos: gana el primero de la lista.
    expect(fastestTo(sim.initial.players, ball, sim.timestep)?.player.id).toBe('h1')
    // Un balón quieto se alcanza donde está.
    const still = build([['h1', 5, 0]], loose(0, 0))
    expect(intercept(still.initial.players[0]!, still.initial.ball, still.timestep).point).toEqual({ x: 0, z: 0 })
  })
})

describe('decisiones con balón', () => {
  it('tira cerca de la portería con la línea despejada', () => {
    const sim = build([['h1', 44, 0], ['a1', 52, 0, { keeper: true }]], owned(44.7, 0, 'h1'))
    const d = decide(sim, 'h1')
    expect(d.state.action).toBe('shoot')
    expect(d.intent.kick?.speed).toBe(SHOT_SPEED)
    expect(d.intent.kick?.to).toBeNull()
    // Hacia la portería, entre los palos y no al cuerpo del portero.
    expect(d.intent.kick!.target.x).toBeGreaterThan(52.5)
    expect(Math.abs(d.intent.kick!.target.z)).toBeLessThan(GOAL_SIZE.width / 2)
    expect(Math.abs(d.intent.kick!.target.z)).toBeGreaterThan(1)
  })

  it('no tira de lejos', () => {
    const sim = build([['h1', -10, 0], ['a1', 52, 0, { keeper: true }]], owned(-9.3, 0, 'h1'))
    expect(decide(sim, 'h1').state.action).toBe('dribble')
  })

  it('bajo presión pasa al compañero libre, adelantando el pase', () => {
    // El rival aprieta desde un lado, fuera de la línea hacia h2.
    const sim = build([['h1', 0, 0], ['h2', 12, 10], ['h3', -15, -20], ['a1', 1.5, -1.5]], owned(0.7, 0, 'h1'))
    const d = decide(sim, 'h1')
    expect(d.state).toMatchObject({ action: 'pass', targetPlayer: 'h2' })
    expect(d.intent.kick).toMatchObject({ to: 'h2', speed: passSpeed(Math.hypot(12 - 0.7, 10)) })
  })

  it('no pasa a quien tiene un rival en la línea', () => {
    const sim = build([['h1', 0, 0], ['h2', 15, 0], ['a1', 1.6, 0], ['a2', 8, 0]], owned(0.7, 0, 'h1'))
    expect(decide(sim, 'h1').state.targetPlayer).not.toBe('h2')
  })

  it('con espacio conduce hacia delante', () => {
    const sim = build([['h1', -20, 0], ['h2', -30, 20], ['a1', 30, 20]], owned(-19.3, 0, 'h1'))
    const d = decide(sim, 'h1')
    expect(d.state.action).toBe('dribble')
    expect(d.state.targetPoint!.x).toBeGreaterThan(-20)
    expect(d.intent.kick).toBeUndefined()
  })

  it('el portero con balón lo juega o lo despeja, nunca lo conduce', () => {
    const sim = build([['h1', -51, 0, { keeper: true }], ['h2', -35, 15], ['a1', -45, 0]], owned(-50.3, 0, 'h1'))
    const d = decide(sim, 'h1')
    expect(d.state.action).toBe('pass')
    expect(d.intent.kick).toBeDefined()
  })
})

describe('decisiones sin balón', () => {
  it('el más cercano presiona, otro marca y el portero protege su portería', () => {
    const sim = build(
      [['h1', -51, 0, { keeper: true }], ['h2', -5, 0], ['h3', -10, 10], ['a1', 0, 0], ['a2', -12, 13]],
      owned(-0.7, 0, 'a1'),
    )
    expect(decide(sim, 'h2').state).toMatchObject({ action: 'press', targetPlayer: 'a1' })
    expect(decide(sim, 'h3').state).toMatchObject({ action: 'mark', targetPlayer: 'a2' })
    const gk = decide(sim, 'h1').state
    expect(gk.action).toBe('guard')
    expect(gk.targetPoint!.x).toBeGreaterThan(-52.5)
    expect(gk.targetPoint!.x).toBeLessThanOrEqual(-52.5 + 5.5)
  })

  it('sin nadie a quien marcar, cubre entre el balón y su portería', () => {
    const sim = build([['h2', -5, 0], ['h3', -10, 10], ['a1', 0, 0]], owned(-0.7, 0, 'a1'))
    const d = decide(sim, 'h3').state
    expect(d.action).toBe('cover')
    expect(d.targetPoint!.x).toBeLessThan(0)
    expect(d.targetPoint!.x).toBeGreaterThan(-52.5)
  })

  it('cuando su equipo tiene el balón, se ofrece en otro sitio', () => {
    const sim = build([['h1', 0, 0], ['h2', 2, 2], ['a1', 10, 0]], owned(0.7, 0, 'h1'))
    const d = decide(sim, 'h2').state
    expect(d.action).toBe('support')
    expect(Math.hypot(d.targetPoint!.x, d.targetPoint!.z)).toBeGreaterThan(5)
  })

  it('a un balón suelto va el que antes llega; los demás no', () => {
    const sim = build([['h2', 5, 0], ['h3', 0, 0], ['a1', 30, 0]], loose(10, 0))
    expect(decide(sim, 'h2').state.action).toBe('chase')
    expect(decide(sim, 'h3').state.action).not.toBe('chase')
  })

  it('el destinatario de un pase va a buscarlo', () => {
    const sim = build([['h1', 0, 0], ['h2', 20, 5], ['a1', 10, 3]], loose(2, 0))
    const flying = { ...sim.initial, ball: { ...sim.initial.ball, velocity: at(10, 0), receiver: 'h2' } }
    expect(decide(sim, 'h2', flying).state.action).toBe('chase')
  })

  it('el portero sale a por un balón suelto en su área si llega antes', () => {
    const sim = build([['h1', -51, 0, { keeper: true }], ['a1', -20, 0]], loose(-44, 2))
    expect(decide(sim, 'h1').state.action).toBe('chase')
  })

  it('la posición del portero queda junto a su portería aunque el balón esté en la banda', () => {
    const sim = build([['h1', -51, 0, { keeper: true }], ['a1', -40, 30]], owned(-40, 30.7, 'a1'))
    const p = perceive({ sim, snapshot: sim.initial, self: sim.initial.players[0]!, memory: initialAgentState('h1') })
    const g = guardPoint(p)
    expect(Math.abs(g.z)).toBeLessThanOrEqual(GOAL_SIZE.width / 2)
    expect(g.x).toBeGreaterThan(-52.5)
    expect(g.z).toBeGreaterThan(0)
  })

  it('con el balón muerto nadie hace nada', () => {
    const sim = build([['h2', 5, 0]], loose(10, 0))
    const dead = { ...sim.initial, ball: { ...sim.initial.ball, inPlay: false } }
    const d = decide(sim, 'h2', dead)
    expect(d.state.action).toBe('idle')
    expect(d.intent.velocity).toEqual({ x: 0, z: 0 })
  })
})

describe('steering', () => {
  it('llega frenando y se para en el objetivo', () => {
    expect(Math.hypot(...Object.values(arrive({ x: 0, z: 0 }, { x: 20, z: 0 }, 6)))).toBeCloseTo(6, 9)
    expect(arrive({ x: 0, z: 0 }, { x: 1.5, z: 0 }, 6).x).toBeCloseTo(3, 9)
    expect(arrive({ x: 0, z: 0 }, { x: 0.1, z: 0 }, 6)).toEqual({ x: 0, z: 0 })
  })

  it('separa a compañeros demasiado juntos, también si están en el mismo punto', () => {
    const sim = build([['h2', 0, 0], ['h3', 0, 0], ['a1', 1, 0]], loose(30, 0))
    const of = (i: number) => perceive({ sim, snapshot: sim.initial, self: sim.initial.players[i]!, memory: initialAgentState(sim.initial.players[i]!.id) })
    const a = separation(of(0))
    const b = separation(of(1))
    expect(a.z).toBeCloseTo(-b.z, 9)
    expect(Math.abs(a.z)).toBeGreaterThan(0)
    // Los rivales no cuentan: se puede presionar pegado.
    expect(a.x).toBe(0)
  })

  it('los agentes nunca superan la rapidez máxima ni salen del campo más el margen', () => {
    const sim = createSimulation(aiScenario, { agents: playerAgent })
    for (const s of run(sim, 1800)) {
      for (const p of s.players) {
        expect(Math.hypot(p.velocity.x, p.velocity.z)).toBeLessThanOrEqual(AGENT_MAX_SPEED + 1e-9)
        expect(Math.abs(p.position.x)).toBeLessThanOrEqual(52.5 + PATH_MARGIN)
        expect(Math.abs(p.position.z)).toBeLessThanOrEqual(34 + PATH_MARGIN)
      }
    }
  })
})

describe('ritmo de decisión', () => {
  it(`en una situación estable decide cada ${DECISION_INTERVAL_TICKS} ticks (10 Hz)`, () => {
    // El dueño del balón es guionizado y está lejos: nadie le roba y la situación no cambia.
    const sim = build([['h1', 0, 0, { script: true }], ['h2', -10, 10], ['a1', 30, 10], ['a2', 30, -10]], owned(0.7, 0, 'h1'))
    const decided = new Map<string, Set<number>>()
    for (const s of run(sim, 120)) for (const a of s.agents) decided.set(a.id, (decided.get(a.id) ?? new Set()).add(a.decidedAt))
    for (const [, ticks] of decided) {
      const real = [...ticks].filter((t) => t >= 0).sort((x, y) => x - y)
      expect(real[0]).toBe(1)
      expect(real.every((t, i) => i === 0 || t - real[i - 1]! === DECISION_INTERVAL_TICKS)).toBe(true)
    }
  })

  it('decide en el acto si su acción deja de tener sentido (gana el balón)', () => {
    const sim = build([['h2', 5, 0], ['a1', 30, 0]], loose(7, 0))
    const s = run(sim, 60)
    const got = s.findIndex((x) => x.ball.owner === 'h2')
    expect(got).toBeGreaterThan(0)
    // En el tick siguiente al control ya no persigue el balón: decide qué hacer con él.
    expect(s[got + 1]!.agents[0]!.decidedAt).toBe(got + 1)
    expect(['dribble', 'pass', 'shoot', 'hold']).toContain(s[got + 1]!.agents[0]!.action)
  })
})

describe('determinismo', () => {
  it('dos ejecuciones del 3v2 con IA son idénticas, tick a tick', () => {
    const a = run(createSimulation(aiScenario, { agents: playerAgent }), 1500)
    const b = run(createSimulation(aiScenario, { agents: playerAgent }), 1500)
    expect(b).toEqual(a)
  })

  it('el 3v2 con IA juega siempre la misma jugada', () => {
    // Fija el resultado del ajuste actual: si se cambian pesos o reglas, se revisa y se actualiza.
    const sim = createSimulation(aiScenario, { agents: playerAgent })
    let s = sim.initial
    while (s.ball.inPlay && s.tick < sim.endTick) s = step(sim, s)
    expect(s.events.map((e) => (e.type === 'goal' ? `goal:${e.team}` : e.type))).toEqual([
      'pass', 'reception', 'pass', 'reception', 'pass', 'reception', 'pass', 'reception', 'pass', 'goal:home',
    ])
    expect(s.score).toEqual({ home: 1, away: 0 })
  })

  it('las acciones elegidas no dependen de nada fuera del snapshot', () => {
    const sim = createSimulation(aiScenario, { agents: playerAgent })
    const s = run(sim, 300).at(-1)!
    const once = s.agents.map((m) => decide(sim, m.id, s, m))
    const twice = s.agents.map((m) => decide(sim, m.id, s, m))
    expect(twice).toEqual(once)
  })

  it('escenarios aleatorios con agentes: sin NaN, dentro de los límites y repetibles', () => {
    const rng = createRng(7)
    const r = (min: number, max: number) => min + rng.next() * (max - min)
    for (let n = 0; n < 40; n++) {
      const count = 2 + Math.floor(r(0, 9))
      const specs: Spec[] = Array.from({ length: count }, (_, i): Spec => [`${i % 2 ? 'a' : 'h'}${i}`, r(-50, 50), r(-32, 32), { keeper: i < 2 && rng.next() < 0.5, script: rng.next() < 0.15 }])
      const ownerIndex = Math.floor(r(0, count + 2))
      const owner = specs[ownerIndex]
      const ball = owner ? owned(owner[1] + 0.5, owner[2], owner[0]) : loose(r(-50, 50), r(-32, 32), r(-20, 20), r(-20, 20))
      const sim = build(specs, ball)
      const a = run(sim, 600)
      for (const s of a) {
        for (const p of s.players) expect(Number.isFinite(p.position.x + p.position.z + p.velocity.x + p.velocity.z)).toBe(true)
        expect(Number.isFinite(s.ball.position.x + s.ball.position.z)).toBe(true)
      }
      if (n % 10 === 0) expect(run(sim, 600)).toEqual(a)
    }
  })
})
