import { createInitialSnapshot, validateScenario } from '@zgt/simulation-core'
import type { WorldSnapshot } from '@zgt/shared-types'
import testScene from './scenarios/test-scene.json'

export type LoadedScene = { ok: true; name: string; snapshot: WorldSnapshot } | { ok: false; errors: string[] }

export function loadScene(input: unknown): LoadedScene {
  const result = validateScenario(input)
  if (!result.ok) return result
  return { ok: true, name: result.scenario.name, snapshot: createInitialSnapshot(result.scenario) }
}

export const loadTestScene = (): LoadedScene => loadScene(testScene)
