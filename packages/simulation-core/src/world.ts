import type { BallState, EntityId, PlayerState, Scenario, Vector3, WorldSnapshot } from '@zgt/shared-types'
import { compileTracks, scriptEndTick, trackPosition, type Track } from './script.ts'

// Copias explícitas en vez de structuredClone: el núcleo no depende de APIs del navegador ni de Node.
const vec = (v: Vector3): Vector3 => Object.freeze({ x: v.x, y: v.y, z: v.z })

// Solo copia los campos de estado: el guion (`path`) del escenario no forma parte del snapshot.
const copyPlayer = (p: PlayerState, position: Vector3 = p.position): PlayerState =>
  Object.freeze({ id: p.id, team: p.team, number: p.number, role: p.role, position: vec(position) })

const copyBall = (b: BallState): BallState => Object.freeze({ position: vec(b.position), velocity: vec(b.velocity) })

/** Snapshot inicial (tick 0). Es una copia profunda y congelada: el escenario original no se toca. */
export function createInitialSnapshot(scenario: Scenario): WorldSnapshot {
  return Object.freeze({
    tick: 0,
    pitch: Object.freeze({ length: scenario.pitch.length, width: scenario.pitch.width }),
    players: Object.freeze(scenario.players.map((p) => copyPlayer(p))),
    ball: copyBall(scenario.ball),
  })
}

/** Escenario preparado para simular: datos inmutables que no cambian durante la reproducción. */
export interface Simulation {
  readonly scenario: Scenario
  /** Paso fijo en segundos. */
  readonly timestep: number
  readonly initial: WorldSnapshot
  readonly tracks: ReadonlyMap<EntityId, Track>
  /** Tick en el que termina el último guion; 0 si no hay guiones. */
  readonly endTick: number
}

/** Prepara un escenario ya validado (ver validateScenario). */
export function createSimulation(scenario: Scenario): Simulation {
  const tracks = compileTracks(scenario)
  return Object.freeze({
    scenario,
    timestep: scenario.simulation.timestep,
    initial: createInitialSnapshot(scenario),
    tracks,
    endTick: scriptEndTick(tracks),
  })
}

/**
 * Avanza exactamente un tick de paso fijo. Es una función pura: el mismo snapshot produce
 * siempre el mismo resultado y el anterior no se modifica. Los jugadores sin guion
 * conservan el mismo objeto (compartición estructural). El balón no se mueve hasta ZGT-005.
 */
export function step(sim: Simulation, snapshot: WorldSnapshot): WorldSnapshot {
  const tick = snapshot.tick + 1
  const players = snapshot.players.map((p) => {
    const track = sim.tracks.get(p.id)
    if (!track) return p
    const { x, z } = trackPosition(track, tick)
    return x === p.position.x && z === p.position.z ? p : copyPlayer(p, { x, y: p.position.y, z })
  })
  return Object.freeze({ tick, pitch: snapshot.pitch, players: Object.freeze(players), ball: snapshot.ball })
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerpVec = (a: Vector3, b: Vector3, t: number): Vector3 =>
  a === b ? a : { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) }

/**
 * Estado intermedio entre dos snapshots consecutivos para dibujar entre ticks
 * (`alpha` 0 = `from`, 1 = `to`). Solo sirve para mostrar: nunca vuelve a la simulación.
 * Ambos snapshots deben venir de la misma simulación (mismos jugadores en el mismo orden).
 */
export function interpolateSnapshots(from: WorldSnapshot, to: WorldSnapshot, alpha: number): WorldSnapshot {
  const t = Math.min(1, Math.max(0, alpha))
  if (t === 1 || from === to) return to
  return {
    tick: to.tick,
    pitch: to.pitch,
    players: to.players.map((p, i) => {
      const prev = from.players[i]!
      if (prev.id !== p.id) throw new Error(`snapshots incompatibles: ${prev.id} ≠ ${p.id}`)
      return prev === p ? p : { ...p, position: lerpVec(prev.position, p.position, t) }
    }),
    ball: { position: lerpVec(from.ball.position, to.ball.position, t), velocity: to.ball.velocity },
  }
}
