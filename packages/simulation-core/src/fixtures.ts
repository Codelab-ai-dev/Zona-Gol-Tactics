import type { PathKeyframe, PlayerState, Scenario, ScenarioPlayer } from '@zgt/shared-types'
import { DEFAULT_PITCH } from './pitch.ts'

const zero = { x: 0, y: 0, z: 0 }

function player(id: string, team: PlayerState['team'], number: number, x: number, z: number, path: [number, number, number][]): ScenarioPlayer {
  const keyframes: PathKeyframe[] = path.map(([time, px, pz]) => ({ time, x: px, z: pz }))
  return { id, team, number, role: number === 1 ? 'goalkeeper' : 'outfield', position: { x, y: 0, z }, path: keyframes }
}

/**
 * Escenario mínimo 3v2 + portero usado por tests y por el smoke test de Node, con una
 * jugada guionizada de 6 s. Debe coincidir con apps/web/src/scenarios/test-scene.json.
 */
export const testScenario: Scenario = {
  schemaVersion: 1,
  id: 'test-3v2',
  name: 'Escena de prueba 3v2',
  pitch: DEFAULT_PITCH,
  simulation: { timestep: 1 / 60, seed: 42 },
  players: [
    player('home-9', 'home', 9, 20, 0, [[2, 24, -2], [5, 36, -3]]),
    player('home-7', 'home', 7, 18, -12, [[3, 34, -16], [6, 44, -12]]),
    player('home-11', 'home', 11, 18, 12, [[2.5, 28, 14], [6, 42, 8]]),
    player('away-4', 'away', 4, 32, -5, [[3, 30, -8], [6, 38, -6]]),
    player('away-5', 'away', 5, 32, 5, [[3, 31, 4], [6, 39, 3]]),
    player('away-1', 'away', 1, 51, 0, [[4, 49, -1], [6, 48.5, -1.5]]),
  ],
  ball: { position: { x: 21, y: 0.11, z: 0 }, velocity: zero },
}
