import { DEFAULT_PITCH } from '@zgt/simulation-core'
import { describe, expect, it } from 'vitest'
import { cameraPose, fitDistance, framingPoints, maxNdc, type CameraPreset } from './camera.ts'

const ASPECTS = [16 / 9, 4 / 3, 1, 3 / 4]
const PRESETS: CameraPreset[] = ['oblique', 'top']

describe('fitDistance', () => {
  it('con FOV de 90° y aspecto 1 la distancia es medio lado', () => {
    expect(fitDistance(10, 10, 90, 1)).toBeCloseTo(5, 10)
  })

  it('una pantalla estrecha obliga a alejarse más', () => {
    expect(fitDistance(105, 68, 45, 0.5)).toBeGreaterThan(fitDistance(105, 68, 45, 2))
  })
})

describe('cameraPose', () => {
  it.each(PRESETS.flatMap((p) => ASPECTS.map((a) => [p, a] as const)))(
    '%s con aspecto %d encuadra la cancha completa y las porterías',
    (preset, aspect) => {
      const pose = cameraPose(preset, DEFAULT_PITCH, 45, aspect)
      const fill = maxNdc(pose, framingPoints(DEFAULT_PITCH), 45, aspect)
      expect(fill).toBeLessThanOrEqual(0.92)
      // Y sin alejarse de más: la cancha ocupa buena parte de la pantalla.
      expect(fill).toBeGreaterThan(0.85)
    },
  )

  it('cenital: mira hacia abajo desde encima del centro', () => {
    const { position, target } = cameraPose('top', DEFAULT_PITCH, 45, 16 / 9)
    expect(target).toEqual([0, 0, 0])
    expect(position[0]).toBe(0)
    expect(position[1]).toBeGreaterThan(50)
    expect(Math.abs(position[2])).toBeLessThan(0.01)
  })

  it('oblicua: está elevada 40° sobre la banda', () => {
    const { position } = cameraPose('oblique', DEFAULT_PITCH, 45, 16 / 9)
    expect(Math.atan2(position[1], position[2])).toBeCloseTo((40 * Math.PI) / 180, 6)
    expect(position[2]).toBeGreaterThan(0)
  })

  it('una cancha más grande aleja la cámara', () => {
    const small = cameraPose('top', { length: 90, width: 45 }, 45, 1.5).position[1]
    const big = cameraPose('top', { length: 120, width: 90 }, 45, 1.5).position[1]
    expect(big).toBeGreaterThan(small)
  })
})
