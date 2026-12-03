import type { Scenario } from '@zgt/shared-types'
import { describe, expect, it } from 'vitest'
import { scenarioWithoutBallScript, testScenario } from './fixtures.ts'
import { compileTracks, createSimulation, interpolateSnapshots, scriptEndTick, step, trackPosition, validateScenario } from './index.ts'

const run = (scenario: Scenario, ticks: number) => {
  const sim = createSimulation(scenario)
  let s = sim.initial
  for (let i = 0; i < ticks; i++) s = step(sim, s)
  return s
}
const pos = (s: ReturnType<typeof run>, id: string) => s.players.find((p) => p.id === id)!.position

describe('guiones', () => {
  it('convierte segundos a ticks con la posición inicial como punto del tick 0', () => {
    const track = compileTracks(testScenario).get('home-9')!
    expect(track).toEqual([
      { tick: 0, x: 20, z: 0 },
      { tick: 120, x: 24, z: -2 },
      { tick: 300, x: 36, z: -3 },
    ])
    expect(scriptEndTick(compileTracks(testScenario))).toBe(360)
  })

  it('interpola en línea recta y se queda quieto tras el último punto', () => {
    const track = compileTracks(testScenario).get('home-9')!
    expect(trackPosition(track, 60)).toEqual({ x: 22, z: -1 })
    expect(trackPosition(track, 120)).toEqual({ x: 24, z: -2 })
    expect(trackPosition(track, 210)).toEqual({ x: 30, z: -2.5 })
    expect(trackPosition(track, 10_000)).toEqual({ x: 36, z: -3 })
  })

  it('step mueve a los jugadores según su guion y conserva la altura', () => {
    const s = run(testScenario, 120)
    expect(s.tick).toBe(120)
    expect(pos(s, 'home-9')).toEqual({ x: 24, y: 0, z: -2 })
    expect(pos(run(testScenario, 400), 'away-1')).toEqual({ x: 48.5, y: 0, z: -1.5 })
  })

  it('sin guion nada se mueve y el objeto del jugador se reutiliza', () => {
    const still: Scenario = { ...scenarioWithoutBallScript, players: testScenario.players.map((p) => ({ id: p.id, team: p.team, number: p.number, role: p.role, position: p.position })) }
    const sim = createSimulation(still)
    expect(sim.endTick).toBe(0)
    const s1 = step(sim, sim.initial)
    s1.players.forEach((p, i) => expect(p).toBe(sim.initial.players[i]))
  })

  it('los snapshots están congelados', () => {
    const s = run(testScenario, 30)
    expect(Object.isFrozen(s)).toBe(true)
    expect(Object.isFrozen(s.players)).toBe(true)
    expect(Object.isFrozen(s.players[0])).toBe(true)
    expect(Object.isFrozen(s.players[0]!.position)).toBe(true)
  })
})

describe('interpolateSnapshots', () => {
  const sim = createSimulation(testScenario)
  const a = step(sim, sim.initial)
  const b = step(sim, a)

  it('alpha 0 da el primero, 1 el segundo y 0,5 el punto medio', () => {
    expect(interpolateSnapshots(a, b, 0).players.map((p) => p.position)).toEqual(a.players.map((p) => p.position))
    expect(interpolateSnapshots(a, b, 1)).toBe(b)
    const mid = pos(interpolateSnapshots(a, b, 0.5), 'home-9')
    expect(mid.x).toBeCloseTo((pos(a, 'home-9').x + pos(b, 'home-9').x) / 2)
  })

  it('recorta alpha fuera de [0, 1]', () => {
    expect(interpolateSnapshots(a, b, 3)).toBe(b)
    expect(pos(interpolateSnapshots(a, b, -1), 'home-9')).toEqual(pos(a, 'home-9'))
  })

  it('rechaza snapshots de simulaciones distintas', () => {
    const other = { ...b, players: [...b.players].reverse() }
    expect(() => interpolateSnapshots(a, other, 0.5)).toThrow(/incompatibles/)
  })
})

describe('validación de guiones', () => {
  const withPath = (path: unknown, overrides: Record<string, unknown> = {}) => ({
    ...scenarioWithoutBallScript,
    ...overrides,
    players: [{ ...testScenario.players[0], path }],
  })
  const errorsOf = (input: unknown) => {
    const r = validateScenario(input)
    return r.ok ? [] : r.errors
  }

  it('acepta un guion válido y uno ausente', () => {
    expect(errorsOf(withPath([{ time: 1, x: 22, z: 0 }]))).toEqual([])
    expect(errorsOf(withPath(undefined))).toEqual([])
  })

  it('exige una lista de puntos con números finitos', () => {
    expect(errorsOf(withPath('rápido'))).toEqual(['players[0].path: lista requerida'])
    expect(errorsOf(withPath([{ time: 1, x: 'a', z: 0 }]))).toEqual([
      'players[0].path[0]: se esperaba {time, x, z} con números finitos',
    ])
  })

  it('exige tiempos crecientes, mayores que 0 y dentro del máximo', () => {
    expect(errorsOf(withPath([{ time: 0, x: 20, z: 0 }]))).toEqual(['players[0].path[0].time: debe ser mayor que 0 s'])
    expect(errorsOf(withPath([{ time: 2, x: 22, z: 0 }, { time: 1, x: 23, z: 0 }]))).toEqual([
      'players[0].path[1].time: debe ser mayor que 2 s',
    ])
    expect(errorsOf(withPath([{ time: 601, x: 20, z: 0 }]))).toEqual(['players[0].path[0].time: máximo 600 s'])
  })

  it('rechaza puntos separados por menos de un paso de simulación', () => {
    expect(errorsOf(withPath([{ time: 1, x: 20, z: 0 }, { time: 1.001, x: 20, z: 0 }]))).toEqual([
      'players[0].path[1].time: demasiado cerca del punto anterior (menos de un paso de simulación)',
    ])
  })

  it('rechaza puntos fuera de la cancha más el margen', () => {
    expect(errorsOf(withPath([{ time: 10, x: 57.5, z: 0 }]))).toEqual([])
    expect(errorsOf(withPath([{ time: 10, x: 0, z: 39.1 }]))).toEqual([
      'players[0].path[0]: fuera de la cancha (margen máximo 5 m)',
    ])
  })

  it('rechaza velocidades imposibles, también desde la posición inicial', () => {
    // home-9 parte de x = 20: 13 m en 1 s son 13 m/s.
    expect(errorsOf(withPath([{ time: 1, x: 33, z: 0 }]))).toEqual([
      'players[0].path[0]: velocidad de 13.0 m/s, máximo 12 m/s',
    ])
    expect(errorsOf(withPath([{ time: 1, x: 32, z: 0 }]))).toEqual([])
  })

  it('no inventa errores de guion cuando la cancha o el paso son inválidos', () => {
    const errors = errorsOf(withPath([{ time: 1, x: 500, z: 0 }], { pitch: { length: 1, width: 1 }, simulation: { timestep: 0, seed: 1 } }))
    expect(errors.some((e) => e.startsWith('players[0].path'))).toBe(false)
    expect(errors.length).toBeGreaterThan(0)
  })
})
