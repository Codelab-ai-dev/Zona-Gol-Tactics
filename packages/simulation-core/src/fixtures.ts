import type { PathKeyframe, PlayerState, Scenario, ScenarioPlayer } from '@zgt/shared-types'
import { DEFAULT_PITCH } from './pitch.ts'

const zero = { x: 0, y: 0, z: 0 }

function player(id: string, team: PlayerState['team'], number: number, x: number, z: number, path: [number, number, number][]): ScenarioPlayer {
  const keyframes: PathKeyframe[] = path.map(([time, px, pz]) => ({ time, x: px, z: pz }))
  return { id, team, number, role: number === 1 ? 'goalkeeper' : 'outfield', position: { x, y: 0, z }, path: keyframes }
}

/**
 * Escenario mínimo 3v2 + portero usado por tests y por el smoke test de Node, con una
 * jugada guionizada de 6 s que termina en gol. Debe coincidir con apps/web/src/scenarios/test-scene.json.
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
  ball: { position: { x: 20.7, y: 0.11, z: 0 }, velocity: zero, owner: 'home-9' },
  // 9 abre a la banda para 7, 7 centra al segundo palo para 11 y 11 remata.
  passes: [
    { time: 2.2, to: 'home-7', speed: 16 },
    { time: 4.6, to: 'home-11', speed: 18 },
    { time: 6.3, target: { x: 53.5, z: -2 }, speed: 24 },
  ],
}

/** El mismo escenario sin balón con dueño ni pases: para pruebas que cambian la lista de jugadores. */
export const scenarioWithoutBallScript: Scenario = {
  schemaVersion: testScenario.schemaVersion,
  id: testScenario.id,
  name: testScenario.name,
  pitch: testScenario.pitch,
  simulation: testScenario.simulation,
  players: testScenario.players,
  ball: { position: testScenario.ball.position, velocity: zero },
}

const agent = (p: ScenarioPlayer): ScenarioPlayer => ({ id: p.id, team: p.team, number: p.number, role: p.role, position: p.position, controller: 'agent' })

/**
 * El mismo 3v2 sin guion: todos los jugadores son agentes y deciden por sí mismos.
 * Debe coincidir con apps/web/src/scenarios/ai-3v2.json.
 */
export const aiScenario: Scenario = {
  schemaVersion: testScenario.schemaVersion,
  id: 'ai-3v2',
  name: '3v2 con IA',
  pitch: testScenario.pitch,
  simulation: testScenario.simulation,
  players: testScenario.players.map(agent),
  ball: { position: testScenario.ball.position, velocity: zero, owner: 'home-9' },
}

const formationPlayer = (team: PlayerState['team'], number: number, x: number, z: number): ScenarioPlayer => ({
  id: `${team}-${number}`,
  team,
  number,
  role: number === 1 ? 'goalkeeper' : 'outfield',
  position: { x, y: 0, z },
  controller: 'agent',
})

/**
 * 6v6 con IA: portero, dos defensas, dos medios y un delantero por equipo (1-2-2-1), en
 * posición de saque. Las posiciones iniciales son la formación de cada equipo.
 * Debe coincidir con apps/web/src/scenarios/team-6v6.json.
 */
export const teamScenario: Scenario = {
  schemaVersion: testScenario.schemaVersion,
  id: 'team-6v6',
  name: '6v6 con IA',
  pitch: testScenario.pitch,
  simulation: testScenario.simulation,
  players: [
    formationPlayer('home', 1, -50, 0),
    formationPlayer('home', 4, -30, -10),
    formationPlayer('home', 5, -30, 10),
    formationPlayer('home', 6, -15, -14),
    formationPlayer('home', 8, -15, 14),
    formationPlayer('home', 9, -1.5, 0),
    formationPlayer('away', 1, 50, 0),
    formationPlayer('away', 2, 30, -10),
    formationPlayer('away', 3, 30, 10),
    formationPlayer('away', 7, 15, -14),
    formationPlayer('away', 10, 15, 14),
    formationPlayer('away', 11, 10, 0),
  ],
  ball: { position: { x: -0.8, y: 0.11, z: 0 }, velocity: zero, owner: 'home-9' },
}
