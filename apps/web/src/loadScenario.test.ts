import { describe, expect, it } from 'vitest'
import { loadScene, loadTestScene } from './loadScenario.ts'

describe('loadTestScene', () => {
  it('carga la escena de prueba con seis entidades y el balón', () => {
    const scene = loadTestScene()
    expect(scene.ok).toBe(true)
    if (!scene.ok) return
    expect(scene.snapshot.players).toHaveLength(6)
    expect(scene.snapshot.tick).toBe(0)
  })

  it('devuelve errores en lugar de lanzar con un JSON inválido', () => {
    const scene = loadScene({ schemaVersion: 1 })
    expect(scene.ok).toBe(false)
    if (scene.ok) return
    expect(scene.errors.length).toBeGreaterThan(0)
  })
})
