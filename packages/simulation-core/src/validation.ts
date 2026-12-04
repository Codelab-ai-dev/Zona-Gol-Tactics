import { SCENARIO_SCHEMA_VERSION, type Scenario } from '@zgt/shared-types'
import { normalizeScenario } from './normalize.ts'
import { MAX_PASS_SPEED, MIN_PASS_SPEED } from './ball.ts'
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

/**
 * Campos permitidos por objeto. Un campo desconocido es casi siempre una errata ("pases",
 * "posicion") que de otro modo se ignoraría en silencio, así que se rechaza.
 */
const FIELDS = {
  scenario: ['schemaVersion', 'id', 'name', 'pitch', 'simulation', 'players', 'ball', 'passes'],
  pitch: ['length', 'width'],
  simulation: ['timestep', 'seed'],
  player: ['id', 'team', 'number', 'role', 'position', 'path', 'controller'],
  vector: ['x', 'y', 'z'],
  keyframe: ['time', 'x', 'z'],
  ball: ['position', 'velocity', 'owner'],
  pass: ['time', 'speed', 'to', 'target'],
  point: ['x', 'z'],
} as const

function checkFields(v: unknown, allowed: readonly string[], path: string, errors: string[]) {
  if (!isObj(v)) return
  for (const key of Object.keys(v)) {
    if (!allowed.includes(key)) errors.push(`${path ? `${path}.` : ''}${key}: campo desconocido`)
  }
}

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
    checkFields(k, FIELDS.keyframe, path, errors)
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

/** Valida los pases guionizados; `ids` son los jugadores válidos del escenario. */
function checkPasses(passes: unknown, ids: ReadonlySet<string>, ctx: PathContext, errors: string[]) {
  if (passes === undefined) return
  if (!Array.isArray(passes)) return void errors.push('passes: lista requerida')
  let prevTime = 0
  let prevTick = 0
  passes.forEach((k: unknown, i) => {
    const at = `passes[${i}]`
    if (!isObj(k)) return void errors.push(`${at}: objeto requerido`)
    checkFields(k, FIELDS.pass, at, errors)
    checkFields(k.target, FIELDS.point, `${at}.target`, errors)
    if (!isFiniteNum(k.time) || k.time <= prevTime) {
      errors.push(`${at}.time: número mayor que ${prevTime} s requerido`)
    } else {
      if (k.time > MAX_SCRIPT_SECONDS) errors.push(`${at}.time: máximo ${MAX_SCRIPT_SECONDS} s`)
      const tick = ctx.timestep ? secondsToTicks(k.time, ctx.timestep) : Number.NaN
      if (ctx.timestep && tick <= prevTick) {
        errors.push(`${at}.time: demasiado cerca del pase anterior (menos de un paso de simulación)`)
      }
      prevTime = k.time
      prevTick = tick
    }
    if (!isFiniteNum(k.speed) || k.speed < MIN_PASS_SPEED || k.speed > MAX_PASS_SPEED) {
      errors.push(`${at}.speed: entre ${MIN_PASS_SPEED} y ${MAX_PASS_SPEED} m/s`)
    }
    if ((k.to === undefined) === (k.target === undefined)) {
      errors.push(`${at}: indica "to" (jugador) o "target" (punto), uno de los dos`)
    } else if (k.to !== undefined) {
      if (typeof k.to !== 'string' || !ids.has(k.to)) errors.push(`${at}.to: debe ser el id de un jugador`)
    } else if (!isObj(k.target) || !isFiniteNum(k.target.x) || !isFiniteNum(k.target.z)) {
      errors.push(`${at}.target: se esperaba {x, z} con números finitos`)
    } else if (ctx.bounds && (Math.abs(k.target.x) > ctx.bounds.x || Math.abs(k.target.z) > ctx.bounds.z)) {
      errors.push(`${at}.target: fuera de la cancha (margen máximo ${PATH_MARGIN} m)`)
    }
  })
}

function checkVector(v: unknown, path: string, errors: string[]) {
  checkFields(v, FIELDS.vector, path, errors)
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

  const version = input.schemaVersion
  if (typeof version === 'number' && Number.isInteger(version) && version > SCENARIO_SCHEMA_VERSION) {
    // Sin seguir: el resto de errores no tendría sentido con un formato que no conocemos.
    return {
      ok: false,
      errors: [`schemaVersion: el archivo usa la versión ${version}, más nueva que la que admite esta aplicación (${SCENARIO_SCHEMA_VERSION})`],
    }
  }
  if (version !== SCENARIO_SCHEMA_VERSION) errors.push(`schemaVersion: se esperaba ${SCENARIO_SCHEMA_VERSION}`)
  checkFields(input, FIELDS.scenario, '', errors)
  if (typeof input.id !== 'string' || !input.id) errors.push('id: texto no vacío requerido')
  if (typeof input.name !== 'string') errors.push('name: texto requerido')

  const { pitch, simulation, players, ball, passes } = input
  if (!isObj(pitch)) errors.push('pitch: objeto requerido')
  else errors.push(...pitchErrors({ length: pitch.length, width: pitch.width }))
  checkFields(pitch, FIELDS.pitch, 'pitch', errors)
  checkFields(simulation, FIELDS.simulation, 'simulation', errors)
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

  const ids = new Set<string>()
  if (!Array.isArray(players)) {
    errors.push('players: lista requerida')
  } else {
    // Dorsal único por equipo: junto con el id, identifica al jugador de forma estable en la UI.
    const numbers = new Set<string>()
    players.forEach((p: unknown, i) => {
      const path = `players[${i}]`
      if (!isObj(p)) return errors.push(`${path}: objeto requerido`)
      checkFields(p, FIELDS.player, path, errors)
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
      if (p.controller !== undefined && p.controller !== 'script' && p.controller !== 'agent') {
        errors.push(`${path}.controller: "script" o "agent"`)
      } else if (p.controller === 'agent' && Array.isArray(p.path) && p.path.length > 0) {
        errors.push(`${path}.path: un jugador con controller "agent" no tiene ruta`)
      }
    })
  }

  if (!isObj(ball)) {
    errors.push('ball: objeto requerido')
  } else {
    checkFields(ball, FIELDS.ball, 'ball', errors)
    checkVector(ball.position, 'ball.position', errors)
    checkVector(ball.velocity, 'ball.velocity', errors)
    const lines = pathCtx.bounds && { x: pathCtx.bounds.x - PATH_MARGIN, z: pathCtx.bounds.z - PATH_MARGIN }
    if (lines && isObj(ball.position) && isFiniteNum(ball.position.x) && isFiniteNum(ball.position.z)) {
      if (Math.abs(ball.position.x) > lines.x || Math.abs(ball.position.z) > lines.z) {
        errors.push('ball.position: debe empezar dentro del campo')
      }
    }
    if (isObj(ball.velocity) && isFiniteNum(ball.velocity.x) && isFiniteNum(ball.velocity.z)) {
      if (Math.hypot(ball.velocity.x, ball.velocity.z) > MAX_PASS_SPEED) {
        errors.push(`ball.velocity: máximo ${MAX_PASS_SPEED} m/s`)
      }
    }
    if (ball.owner !== undefined && (typeof ball.owner !== 'string' || !ids.has(ball.owner))) {
      errors.push('ball.owner: debe ser el id de un jugador')
    }
  }

  checkPasses(passes, ids, pathCtx, errors)

  // El resultado es una copia limpia y congelada, en el orden canónico de campos: no
  // comparte referencias con la entrada y se serializa siempre igual.
  return errors.length ? { ok: false, errors } : { ok: true, scenario: normalizeScenario(input as unknown as Scenario) }
}
