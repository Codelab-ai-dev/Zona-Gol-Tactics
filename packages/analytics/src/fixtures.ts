import type { Scenario, ScenarioPlayer } from '@zgt/shared-types'
import { testScenario } from '@zgt/simulation-core'

/**
 * Escenarios sintéticos con resultado conocido para validar las capas de análisis. Todos los
 * jugadores están quietos (sin ruta ni IA), así que el snapshot inicial es el que se analiza.
 * Deben coincidir con apps/web/e2e/fixtures/*.json.
 */

const at = (x: number, z: number) => ({ x, y: 0, z })
const player = (id: string, x: number, z: number): ScenarioPlayer => ({
  id,
  team: id.startsWith('home') ? 'home' : 'away',
  number: Number(id.split('-')[1]),
  role: 'outfield',
  position: at(x, z),
})

const base = {
  schemaVersion: testScenario.schemaVersion,
  pitch: testScenario.pitch,
  simulation: testScenario.simulation,
}

/**
 * Control del espacio: un jugador por equipo en esquinas opuestas del campo, simétricas
 * respecto del centro. Cada uno controla su lado, el centro es 50 % y el reparto total es
 * exactamente 50/50.
 */
export const controlFixture: Scenario = {
  ...base,
  id: 'analytics-control',
  name: 'Análisis: control del espacio',
  players: [player('home-6', -25, -15), player('away-6', 25, 15)],
  ball: { position: { x: 0, y: 0.11, z: 0 }, velocity: at(0, 0) },
}

/**
 * Líneas de pase: el 9 local tiene el balón y tiene tres compañeros.
 * - Hacia el 7 (20 m por delante) no hay ningún rival: línea abierta.
 * - Hacia el 11 (20 m a un lado) hay un rival justo en medio: línea cortada.
 * - Hacia el 8 (atrás a la izquierda) hay un rival cerca de la línea pero algo lejos para
 *   llegar a tiempo con margen: línea arriesgada.
 */
export const lanesFixture: Scenario = {
  ...base,
  id: 'analytics-lanes',
  name: 'Análisis: líneas de pase',
  players: [
    player('home-9', 0, 0),
    player('home-7', 20, 0),
    player('home-11', 0, 20),
    player('home-8', -15, -12),
    player('away-4', 0.5, 10),
    player('away-5', -11, -1.5),
  ],
  ball: { position: { x: 0.7, y: 0.11, z: 0 }, velocity: at(0, 0), owner: 'home-9' },
}
