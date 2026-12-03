import type { PlayerState, Scenario } from '@zgt/shared-types'
import { DEFAULT_PITCH } from './pitch.ts'

const zero = { x: 0, y: 0, z: 0 }

function player(id: string, team: PlayerState['team'], number: number, x: number, z: number): PlayerState {
  return { id, team, number, role: number === 1 ? 'goalkeeper' : 'outfield', position: { x, y: 0, z } }
}

/** Escenario mínimo 3v2 + portero usado por tests y por el smoke test de Node. */
export const testScenario: Scenario = {
  schemaVersion: 1,
  id: 'test-3v2',
  name: 'Escena de prueba 3v2',
  pitch: DEFAULT_PITCH,
  simulation: { timestep: 1 / 60, seed: 42 },
  players: [
    player('home-9', 'home', 9, 20, 0),
    player('home-7', 'home', 7, 18, -12),
    player('home-11', 'home', 11, 18, 12),
    player('away-4', 'away', 4, 32, -5),
    player('away-5', 'away', 5, 32, 5),
    player('away-1', 'away', 1, 51, 0),
  ],
  ball: { position: { x: 21, y: 0.11, z: 0 }, velocity: zero },
}
