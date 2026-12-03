import type { Scenario } from '@zgt/shared-types'
import { createSimulation, validateScenario, type Simulation } from '@zgt/simulation-core'
import testScene from './scenarios/test-scene.json'

export type LoadedScene =
  | { ok: true; name: string; scenario: Scenario; simulation: Simulation }
  | { ok: false; errors: string[] }

export function loadScene(input: unknown): LoadedScene {
  const result = validateScenario(input)
  if (!result.ok) return result
  return { ok: true, name: result.scenario.name, scenario: result.scenario, simulation: createSimulation(result.scenario) }
}

export const loadTestScene = (): LoadedScene => loadScene(testScene)
