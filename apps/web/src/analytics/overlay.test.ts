import { cellAt, controlFixture, controlGrid, lanesFixture } from '@zgt/analytics'
import { createInitialSnapshot, validateScenario } from '@zgt/simulation-core'
import { describe, expect, it } from 'vitest'
import controlJson from '../../e2e/fixtures/analytics-control.json'
import lanesJson from '../../e2e/fixtures/analytics-lanes.json'
import { CONTROL_COLORS, CONTROL_MAX_ALPHA, controlColor, controlPixels, fmtMeters, fmtPercent, LANE_STYLES } from './overlay.ts'

const grid = (() => {
  const r = validateScenario(controlFixture)
  if (!r.ok) throw new Error(r.errors.join())
  return controlGrid(createInitialSnapshot(r.scenario))
})()

/** Píxel de la textura que cae sobre un punto del campo, con la misma inversión de filas que el plano. */
function pixelAt(data: Uint8Array, x: number, z: number) {
  const { col, row } = cellAt(grid, { x, z })
  const i = ((grid.rows - 1 - row) * grid.cols + col) * 4
  return [...data.slice(i, i + 4)]
}

describe('capa de control', () => {
  it('color del equipo dominante, opacidad según la ventaja, transparente en disputa', () => {
    expect(controlColor(1)).toEqual([...CONTROL_COLORS.home, Math.round(255 * CONTROL_MAX_ALPHA)])
    expect(controlColor(0)).toEqual([...CONTROL_COLORS.away, Math.round(255 * CONTROL_MAX_ALPHA)])
    expect(controlColor(0.5)[3]).toBe(0)
    expect(controlColor(0.75)[3]).toBe(Math.round(255 * CONTROL_MAX_ALPHA * 0.5))
  })

  it('en el fixture sintético, la zona del local se pinta de su color y la del visitante del suyo', () => {
    const data = controlPixels(grid)
    expect(data).toHaveLength(grid.cols * grid.rows * 4)
    const home = pixelAt(data, -25, -15)
    const away = pixelAt(data, 25, 15)
    expect(home.slice(0, 3)).toEqual([...CONTROL_COLORS.home])
    expect(home[3]).toBeGreaterThan(130)
    expect(away.slice(0, 3)).toEqual([...CONTROL_COLORS.away])
    expect(away[3]).toBeGreaterThan(130)
  })

  it('las filas de la textura van al revés que las de la malla (el plano gira −90° en X)', () => {
    const data = controlPixels(grid)
    // Fila 0 de la textura = z más positivo = esquina del visitante (25, 15): amarillo.
    const { col } = cellAt(grid, { x: 25, z: 15 })
    const top = [...data.slice(col * 4, col * 4 + 3)]
    expect(top).toEqual([...CONTROL_COLORS.away])
  })
})

describe('estilos de las líneas de pase', () => {
  it('tres estados distinguibles sin color: continua, trazo largo, trazo corto', () => {
    expect(LANE_STYLES.open.dashed).toBe(false)
    expect(LANE_STYLES.risky.dashed && LANE_STYLES.blocked.dashed).toBe(true)
    expect(LANE_STYLES.risky.dashSize).toBeGreaterThan(LANE_STYLES.blocked.dashSize * 2)
    expect(new Set(Object.values(LANE_STYLES).map((s) => s.label)).size).toBe(3)
  })

  it('formatos del panel', () => {
    expect(fmtMeters(null)).toBe('—')
    expect(fmtMeters(12.345)).toBe('12,3 m')
    expect(fmtPercent(0.504)).toBe('50 %')
  })
})

describe('fixtures sintéticos para E2E', () => {
  it('los JSON coinciden con los fixtures de @zgt/analytics', () => {
    expect(controlJson).toEqual(JSON.parse(JSON.stringify(controlFixture)))
    expect(lanesJson).toEqual(JSON.parse(JSON.stringify(lanesFixture)))
  })
})
