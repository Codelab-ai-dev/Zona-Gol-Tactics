import { SCENARIO_SCHEMA_VERSION, type Scenario } from '@zgt/shared-types'
import { pitchErrors } from './pitch.ts'
import { secondsToTicks } from './time.ts'

export const MIN_SHIRT_NUMBER = 1
export const MAX_SHIRT_NUMBER = 99

/** Un sprint de élite ronda los 10–11 m/s; por encima de esto el guion no es realista. */
export const MAX_PLAYER_SPEED = 12
/** Duración máxima de un guion. */
export const MAX_SCRIPT_SECONDS = 600
/** Distancia máxima fuera de las líneas a la que puede ir un jugador guionizado. */
export const PATH_MARGIN = 5

export type ValidationResult = { ok: true; scenario: Scenario } | { ok: false; errors: string[] }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

interface PathContext {
  /** Medio largo/ancho más el margen; null si la cancha no es válida. */
  bounds: { x: number; z: number } | null
  /** Paso de simulación; null si no es válido. */
  timestep: number | null
}

/** Valida el guion de un jugador. `start` es su posición inicial, si es válida. */
function checkPath(keyframes: unknown, start: unknown, base: string, ctx: PathContext, errors: string[]) {
  if (keyframes === undefined) return
  if (!Array.isArray(keyframes)) return void errors.push(`${base}: lista requerida`)
  let prev: { time: number; x: number; z: number; tick: number } | null =
    isObj(start) && isFiniteNum(start.x) && isFiniteNum(start.z) ? { time: 0, x: start.x, z: start.z, tick: 0 } : null
  let prevTime = 0
  keyframes.forEach((k: unknown, i) => {
    const path = `${base}[${i}]`
    if (!isObj(k) || !isFiniteNum(k.time) || !isFiniteNum(k.x) || !isFiniteNum(k.z)) {
      prev = null
      return void errors.push(`${path}: se esperaba {time, x, z} con números finitos`)
    }
    const { time, x, z } = k
    if (time <= prevTime) errors.push(`${path}.time: debe ser mayor que ${prevTime} s`)
    else if (time > MAX_SCRIPT_SECONDS) errors.push(`${path}.time: máximo ${MAX_SCRIPT_SECONDS} s`)
    prevTime = Math.max(prevTime, time)
    if (ctx.bounds && (Math.abs(x) > ctx.bounds.x || Math.abs(z) > ctx.bounds.z)) {
      errors.push(`${path}: fuera de la cancha (margen máximo ${PATH_MARGIN} m)`)
    }
    const tick = ctx.timestep ? secondsToTicks(time, ctx.timestep) : Number.NaN
    if (prev && ctx.timestep && time > prev.time) {
      if (tick <= prev.tick) {
        errors.push(`${path}.time: demasiado cerca del punto anterior (menos de un paso de simulación)`)
      } else {
        const speed = Math.hypot(x - prev.x, z - prev.z) / ((tick - prev.tick) * ctx.timestep)
        if (speed > MAX_PLAYER_SPEED) {
          errors.push(`${path}: velocidad de ${speed.toFixed(1)} m/s, máximo ${MAX_PLAYER_SPEED} m/s`)
        }
      }
    }
    prev = { time, x, z, tick }
  })
}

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
  if (!isObj(pitch)) errors.push('pitch: objeto requerido')
  else errors.push(...pitchErrors({ length: pitch.length, width: pitch.width }))
  if (!isObj(simulation) || !isFiniteNum(simulation.timestep) || simulation.timestep <= 0) {
    errors.push('simulation.timestep: número positivo requerido')
  }
  if (!isObj(simulation) || !Number.isInteger(simulation.seed)) {
    errors.push('simulation.seed: entero requerido')
  }

  const pathCtx: PathContext = {
    bounds:
      isObj(pitch) && pitchErrors({ length: pitch.length, width: pitch.width }).length === 0
        ? { x: (pitch.length as number) / 2 + PATH_MARGIN, z: (pitch.width as number) / 2 + PATH_MARGIN }
        : null,
    timestep: isObj(simulation) && isFiniteNum(simulation.timestep) && simulation.timestep > 0 ? simulation.timestep : null,
  }

  if (!Array.isArray(players)) {
    errors.push('players: lista requerida')
  } else {
    const ids = new Set<string>()
    // Dorsal único por equipo: junto con el id, identifica al jugador de forma estable en la UI.
    const numbers = new Set<string>()
    players.forEach((p: unknown, i) => {
      const path = `players[${i}]`
      if (!isObj(p)) return errors.push(`${path}: objeto requerido`)
      if (typeof p.id !== 'string' || !p.id) errors.push(`${path}.id: texto no vacío requerido`)
      else if (ids.has(p.id)) errors.push(`${path}.id: "${p.id}" está repetido`)
      else ids.add(p.id)
      if (p.team !== 'home' && p.team !== 'away') errors.push(`${path}.team: "home" o "away"`)
      if (p.role !== 'goalkeeper' && p.role !== 'outfield') errors.push(`${path}.role: "goalkeeper" u "outfield"`)
      if (!Number.isInteger(p.number) || (p.number as number) < MIN_SHIRT_NUMBER || (p.number as number) > MAX_SHIRT_NUMBER) {
        errors.push(`${path}.number: entero entre ${MIN_SHIRT_NUMBER} y ${MAX_SHIRT_NUMBER}`)
      } else if (p.team === 'home' || p.team === 'away') {
        const key = `${p.team}:${p.number}`
        if (numbers.has(key)) errors.push(`${path}.number: el dorsal ${p.number} está repetido en "${p.team}"`)
        else numbers.add(key)
      }
      checkVector(p.position, `${path}.position`, errors)
      checkPath(p.path, p.position, `${path}.path`, pathCtx, errors)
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
