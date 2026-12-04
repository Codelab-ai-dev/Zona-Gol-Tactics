import type { WorldSnapshot } from '@zgt/shared-types'
import { ballSettled, interpolateSnapshots, step, type Simulation } from './world.ts'

export type PlaybackStatus = 'paused' | 'playing'

export const MIN_SPEED = 0.25
export const MAX_SPEED = 4
/** Como mucho se recupera este tiempo real por cuadro (p. ej. al volver de una pestaña oculta). */
export const MAX_FRAME_SECONDS = 0.25
/** Límite de ticks por cuadro: evita la espiral de recuperación si el equipo no da abasto. */
export const MAX_STEPS_PER_FRAME = 16

/** Órdenes de la UI. Se aplican entre ticks, nunca a mitad de uno. */
export type PlaybackCommand =
  | { readonly type: 'play' }
  | { readonly type: 'pause' }
  | { readonly type: 'toggle' }
  /** Pausa y avanza exactamente un tick. */
  | { readonly type: 'step' }
  /** Vuelve al estado inicial (tick 0) y pausa; conserva la velocidad. */
  | { readonly type: 'reset' }
  | { readonly type: 'setSpeed'; readonly speed: number }

export interface Playback {
  readonly simulation: Simulation
  /** Snapshot del tick anterior, para interpolar el dibujo. */
  readonly previous: WorldSnapshot
  readonly current: WorldSnapshot
  readonly status: PlaybackStatus
  /** Multiplicador de velocidad (1 = tiempo real). */
  readonly speed: number
  /** Tiempo de simulación pendiente, menor que un paso tras cada `advance`. */
  readonly accumulator: number
}

export function createPlayback(simulation: Simulation): Playback {
  return Object.freeze({
    simulation,
    previous: simulation.initial,
    current: simulation.initial,
    status: 'paused',
    speed: 1,
    accumulator: 0,
  })
}

// Con agentes, ballSettled ya incluye el límite de duración: la jugada acaba con gol, fuera o al agotarse.
const finishedAt = (sim: Simulation, s: WorldSnapshot) => (sim.agentIds.length > 0 || s.tick >= sim.endTick) && ballSettled(sim, s)

/** No queda nada por reproducir: el guion terminó y el balón está quieto (o fuera de juego). */
export const isFinished = (p: Playback) => finishedAt(p.simulation, p.current)

const update = (p: Playback, changes: Partial<Playback>): Playback => Object.freeze({ ...p, ...changes })

const rewind = (p: Playback): Playback =>
  update(p, { previous: p.simulation.initial, current: p.simulation.initial, status: 'paused', accumulator: 0 })

/**
 * Aplica una orden. Es pura y no lanza: una velocidad fuera de rango se ajusta al límite
 * más cercano y una no numérica se ignora.
 */
export function applyCommand(p: Playback, command: PlaybackCommand): Playback {
  switch (command.type) {
    case 'play':
      if (p.status === 'playing') return p
      // Como en un reproductor de vídeo: darle a reproducir al final empieza de nuevo.
      return update(isFinished(p) ? rewind(p) : p, { status: 'playing', accumulator: 0 })
    case 'pause':
      return p.status === 'paused' ? p : update(p, { status: 'paused', accumulator: 0 })
    case 'toggle':
      return applyCommand(p, { type: p.status === 'playing' ? 'pause' : 'play' })
    case 'step':
      return update(p, { previous: p.current, current: step(p.simulation, p.current), status: 'paused', accumulator: 0 })
    case 'reset':
      return rewind(p)
    case 'setSpeed': {
      if (!Number.isFinite(command.speed)) return p
      const speed = Math.min(MAX_SPEED, Math.max(MIN_SPEED, command.speed))
      return speed === p.speed ? p : update(p, { speed })
    }
  }
}

/**
 * Avanza el tiempo real transcurrido desde el último cuadro con un acumulador de paso fijo.
 * El tiempo real lo pone quien llama (el núcleo no lee relojes); el resultado en cada tick
 * no depende de cómo se repartan los cuadros, solo de cuántos ticks se den.
 */
export function advance(p: Playback, realSeconds: number): Playback {
  if (p.status !== 'playing' || !(realSeconds > 0)) return p
  const { timestep } = p.simulation
  let accumulator = p.accumulator + Math.min(realSeconds, MAX_FRAME_SECONDS) * p.speed
  let { previous, current } = p
  let steps = 0
  while (accumulator >= timestep && steps < MAX_STEPS_PER_FRAME) {
    previous = current
    current = step(p.simulation, current)
    accumulator -= timestep
    steps++
    if (finishedAt(p.simulation, current)) {
      return update(p, { previous: current, current, status: 'paused', accumulator: 0 })
    }
  }
  // Si se alcanzó el límite, el tiempo sobrante se descarta: la reproducción va más lenta
  // en vez de intentar recuperar un retraso que crece sin parar.
  if (accumulator >= timestep) accumulator = 0
  if (steps === 0) return update(p, { accumulator })
  return update(p, { previous, current, accumulator })
}

/** Lo que se dibuja: entre el tick anterior y el actual mientras se reproduce; el actual en pausa. */
export function renderSnapshot(p: Playback): WorldSnapshot {
  if (p.status !== 'playing') return p.current
  return interpolateSnapshots(p.previous, p.current, p.accumulator / p.simulation.timestep)
}
