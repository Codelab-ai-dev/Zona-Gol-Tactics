import type { BallState, PlayerState, Scenario, Vector3, WorldSnapshot } from '@zgt/shared-types'

// Copias explícitas en vez de structuredClone: el núcleo no depende de APIs del navegador ni de Node.
const vec = (v: Vector3): Vector3 => Object.freeze({ x: v.x, y: v.y, z: v.z })

const copyPlayer = (p: PlayerState): PlayerState =>
  Object.freeze({ id: p.id, team: p.team, number: p.number, role: p.role, position: vec(p.position) })

const copyBall = (b: BallState): BallState => Object.freeze({ position: vec(b.position), velocity: vec(b.velocity) })

/** Snapshot inicial (tick 0). Es una copia profunda y congelada: el escenario original no se toca. */
export function createInitialSnapshot(scenario: Scenario): WorldSnapshot {
  return Object.freeze({
    tick: 0,
    pitch: Object.freeze({ length: scenario.pitch.length, width: scenario.pitch.width }),
    players: Object.freeze(scenario.players.map(copyPlayer)),
    ball: copyBall(scenario.ball),
  })
}

/**
 * Avanza un tick. En ZGT-001 todavía no hay cinemática (llega en ZGT-004/005): solo
 * avanza el contador y la base queda lista para el bucle de paso fijo.
 */
export function step(snapshot: WorldSnapshot): WorldSnapshot {
  return Object.freeze({ ...snapshot, tick: snapshot.tick + 1 })
}
