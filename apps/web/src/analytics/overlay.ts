import type { ControlGrid, LaneStatus } from '@zgt/analytics'
import { KITS } from '../players/appearance.ts'

/** Opacidad máxima de la capa de control (celda dominada al 100 %). */
export const CONTROL_MAX_ALPHA = 0.55

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]

/** Colores de la capa de control: los de las camisetas, ya validados para daltonismo. */
export const CONTROL_COLORS = { home: rgb(KITS.home.shirt), away: rgb(KITS.away.shirt) } as const

/**
 * Color RGBA (0–255) de una celda con probabilidad local `p`: del color del equipo que la
 * domina, más opaco cuanto más clara es la ventaja; transparente si está en disputa (50 %).
 */
export function controlColor(p: number): [number, number, number, number] {
  const [r, g, b] = p >= 0.5 ? CONTROL_COLORS.home : CONTROL_COLORS.away
  return [r, g, b, Math.round(255 * CONTROL_MAX_ALPHA * Math.min(1, Math.abs(p - 0.5) * 2))]
}

/**
 * Píxeles RGBA de la textura de control, un píxel por celda. La textura se dibuja sobre un
 * plano girado −90° en X, donde la fila 0 de la textura queda en z = +ancho/2: por eso las
 * filas van al revés que en la malla (cuya fila 0 está en z = −ancho/2).
 */
export function controlPixels(grid: ControlGrid): Uint8Array {
  const data = new Uint8Array(grid.cols * grid.rows * 4)
  for (let row = 0; row < grid.rows; row++) {
    const texRow = grid.rows - 1 - row
    for (let col = 0; col < grid.cols; col++) {
      const [r, g, b, a] = controlColor(grid.home[row * grid.cols + col]!)
      const i = (texRow * grid.cols + col) * 4
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = a
    }
  }
  return data
}

export interface LaneStyle {
  readonly label: string
  readonly color: string
  readonly dashed: boolean
  readonly dashSize: number
  readonly gapSize: number
  readonly width: number
}

/**
 * Aspecto de cada estado de línea. Acromático para no confundirse con las camisetas ni con
 * el césped, y distinguible sin color: continua, a trazos largos o a trazos cortos.
 */
export const LANE_STYLES: Readonly<Record<LaneStatus, LaneStyle>> = {
  open: { label: 'Abierta', color: '#f8fafc', dashed: false, dashSize: 0, gapSize: 0, width: 4 },
  risky: { label: 'Arriesgada', color: '#cbd5e1', dashed: true, dashSize: 1.6, gapSize: 0.9, width: 3 },
  blocked: { label: 'Cortada', color: '#0f172a', dashed: true, dashSize: 0.5, gapSize: 0.5, width: 3 },
}

/** Formato de las métricas del panel: "—" si no aplica. */
export const fmtMeters = (v: number | null) => (v === null ? '—' : `${v.toFixed(1).replace('.', ',')} m`)
export const fmtPercent = (v: number) => `${Math.round(v * 100)} %`
