import { describe, expect, it } from 'vitest'
import { scenarioWithoutBallScript, testScenario } from './fixtures.ts'
import { createInitialSnapshot, createRng, createSimulation, secondsToTicks, step, ticksToSeconds, validateScenario } from './index.ts'

describe('createRng', () => {
  it('reproduce la misma secuencia con la misma semilla', () => {
    const a = createRng(7)
    const b = createRng(7)
    const seqA = Array.from({ length: 100 }, () => a.next())
    expect(Array.from({ length: 100 }, () => b.next())).toEqual(seqA)
    expect(seqA.every((n) => n >= 0 && n < 1)).toBe(true)
  })

  it('cambia la secuencia con otra semilla', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next())
  })
})

describe('tiempo', () => {
  it('convierte ticks y segundos con el paso de 1/60', () => {
    expect(ticksToSeconds(60)).toBeCloseTo(1)
    expect(secondsToTicks(2.5)).toBe(150)
    expect(secondsToTicks(ticksToSeconds(12345))).toBe(12345)
  })
})

describe('validateScenario', () => {
  it('acepta el escenario de prueba', () => {
    expect(validateScenario(testScenario)).toEqual({ ok: true, scenario: testScenario })
  })

  it('rechaza lo que no es un objeto', () => {
    expect(validateScenario(null).ok).toBe(false)
    expect(validateScenario([]).ok).toBe(false)
  })

  it('reporta todos los errores juntos', () => {
    const bad = {
      ...testScenario,
      schemaVersion: 0,
      pitch: { length: -1, width: 68 },
      players: [testScenario.players[0], testScenario.players[0], { ...testScenario.players[1], team: 'x' }],
      ball: { position: { x: Number.NaN, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 } },
    }
    const result = validateScenario(bad)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('schemaVersion'),
        expect.stringContaining('pitch'),
        expect.stringContaining('repetido'),
        expect.stringContaining('players[2].team'),
        expect.stringContaining('ball.position'),
      ]),
    )
  })

  it('exige dorsales entre 1 y 99, únicos dentro de cada equipo', () => {
    const [a, b] = testScenario.players.filter((p) => p.team === 'home')
    const awayWithSameNumber = { ...testScenario.players.find((p) => p.team === 'away')!, number: a!.number }
    const result = validateScenario({
      ...scenarioWithoutBallScript,
      players: [a, { ...b!, number: a!.number }, awayWithSameNumber, { ...b!, id: 'x-0', number: 0 }, { ...b!, id: 'x-100', number: 100 }],
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.errors).toEqual([
      expect.stringContaining('players[1].number: el dorsal'),
      'players[3].number: entero entre 1 y 99',
      'players[4].number: entero entre 1 y 99',
    ])
  })

  it('rechaza un JSON sin semilla entera', () => {
    const result = validateScenario({ ...testScenario, simulation: { timestep: 1 / 60, seed: 1.5 } })
    expect(result.ok).toBe(false)
  })
})

describe('snapshots', () => {
  it('parte del tick 0 sin compartir referencias con el escenario', () => {
    const s = createInitialSnapshot(testScenario)
    expect(s.tick).toBe(0)
    // El snapshot lleva el estado, no el guion.
    expect(s.players).toEqual(testScenario.players.map((p) => ({ id: p.id, team: p.team, number: p.number, role: p.role, position: p.position, velocity: { x: 0, y: 0, z: 0 } })))
    expect(s.agents).toEqual([])
    expect(s.ball.lastTouch).toEqual({ player: testScenario.ball.owner, tick: 0 })
    expect(s.players).not.toBe(testScenario.players)
    expect(Object.isFrozen(s.players[0]?.position)).toBe(true)
  })

  it('step avanza un tick y no muta el snapshot anterior', () => {
    const sim = createSimulation(testScenario)
    const s0 = sim.initial
    const s1 = step(sim, s0)
    expect(s1.tick).toBe(1)
    expect(s0.tick).toBe(0)
  })

  it('reset: volver a crear el snapshot inicial da el mismo estado', () => {
    const sim = createSimulation(testScenario)
    let s = sim.initial
    for (let i = 0; i < 120; i++) s = step(sim, s)
    expect(createInitialSnapshot(testScenario)).toEqual(createInitialSnapshot(testScenario))
    expect(s.tick).toBe(120)
  })
})
