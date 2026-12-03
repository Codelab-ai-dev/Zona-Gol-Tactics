import { SCENARIO_SCHEMA_VERSION, type Scenario } from '@zgt/shared-types'

export type ValidationResult = { ok: true; scenario: Scenario } | { ok: false; errors: string[] }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function checkVector(v: unknown, path: string, errors: string[]) {
  if (!isObj(v) || !isFiniteNum(v.x) || !isFiniteNum(v.y) || !isFiniteNum(v.z)) {
    errors.push(`${path}: se esperaba {x, y, z} con números finitos`)
  }
}

/**
 * Valida un escenario de origen externo (JSON). Devuelve todos los errores encontrados
 * en lugar de detenerse en el primero, para poder mostrarlos juntos en la UI.
 */
export function validateScenario(input: unknown): ValidationResult {
  const errors: string[] = []
  if (!isObj(input)) return { ok: false, errors: ['el escenario debe ser un objeto JSON'] }

  if (input.schemaVersion !== SCENARIO_SCHEMA_VERSION) {
    errors.push(`schemaVersion: se esperaba ${SCENARIO_SCHEMA_VERSION}`)
  }
  if (typeof input.id !== 'string' || !input.id) errors.push('id: texto no vacío requerido')
  if (typeof input.name !== 'string') errors.push('name: texto requerido')

  const { pitch, simulation, players, ball } = input
  if (!isObj(pitch) || !isFiniteNum(pitch.length) || !isFiniteNum(pitch.width) || pitch.length <= 0 || pitch.width <= 0) {
    errors.push('pitch: length y width deben ser números positivos')
  }
  if (!isObj(simulation) || !isFiniteNum(simulation.timestep) || simulation.timestep <= 0) {
    errors.push('simulation.timestep: número positivo requerido')
  }
  if (!isObj(simulation) || !Number.isInteger(simulation.seed)) {
    errors.push('simulation.seed: entero requerido')
  }

  if (!Array.isArray(players)) {
    errors.push('players: lista requerida')
  } else {
    const ids = new Set<string>()
    players.forEach((p: unknown, i) => {
      const path = `players[${i}]`
      if (!isObj(p)) return errors.push(`${path}: objeto requerido`)
      if (typeof p.id !== 'string' || !p.id) errors.push(`${path}.id: texto no vacío requerido`)
      else if (ids.has(p.id)) errors.push(`${path}.id: "${p.id}" está repetido`)
      else ids.add(p.id)
      if (p.team !== 'home' && p.team !== 'away') errors.push(`${path}.team: "home" o "away"`)
      if (p.role !== 'goalkeeper' && p.role !== 'outfield') errors.push(`${path}.role: "goalkeeper" u "outfield"`)
      if (!Number.isInteger(p.number) || (p.number as number) < 0) errors.push(`${path}.number: entero no negativo`)
      checkVector(p.position, `${path}.position`, errors)
    })
  }

  if (!isObj(ball)) {
    errors.push('ball: objeto requerido')
  } else {
    checkVector(ball.position, 'ball.position', errors)
    checkVector(ball.velocity, 'ball.velocity', errors)
  }

  return errors.length ? { ok: false, errors } : { ok: true, scenario: input as unknown as Scenario }
}
