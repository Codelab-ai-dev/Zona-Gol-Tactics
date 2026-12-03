import { describe, expect, it } from 'vitest'
import { DEFAULT_PITCH, pitchErrors } from './pitch.ts'
import { testScenario } from './fixtures.ts'
import { validateScenario } from './validation.ts'

describe('pitch', () => {
  it('por defecto mide 105 x 68 m', () => {
    expect(DEFAULT_PITCH).toEqual({ length: 105, width: 68 })
    expect(pitchErrors(DEFAULT_PITCH)).toEqual([])
  })

  it('acepta los extremos del rango IFAB', () => {
    expect(pitchErrors({ length: 90, width: 45 })).toEqual([])
    expect(pitchErrors({ length: 120, width: 90 })).toEqual([])
  })

  it.each([
    [{ length: 89.9, width: 68 }, 'pitch.length'],
    [{ length: 121, width: 68 }, 'pitch.length'],
    [{ length: 105, width: 44 }, 'pitch.width'],
    [{ length: 105, width: 91 }, 'pitch.width'],
    [{ length: Number.NaN, width: 68 }, 'pitch.length'],
    [{ length: '105', width: 68 }, 'pitch.length'],
    [{ length: 90, width: 90 }, 'largo debe ser mayor'],
  ])('rechaza %o', (pitch, message) => {
    expect(pitchErrors(pitch).join()).toContain(message)
  })

  it('validateScenario aplica los límites de cancha', () => {
    const result = validateScenario({ ...testScenario, pitch: { length: 50, width: 30 } })
    expect(result.ok).toBe(false)
  })
})
