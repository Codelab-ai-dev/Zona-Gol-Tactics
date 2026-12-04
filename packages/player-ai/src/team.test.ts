import type { EntityId, SimulationEvent, TeamId, WorldSnapshot } from '@zgt/shared-types'
import { aiScenario, createSimulation, step, teamScenario, type Simulation } from '@zgt/simulation-core'
import { describe, expect, it } from 'vitest'
import {
  COUNTERPRESS_RADIUS,
  formationLines,
  lastTurnover,
  MARK_ZONE,
  playerAgent,
  screenPoint,
  shapeSlots,
  teamPhase,
  teamPlan,
  TRANSITION_TICKS,
  type Line,
  type TeamPhase,
} from './index.ts'

const PITCH = { length: 105, width: 68 }
const sim6 = createSimulation(teamScenario, { agents: playerAgent })

function run(sim: Simulation, ticks: number): WorldSnapshot[] {
  const out = [sim.initial]
  for (let i = 0; i < ticks; i++) out.push(step(sim, out[out.length - 1]!))
  return out
}

/** Copia de un snapshot con otro tick, otros eventos y otro estado del balón. */
function at(s: WorldSnapshot, tick: number, events: SimulationEvent[], ball: Partial<WorldSnapshot['ball']> = {}): WorldSnapshot {
  return { ...s, tick, events, ball: { ...s.ball, ...ball } }
}

const outfield = (team: TeamId) => teamScenario.players.filter((p) => p.team === team && p.role !== 'goalkeeper')
const depth = (team: TeamId, x: number) => x * (team === 'home' ? 1 : -1)
const span = (values: number[]) => Math.max(...values) - Math.min(...values)

describe('formación', () => {
  it('reparte las líneas según la profundidad inicial: 1-2-2-1 en el 6v6', () => {
    const lines = formationLines(teamScenario.players)
    const of = (id: string) => lines.get(id)
    expect([of('home-1'), of('home-4'), of('home-5'), of('home-6'), of('home-8'), of('home-9')]).toEqual([
      'goalkeeper', 'defender', 'defender', 'midfielder', 'midfielder', 'forward',
    ])
    // El visitante ataca hacia -X: su delantero es el de menor X.
    expect([of('away-2'), of('away-7'), of('away-11')]).toEqual(['defender', 'midfielder', 'forward'])
  })

  it('jugadores a casi la misma profundidad forman una sola línea', () => {
    const lines = formationLines(aiScenario.players)
    expect(['home-9', 'home-7', 'home-11', 'away-4', 'away-5'].map((id) => lines.get(id))).toEqual(Array(5).fill('midfielder'))
  })

  const lines = formationLines(teamScenario.players)
  const slots = (team: TeamId, phase: TeamPhase, ball: { x: number; z: number }) => shapeSlots(outfield(team), lines, team, phase, ball, PITCH)
  const lineDepth = (team: TeamId, s: Map<EntityId, { x: number }>, line: Line) => {
    const ids = outfield(team).filter((p) => lines.get(p.id) === line).map((p) => p.id)
    return ids.reduce((sum, id) => sum + depth(team, s.get(id)!.x), 0) / ids.length
  }

  it('sin balón el bloque se compacta y se coloca detrás del balón; con balón se abre y avanza', () => {
    const ball = { x: 0, z: 0 }
    const def = [...slots('away', 'defend', ball).values()]
    const att = [...slots('away', 'attack', ball).values()]
    expect(span(def.map((p) => p.x))).toBeLessThan(span(att.map((p) => p.x)))
    expect(span(def.map((p) => p.z))).toBeLessThan(span(att.map((p) => p.z)))
    // Visitante defiende su portería en +X: todo el bloque queda entre el balón y ella.
    expect(Math.min(...def.map((p) => p.x))).toBeGreaterThan(ball.x)
    const mean = (ps: { x: number }[]) => ps.reduce((s, p) => s + p.x, 0) / ps.length
    expect(depth('away', mean(att))).toBeGreaterThan(depth('away', mean(def)))
  })

  it('el bloque sigue al balón: bascula hacia su banda y sube o baja con él', () => {
    const left = [...slots('home', 'defend', { x: 10, z: -25 }).values()]
    const right = [...slots('home', 'defend', { x: 10, z: 25 }).values()]
    const deep = [...slots('home', 'defend', { x: -30, z: 0 }).values()]
    const meanZ = (ps: { z: number }[]) => ps.reduce((s, p) => s + p.z, 0) / ps.length
    const meanX = (ps: { x: number }[]) => ps.reduce((s, p) => s + p.x, 0) / ps.length
    expect(meanZ(left)).toBeLessThan(-5)
    expect(meanZ(right)).toBeGreaterThan(5)
    expect(meanX(deep)).toBeLessThan(meanX(left))
  })

  it('en cualquier fase se conserva el orden de las líneas y todo queda dentro del campo', () => {
    for (const phase of ['attack', 'counter', 'defend', 'counterpress', 'loose', 'dead'] as const) {
      for (const ball of [{ x: -45, z: 30 }, { x: 0, z: 0 }, { x: 45, z: -30 }]) {
        for (const team of ['home', 'away'] as const) {
          const s = slots(team, phase, ball)
          expect(lineDepth(team, s, 'defender')).toBeLessThan(lineDepth(team, s, 'midfielder'))
          expect(lineDepth(team, s, 'midfielder')).toBeLessThan(lineDepth(team, s, 'forward'))
          for (const p of s.values()) {
            expect(Math.abs(p.x)).toBeLessThanOrEqual(PITCH.length / 2 - 2)
            expect(Math.abs(p.z)).toBeLessThanOrEqual(PITCH.width / 2 - 2)
          }
        }
      }
    }
  })

  it('en contraataque cada línea se adelanta más que en un ataque normal, la delantera la que más', () => {
    const ball = { x: 0, z: 0 }
    const attack = slots('home', 'attack', ball)
    const counter = slots('home', 'counter', ball)
    const gain = (id: string) => depth('home', counter.get(id)!.x) - depth('home', attack.get(id)!.x)
    expect(gain('home-9')).toBeGreaterThan(gain('home-6'))
    expect(gain('home-6')).toBeGreaterThan(gain('home-4'))
    expect(gain('home-4')).toBeGreaterThan(0)
  })
})

