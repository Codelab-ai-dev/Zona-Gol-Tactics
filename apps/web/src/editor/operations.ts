import type { EntityId, PathKeyframe, PlayerController, Scenario, ScenarioPlayer, ScriptedPass } from '@zgt/shared-types'
import { PATH_MARGIN } from '@zgt/simulation-core'

/**
 * Ediciones de un escenario. Son funciones puras: devuelven un escenario nuevo y no validan
 * (eso lo hace validateScenario sobre el resultado), salvo mantener las coordenadas dentro
 * de lo que el campo admite y redondearlas a 0,1 m para que el JSON quede legible.
 */

/** Precisión de las coordenadas editadas: 0,1 m. */
export const roundCoord = (v: number) => Math.round(v * 10) / 10
/** Precisión de los tiempos editados: 0,1 s. */
export const roundTime = (v: number) => Math.round(v * 10) / 10

/** Copia sin un campo opcional (no deja `campo: undefined`, que ensuciaría el JSON). */
function without<T extends object, K extends keyof T>(o: T, key: K): Omit<T, K> {
  const copy: Partial<T> = { ...o }
  delete copy[key]
  return copy as Omit<T, K>
}

const clampTo = (v: number, limit: number) => Math.min(limit, Math.max(-limit, v))

/** Coordenada dentro del campo más el margen de los guiones (o solo el campo, si `inside`). */
export function clampPoint(s: Scenario, x: number, z: number, inside = false) {
  const margin = inside ? 0 : PATH_MARGIN
  return {
    x: roundCoord(clampTo(x, s.pitch.length / 2 + margin)),
    z: roundCoord(clampTo(z, s.pitch.width / 2 + margin)),
  }
}

const mapPlayer = (s: Scenario, id: EntityId, f: (p: ScenarioPlayer) => ScenarioPlayer): Scenario => ({
  ...s,
  players: s.players.map((p) => (p.id === id ? f(p) : p)),
})

/** Mueve la posición inicial. Si el jugador tiene el balón, el balón le acompaña. */
export function movePlayerStart(s: Scenario, id: EntityId, x: number, z: number): Scenario {
  const player = s.players.find((p) => p.id === id)
  if (!player) return s
  const to = clampPoint(s, x, z)
  const dx = to.x - player.position.x
  const dz = to.z - player.position.z
  const moved = mapPlayer(s, id, (p) => ({ ...p, position: { ...p.position, x: to.x, z: to.z } }))
  if (s.ball.owner !== id) return moved
  const ball = clampPoint(s, s.ball.position.x + dx, s.ball.position.z + dz, true)
  return { ...moved, ball: { ...s.ball, position: { ...s.ball.position, ...ball } } }
}

const setPath = (s: Scenario, id: EntityId, path: readonly PathKeyframe[]): Scenario =>
  mapPlayer(s, id, (p) => {
    return path.length ? { ...p, path } : without(p, 'path')
  })

export function setKeyframe(s: Scenario, id: EntityId, index: number, patch: Partial<PathKeyframe>): Scenario {
  const path = s.players.find((p) => p.id === id)?.path
  const k = path?.[index]
  if (!path || !k) return s
  const xz = clampPoint(s, patch.x ?? k.x, patch.z ?? k.z)
  const time = patch.time === undefined ? k.time : roundTime(patch.time)
  return setPath(s, id, path.map((q, i) => (i === index ? { time, ...xz } : q)))
}

/** Añade un punto al final: 2 s después del último, en el mismo sitio (luego se arrastra). */
export function addKeyframe(s: Scenario, id: EntityId): Scenario {
  const player = s.players.find((p) => p.id === id)
  if (!player) return s
  const path = player.path ?? []
  const last = path[path.length - 1]
  const point = last ?? { time: 0, x: player.position.x, z: player.position.z }
  return setPath(s, id, [...path, { time: roundTime(point.time + 2), x: point.x, z: point.z }])
}

export function removeKeyframe(s: Scenario, id: EntityId, index: number): Scenario {
  const path = s.players.find((p) => p.id === id)?.path
  if (!path?.[index]) return s
  return setPath(s, id, path.filter((_, i) => i !== index))
}

export function moveBall(s: Scenario, x: number, z: number): Scenario {
  const to = clampPoint(s, x, z, true)
  return { ...s, ball: { ...s.ball, position: { ...s.ball.position, ...to } } }
}

/** Da el balón a un jugador (lo coloca 0,7 m delante de él, hacia +X) o lo deja suelto. */
export function setBallOwner(s: Scenario, owner: EntityId | null): Scenario {
  const ball = without(s.ball, 'owner')
  if (owner === null) return { ...s, ball }
  const p = s.players.find((q) => q.id === owner)
  if (!p) return s
  const at = clampPoint(s, p.position.x + 0.7, p.position.z, true)
  return { ...s, ball: { ...ball, owner, position: { ...ball.position, ...at }, velocity: { x: 0, y: 0, z: 0 } } }
}

const setPasses = (s: Scenario, passes: readonly ScriptedPass[]): Scenario => {
  return passes.length ? { ...s, passes } : without(s, 'passes')
}

/** Nuevo pase 2 s después del último, a 15 m/s, al primer compañero que no tenga el balón. */
export function addPass(s: Scenario): Scenario {
  const passes = s.passes ?? []
  const last = passes[passes.length - 1]
  const holder = last?.to ?? s.ball.owner
  const team = s.players.find((p) => p.id === holder)?.team ?? 'home'
  const to = s.players.find((p) => p.team === team && p.id !== holder) ?? s.players.find((p) => p.id !== holder)
  if (!to) return s
  return setPasses(s, [...passes, { time: roundTime((last?.time ?? 0) + 2), speed: 15, to: to.id }])
}

export type PassDestination = { to: EntityId } | { target: { x: number; z: number } }

export function setPass(s: Scenario, index: number, patch: { time?: number; speed?: number; destination?: PassDestination }): Scenario {
  const pass = s.passes?.[index]
  if (!s.passes || !pass) return s
  const destination: PassDestination =
    patch.destination ?? (pass.to !== undefined ? { to: pass.to } : { target: pass.target ?? { x: 0, z: 0 } })
  const next: ScriptedPass = {
    time: patch.time === undefined ? pass.time : roundTime(patch.time),
    speed: patch.speed === undefined ? pass.speed : Math.round(patch.speed * 10) / 10,
    ...('to' in destination ? { to: destination.to } : { target: clampPoint(s, destination.target.x, destination.target.z) }),
  }
  return setPasses(s, s.passes.map((p, i) => (i === index ? next : p)))
}

export function removePass(s: Scenario, index: number): Scenario {
  if (!s.passes?.[index]) return s
  return setPasses(s, s.passes.filter((_, i) => i !== index))
}

/**
 * Cambia quién mueve al jugador. Un agente decide solo, así que pierde su ruta (deshacer la
 * recupera); volver al guion lo deja sin ruta, quieto en su posición inicial.
 */
export function setController(s: Scenario, id: EntityId, controller: PlayerController): Scenario {
  return mapPlayer(s, id, (p) => {
    const base = without(without(p, 'path'), 'controller')
    return controller === 'agent' ? { ...base, controller } : p.controller === 'agent' ? base : p
  })
}
