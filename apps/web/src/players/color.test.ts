import { describe, expect, it } from 'vitest'
import { contrastRatio, deltaE, hexToRgb, INK, readableTextColor, simulateColorVision, WHITE } from './color.ts'

describe('color', () => {
  it('contraste WCAG: blanco sobre negro es 21 y un color consigo mismo es 1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21)
    expect(contrastRatio('#1d4ed8', '#1d4ed8')).toBeCloseTo(1)
  })

  it('elige texto blanco sobre fondos oscuros y oscuro sobre fondos claros', () => {
    expect(readableTextColor('#111827')).toBe(WHITE)
    expect(readableTextColor('#fbbf24')).toBe(INK)
  })

  it('ΔE es 0 para el mismo color y grande entre blanco y negro', () => {
    expect(deltaE('#336699', '#336699')).toBe(0)
    expect(deltaE('#000000', '#ffffff')).toBeCloseTo(100, 0)
  })

  it('la simulación de daltonismo deja grises intactos y confunde rojo y verde', () => {
    expect(simulateColorVision('#808080', 'deuteranopia')).toBe('#808080')
    expect(simulateColorVision('#ABCDEF', 'normal')).toBe('#abcdef')
    const normal = deltaE('#dc2626', '#2e8b3e')
    expect(deltaE(simulateColorVision('#dc2626', 'protanopia'), simulateColorVision('#2e8b3e', 'protanopia'))).toBeLessThan(normal / 4)
  })

  it('rechaza colores que no son #rrggbb', () => {
    expect(() => hexToRgb('red')).toThrow()
    expect(() => hexToRgb('#fff')).toThrow()
  })
})
