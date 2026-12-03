import type { EntityId, Scenario } from '@zgt/shared-types'
import { secondsToTicks } from './time.ts'

/** Punto de paso ya convertido a ticks enteros. */
export interface TrackPoint {
  readonly tick: number
  readonly x: number
  readonly z: number
}

/** Guion de un jugador: puntos ordenados por tick; el primero es su posición inicial en el tick 0. */
export type Track = readonly TrackPoint[]

/**
 * Convierte los guiones del escenario (segundos) a ticks. Se hace una sola vez al crear la
 * simulación: así la posición en cada tick es una función pura del tick y no acumula error.
 * Solo incluye a los jugadores que tienen guion.
 */
export function compileTracks(scenario: Scenario): ReadonlyMap<EntityId, Track> {
  const tracks = new Map<EntityId, Track>()
  for (const p of scenario.players) {
    if (!p.path?.length) continue
    const start: TrackPoint = { tick: 0, x: p.position.x, z: p.position.z }
    const points = p.path.map((k) => ({ tick: secondsToTicks(k.time, scenario.simulation.timestep), x: k.x, z: k.z }))
    tracks.set(p.id, Object.freeze([start, ...points].map((t) => Object.freeze(t))))
  }
  return tracks
}

/** Último tick con movimiento guionizado; 0 si nadie tiene guion. */
export function scriptEndTick(tracks: ReadonlyMap<EntityId, Track>): number {
  let end = 0
  for (const track of tracks.values()) end = Math.max(end, track[track.length - 1]!.tick)
  return end
}

/** Posición (x, z) del guion en un tick: interpolación lineal entre los puntos que lo rodean. */
export function trackPosition(track: Track, tick: number): { x: number; z: number } {
  const last = track[track.length - 1]!
  if (tick >= last.tick) return { x: last.x, z: last.z }
  if (tick <= 0) return { x: track[0]!.x, z: track[0]!.z }
  let i = 1
  while (track[i]!.tick < tick) i++
  const a = track[i - 1]!
  const b = track[i]!
  const t = (tick - a.tick) / (b.tick - a.tick)
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
}
