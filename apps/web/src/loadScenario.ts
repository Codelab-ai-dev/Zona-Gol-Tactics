import { createSimulation, validateScenario, type Simulation } from '@zgt/simulation-core'
import testScene from './scenarios/test-scene.json'

export type LoadedScene = { ok: true; name: string; simulation: Simulation } | { ok: false; errors: string[] }

export function loadScene(input: unknown): LoadedScene {
  const result = validateScenario(input)
  if (!result.ok) return result
  return { ok: true, name: result.scenario.name, simulation: createSimulation(result.scenario) }
}

export const loadTestScene = (): LoadedScene => loadScene(testScene)