describe('fases y transiciones', () => {
  const s0 = sim6.initial
  const tackle: SimulationEvent = { type: 'tackle', tick: 100, player: 'away-11', from: 'home-9' }

  it('al empezar, quien tiene el balón ataca y el otro defiende', () => {
    expect(teamPhase(s0, 'home')).toBe('attack')
    expect(teamPhase(s0, 'away')).toBe('defend')
  })

  it('tras un robo: contraataque para quien roba, contrapresión para quien pierde, durante 3 s', () => {
    const after = at(s0, 101, [tackle], { owner: 'away-11' })
    expect(lastTurnover(after)).toEqual({ tick: 100, winner: 'away' })
    expect(teamPhase(after, 'away')).toBe('counter')
    expect(teamPhase(after, 'home')).toBe('counterpress')
    const later = at(s0, 100 + TRANSITION_TICKS, [tackle], { owner: 'away-11' })
    expect(lastTurnover(later)).toBeNull()
    expect(teamPhase(later, 'away')).toBe('attack')
    expect(teamPhase(later, 'home')).toBe('defend')
  })

  it('controlar un pase del rival es un cambio de posesión; uno de un compañero, no', () => {
    const steal: SimulationEvent[] = [
      { type: 'pass', tick: 50, from: 'home-9', to: 'home-6' },
      { type: 'interception', tick: 60, player: 'away-7' },
    ]
    expect(lastTurnover(at(s0, 61, steal, { owner: 'away-7' }))).toEqual({ tick: 60, winner: 'away' })
    const clearance: SimulationEvent[] = [
      { type: 'pass', tick: 50, from: 'home-1', to: null },
      { type: 'reception', tick: 60, player: 'away-2' },
    ]
    expect(lastTurnover(at(s0, 61, clearance, { owner: 'away-2' }))).toEqual({ tick: 60, winner: 'away' })
    const own: SimulationEvent[] = [
      { type: 'pass', tick: 50, from: 'home-9', to: 'home-6' },
      { type: 'reception', tick: 60, player: 'home-6' },
    ]
    expect(lastTurnover(at(s0, 61, own, { owner: 'home-6' }))).toBeNull()
    // Un pase posterior entre compañeros cierra la transición: cuenta el último control.
    expect(lastTurnover(at(s0, 120, [tackle, { type: 'pass', tick: 110, from: 'away-11', to: 'away-7' }, { type: 'reception', tick: 115, player: 'away-7' }], { owner: 'away-7' }))).toBeNull()
  })

  it('balón suelto y balón muerto', () => {
    const loose = at(s0, 10, [], { owner: null, receiver: null })
    expect(teamPhase(loose, 'home')).toBe('loose')
    const dead = at(s0, 10, [], { owner: null, inPlay: false })
    expect(teamPhase(dead, 'away')).toBe('dead')
  })

  it('en la jugada del 6v6 las fases cambian con la posesión y las transiciones duran 3 s', () => {
    const snaps = run(sim6, 1500)
    const first = snaps.findIndex((s) => s.events.some((e) => e.type === 'tackle'))
    expect(first).toBeGreaterThan(0)
    const s = snaps[first]!
    const winner = s.players.find((p) => p.id === s.ball.owner)!.team
    const loser = winner === 'home' ? 'away' : 'home'
    expect(teamPhase(s, winner)).toBe('counter')
    expect(teamPhase(s, loser)).toBe('counterpress')
    // La transición acaba a los 3 s o antes, con otro control; después ya no es contraataque.
    const end = snaps[first + TRANSITION_TICKS]!
    expect(lastTurnover(end)?.tick ?? -1).not.toBe(first)
    expect(teamPhase(end, winner)).not.toBe('counter')
    // Y mientras dura, el equipo que perdió el balón aprieta con dos jugadores.
    const pressing = snaps.slice(first, first + TRANSITION_TICKS).filter((x) => teamPhase(x, loser) === 'counterpress')
    expect(pressing.length).toBeGreaterThan(0)
    expect(pressing.some((x) => [...teamPlan(sim6, x, loser).duties.values()].some((d) => d.kind === 'screen'))).toBe(true)
  })
})

