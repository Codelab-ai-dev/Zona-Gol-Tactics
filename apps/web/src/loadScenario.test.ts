import { testScenario } from '@zgt/simulation-core'
import { describe, expect, it } from 'vitest'
import { loadScene, loadTestScene } from './loadScenario.ts'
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
