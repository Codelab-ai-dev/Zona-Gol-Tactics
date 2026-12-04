import { aiScenario, step, teamScenario, testScenario } from '@zgt/simulation-core'
import { describe, expect, it } from 'vitest'
import { loadScene, loadTestScene, SCENES } from './loadScenario.ts'
import aiScene from './scenarios/ai-3v2.json'
import teamScene from './scenarios/team-6v6.json'
import testScene from './scenarios/test-scene.json'

describe('loadTestScene', () => {
  it('carga la escena de prueba con seis entidades, el balón y un guion de 6,3 s', () => {
    const scene = loadTestScene()
    expect(scene.ok).toBe(true)
    if (!scene.ok) return
    expect(scene.simulation.initial.players).toHaveLength(6)
    expect(scene.simulation.initial.tick).toBe(0)
    expect(scene.simulation.endTick * scene.simulation.timestep).toBeCloseTo(6.3)
    expect(scene.simulation.initial.ball.owner).toBe('home-9')
  })

  it('el JSON coincide con el fixture del núcleo', () => {
    expect(testScene).toEqual(JSON.parse(JSON.stringify(testScenario)))
  })

  it('devuelve errores en lugar de lanzar con un JSON inválido', () => {
    const scene = loadScene({ schemaVersion: 1 })
    expect(scene.ok).toBe(false)
    if (scene.ok) return
    expect(scene.errors.length).toBeGreaterThan(0)
  })
})

describe('escenas incluidas', () => {
  it('todas cargan; la de IA coincide con el fixture y sus agentes deciden', () => {
    for (const s of SCENES) expect(loadScene(s.data).ok).toBe(true)
    expect(aiScene).toEqual(JSON.parse(JSON.stringify(aiScenario)))
    expect(teamScene).toEqual(JSON.parse(JSON.stringify(teamScenario)))
    const scene = loadScene(aiScene)
    if (!scene.ok) throw new Error('debe cargar')
    let snap = scene.simulation.initial
    for (let i = 0; i < 10; i++) snap = step(scene.simulation, snap)
    expect(snap.agents).toHaveLength(6)
    expect(snap.agents.every((a) => a.decidedAt > 0 && a.action !== 'idle')).toBe(true)
  })
})