describe('presión y tareas coordinadas', () => {
  it('al defender, un solo presionador, cada rival marcado como mucho una vez y todos con tarea', () => {
    const plan = teamPlan(sim6, sim6.initial, 'away')
    const duties = [...plan.duties.entries()]
    expect(duties).toHaveLength(5)
    expect(duties.filter(([, d]) => d.kind === 'press')).toEqual([['away-11', { kind: 'press', target: 'home-9' }]])
    const marked = duties.flatMap(([, d]) => (d.kind === 'mark' ? [d.target] : []))
    expect(new Set(marked).size).toBe(marked.length)
    // Solo marca a quien entra en la zona de su puesto.
    for (const [id, d] of duties) if (d.kind === 'mark') expect(Math.hypot(plan.slots.get(id)!.x - sim6.initial.players.find((p) => p.id === d.target)!.position.x, plan.slots.get(id)!.z - sim6.initial.players.find((p) => p.id === d.target)!.position.z)).toBeLessThanOrEqual(MARK_ZONE)
  })

  it('con el balón, nadie presiona ni marca: todos mantienen su puesto (el poseedor decide solo)', () => {
    const plan = teamPlan(sim6, sim6.initial, 'home')
    expect([...plan.duties.values()].every((d) => d.kind === 'shape')).toBe(true)
  })

  it('bloque medio: no se presiona en el último tercio rival salvo que el balón esté muy cerca', () => {
    // El defensa local tiene el balón cerca de su área: el delantero visitante está lejos.
    const s = at(sim6.initial, 1, [], { owner: 'home-4', position: { x: -29.3, y: 0.11, z: -10 } })
    const far = teamPlan(sim6, s, 'away')
    expect([...far.duties.values()].some((d) => d.kind === 'press')).toBe(false)
    // Con un rival encima del balón, sí.
    const close = { ...s, players: s.players.map((p) => (p.id === 'away-11' ? { ...p, position: { x: -25, y: 0, z: -10 } } : p)) }
    expect([...teamPlan(sim6, close, 'away').duties.entries()].find(([, d]) => d.kind === 'press')?.[0]).toBe('away-11')
  })

  it('en contrapresión aprietan dos: uno al balón y otro cortando el pase al rival más peligroso', () => {
    const tackle: SimulationEvent = { type: 'tackle', tick: 10, player: 'away-7', from: 'home-6' }
    const s = at(sim6.initial, 11, [tackle], { owner: 'away-7', position: { x: -15, y: 0.11, z: -13.3 } })
    const plan = teamPlan(sim6, s, 'home')
    expect(plan.phase).toBe('counterpress')
    const duties = [...plan.duties.entries()]
    const press = duties.filter(([, d]) => d.kind === 'press')
    const screen = duties.filter(([, d]) => d.kind === 'screen')
    expect(press).toHaveLength(1)
    expect(screen).toHaveLength(1)
    const [screener, duty] = screen[0]!
    // El que corta está cerca del balón; corta hacia el rival más adelantado (el delantero visitante).
    expect(Math.hypot(s.players.find((p) => p.id === screener)!.position.x + 15, s.players.find((p) => p.id === screener)!.position.z + 13.3)).toBeLessThanOrEqual(COUNTERPRESS_RADIUS)
    expect(duty).toEqual({ kind: 'screen', target: 'away-11' })
    // Su punto está en la línea de pase, más cerca del balón que del rival.
    const point = screenPoint({ x: -15, z: -13.3 }, { x: 10, z: 0 })
    expect(Math.hypot(point.x + 15, point.z + 13.3)).toBeLessThan(Math.hypot(point.x - 10, point.z))
  })

  it('en toda la jugada del 6v6: nunca dos presionadores (fuera de la contrapresión) ni un rival con dos marcas', () => {
    for (const s of run(sim6, 3600)) {
      for (const team of ['home', 'away'] as const) {
        const plan = teamPlan(sim6, s, team)
        const duties = [...plan.duties.values()]
        const pressers = duties.filter((d) => d.kind === 'press').length
        expect(pressers).toBeLessThanOrEqual(1)
        const screeners = duties.filter((d) => d.kind === 'screen').length
        expect(screeners).toBeLessThanOrEqual(plan.phase === 'counterpress' ? 1 : 0)
        const marked = duties.flatMap((d) => (d.kind === 'mark' ? [d.target] : []))
        expect(new Set(marked).size).toBe(marked.length)
      }
    }
  })

  it('el equipo que defiende mantiene la forma: sus defensas quedan por detrás de su delantero', () => {
    const lines = formationLines(teamScenario.players)
    let samples = 0
    let ordered = 0
    for (const s of run(sim6, 3600).filter((_, i) => i % 30 === 0)) {
      for (const team of ['home', 'away'] as const) {
        if (teamPhase(s, team) !== 'defend') continue
        const of = (line: Line) => s.players.filter((p) => p.team === team && lines.get(p.id) === line).map((p) => depth(team, p.position.x))
        samples++
        if (Math.max(...of('defender')) < Math.min(...of('forward'))) ordered++
      }
    }
    expect(samples).toBeGreaterThan(20)
    expect(ordered / samples).toBeGreaterThanOrEqual(0.9)
  })
})

