import type { Scenario } from '@zgt/shared-types'
import { playerAgent } from '@zgt/player-ai'
import { createSimulation, validateScenario, type Simulation } from '@zgt/simulation-core'
import aiScene from './scenarios/ai-3v2.json'
import teamScene from './scenarios/team-6v6.json'
import testScene from './scenarios/test-scene.json'

export type LoadedScene =
  | { ok: true; name: string; scenario: Scenario; simulation: Simulation }
  | { ok: false; errors: string[] }

/** Simulación de un escenario válido, con la IA de @zgt/player-ai para los jugadores agente. */
export const simulate = (scenario: Scenario): Simulation => createSimulation(scenario, { agents: playerAgent })

export function loadScene(input: unknown): LoadedScene {
  const result = validateScenario(input)
  if (!result.ok) return result
  return { ok: true, name: result.scenario.name, scenario: result.scenario, simulation: simulate(result.scenario) }
}

/** Escenas incluidas en la aplicación. La primera es la que se abre al empezar. */
export const SCENES = [
  { id: 'test-3v2', label: '3v2 guionizado', data: testScene as unknown },
  { id: 'ai-3v2', label: '3v2 con IA', data: aiScene as unknown },
  { id: 'team-6v6', label: '6v6 con IA', data: teamScene as unknown },
] as const

export const loadTestScene = (): LoadedScene => loadScene(testScene)
