import type { Scenario } from '@zgt/shared-types'
import { describe, expect, it } from 'vitest'
import { testScenario } from './fixtures.ts'
import { createRng, MAX_SCENARIO_BYTES, parseScenarioJson, serializeScenario, validateScenario } from './index.ts'

const errorsOf = (text: string) => {
  const r = parseScenarioJson(text)
  return r.ok ? [] : r.errors
}
const json = (patch: Record<string, unknown>) => JSON.stringify({ ...testScenario, ...patch })

describe('archivos de escenario', () => {
  it('ida y vuelta: exportar e importar da el mismo escenario y el mismo texto', () => {
    const text = serializeScenario(testScenario)
    const back = parseScenarioJson(text)
    expect(back.ok).toBe(true)
    if (!back.ok) return
    expect(back.scenario).toEqual(testScenario)
    expect(serializeScenario(back.scenario)).toBe(text)
    expect(text.endsWith('}\n')).toBe(true)
  })

  it('ida y vuelta con escenarios variados: el texto es estable', () => {
    const rng = createRng(77)
    for (let n = 0; n < 50; n++) {
      const s: Scenario = {
        ...testScenario,
        name: `Variante ${n} «ñ»`,
        players: testScenario.players.map((p) => ({ ...p, position: { x: p.position.x + rng.next(), y: 0, z: p.position.z - rng.next() } })),
        passes: testScenario.passes!.slice(0, Math.floor(rng.next() * 4)),
      }
      if (!validateScenario(s).ok) continue
      const text = serializeScenario(s)
      const back = parseScenarioJson(text)
      expect(back.ok).toBe(true)
      if (back.ok) expect(serializeScenario(back.scenario)).toBe(text)
    }
  })

  it('normaliza: orden canónico de campos y sin opcionales vacíos', () => {
    const messy = {
      ball: { owner: 'home-9', velocity: { z: 0, y: 0, x: 0 }, position: { z: 0, y: 0.11, x: 20.7 } },
      passes: [],
      players: testScenario.players.map((p) => ({ ...p, path: [] })),
      simulation: testScenario.simulation,
      pitch: testScenario.pitch,
      name: 'x',
      id: 'y',
      schemaVersion: 1,
    }
    const r = validateScenario(messy)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(Object.keys(r.scenario)).toEqual(['schemaVersion', 'id', 'name', 'pitch', 'simulation', 'players', 'ball'])
    expect(Object.keys(r.scenario.ball.position)).toEqual(['x', 'y', 'z'])
    expect(r.scenario.players.every((p) => p.path === undefined)).toBe(true)
    expect(Object.isFrozen(r.scenario.players[0]!.position)).toBe(true)
    expect(r.scenario.players).not.toBe(messy.players)
  })

  it('rechaza JSON roto con un mensaje legible', () => {
    expect(errorsOf('{"schemaVersion": 1,')[0]).toMatch(/^JSON no válido: /)
    expect(errorsOf('')[0]).toMatch(/^JSON no válido: /)
  })

  it('rechaza contenido que no es un escenario', () => {
    expect(errorsOf('[]')).toEqual(['el escenario debe ser un objeto JSON'])
    expect(errorsOf('null')).toEqual(['el escenario debe ser un objeto JSON'])
    expect(errorsOf('"hola"')).toEqual(['el escenario debe ser un objeto JSON'])
  })

  it('rechaza archivos demasiado grandes sin intentar leerlos', () => {
    expect(errorsOf(' '.repeat(MAX_SCENARIO_BYTES + 1))).toEqual(['el archivo es demasiado grande (máximo 1 MB)'])
  })

  it('distingue versiones futuras de versiones inválidas', () => {
    expect(errorsOf(json({ schemaVersion: 2 }))).toEqual([
      'schemaVersion: el archivo usa la versión 2, más nueva que la que admite esta aplicación (1)',
    ])
    expect(errorsOf(json({ schemaVersion: undefined }))).toEqual(['schemaVersion: se esperaba 1'])
    expect(errorsOf(json({ schemaVersion: '1' }))).toEqual(['schemaVersion: se esperaba 1'])
  })

  it('rechaza campos desconocidos en cualquier nivel (erratas)', () => {
    const player = { ...testScenario.players[0], posicion: { x: 0, y: 0, z: 0 } }
    const errors = errorsOf(
      json({
        pases: [],
        pitch: { ...testScenario.pitch, alto: 3 },
        players: [player, ...testScenario.players.slice(1)],
        ball: { ...testScenario.ball, position: { x: 0, y: 0.11, z: 0, w: 1 } },
        passes: [{ ...testScenario.passes![0], tipo: 'raso' }],
      }),
    )
    expect(errors).toEqual(
      expect.arrayContaining([
        'pases: campo desconocido',
        'pitch.alto: campo desconocido',
        'players[0].posicion: campo desconocido',
        'ball.position.w: campo desconocido',
        'passes[0].tipo: campo desconocido',
      ]),
    )
  })

  it('no exporta un escenario inválido', () => {
    expect(() => serializeScenario({ ...testScenario, name: 3 } as unknown as Scenario)).toThrow(/inválido/)
  })
})