describe('determinismo del equipo', () => {
  it('el plan es el mismo calculado de nuevo sobre una copia del snapshot (la caché no cambia nada)', () => {
    const s = run(sim6, 400).at(-1)!
    for (const team of ['home', 'away'] as const) {
      const cached = teamPlan(sim6, s, team)
      const fresh = teamPlan(sim6, { ...s }, team)
      expect(fresh).not.toBe(cached)
      expect(fresh).toEqual(cached)
    }
  })

  it('dos ejecuciones del 6v6 son idénticas, tick a tick', () => {
    const other = createSimulation(teamScenario, { agents: playerAgent })
    const a = run(sim6, 1200)
    const b = run(other, 1200)
    expect(b).toEqual(a)
  })

  it('el 6v6 empieza siempre igual: robo, circulación y recuperación', () => {
    // Fija el ajuste actual: si se cambian pesos o reglas, se revisa y se actualiza.
    const s = run(sim6, 1500).at(-1)!
    const brief = s.events.slice(0, 6).map((e) => `${e.type}:${'player' in e ? e.player : e.type === 'pass' ? `${e.from}>${e.to}` : ''}`)
    expect(brief).toEqual(TEAM_OPENING)
  })
})

/** Primeros eventos del 6v6 con el ajuste actual: robo visitante, dos pases y recuperación local. */
const TEAM_OPENING = [
  'tackle:away-11',
  'pass:away-11>away-2',
  'reception:away-2',
  'pass:away-2>away-7',
  'reception:away-7',
  'tackle:home-6',
]
