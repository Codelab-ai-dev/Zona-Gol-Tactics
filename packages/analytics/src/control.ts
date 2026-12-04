import type { PlayerState, WorldSnapshot } from '@zgt/shared-types'
import { timeToReach, type P } from './reach.ts'

/** Tamaño de celda deseado de la malla de control, m. Se ajusta para que las celdas cubran el campo exacto. */
export const CONTROL_CELL = 2.5
/**
 * Escala de la logística del control, s: con esta ventaja de llegada, un equipo controla la
 * celda con probabilidad 1/(1+e⁻¹) ≈ 0,73.
 */
export const CONTROL_SCALE = 0.3

/**
 * Control del espacio: para cada celda del campo, probabilidad de que el equipo local llegue
 * antes que el visitante. Filas a lo ancho (Z, de −ancho/2 a +ancho/2), columnas a lo largo
 * (X, de −largo/2 a +largo/2); índice = fila · columnas + columna.
 */
export interface ControlGrid {
  readonly cols: number
  readonly rows: number
  /** Tamaño real de la celda en X y en Z, m. */
  readonly cellX: number
  readonly cellZ: number
  readonly length: number
  readonly width: number
  /** Probabilidad de control local por celda (la visitante es 1 − p). */
  readonly home: readonly number[]
}

export function cellCenter(grid: ControlGrid, col: number, row: number): P {
  return { x: -grid.length / 2 + (col + 0.5) * grid.cellX, z: -grid.width / 2 + (row + 0.5) * grid.cellZ }
}

/** Celda que contiene un punto del campo (los puntos fuera se llevan a la celda del borde). */
export function cellAt(grid: ControlGrid, point: P): { col: number; row: number } {
  const col = Math.min(grid.cols - 1, Math.max(0, Math.floor((point.x + grid.length / 2) / grid.cellX)))
  const row = Math.min(grid.rows - 1, Math.max(0, Math.floor((point.z + grid.width / 2) / grid.cellZ)))
  return { col, row }
}

export const controlAt = (grid: ControlGrid, point: P) => {
  const { col, row } = cellAt(grid, point)
  return grid.home[row * grid.cols + col]!
}

/** Probabilidad local a partir de los mejores tiempos de llegada de cada equipo. */
export function controlProbability(home: number, away: number): number {
  if (home === Infinity && away === Infinity) return 0.5
  if (away === Infinity) return 1
  if (home === Infinity) return 0
  return 1 / (1 + Math.exp(-(away - home) / CONTROL_SCALE))
}

const best = (players: readonly PlayerState[], point: P) => players.reduce((t, p) => Math.min(t, timeToReach(p, point)), Infinity)

const cache = new WeakMap<WorldSnapshot, Map<number, ControlGrid>>()

/** Malla de control de un snapshot. Se guarda por snapshot (la caché no cambia nada). */
export function controlGrid(snapshot: WorldSnapshot, cellSize = CONTROL_CELL): ControlGrid {
  let bySize = cache.get(snapshot)
  if (!bySize) {
    bySize = new Map()
    cache.set(snapshot, bySize)
  }
  const cached = bySize.get(cellSize)
  if (cached) return cached
  const { length, width } = snapshot.pitch
  const cols = Math.max(1, Math.round(length / cellSize))
  const rows = Math.max(1, Math.round(width / cellSize))
  const home = snapshot.players.filter((p) => p.team === 'home')
  const away = snapshot.players.filter((p) => p.team === 'away')
  const values: number[] = []
  const shape = { cols, rows, cellX: length / cols, cellZ: width / rows, length, width }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const c = cellCenter({ ...shape, home: [] }, col, row)
      values.push(controlProbability(best(home, c), best(away, c)))
    }
  }
  const grid: ControlGrid = Object.freeze({ ...shape, home: Object.freeze(values) })
  bySize.set(cellSize, grid)
  return grid
}

/** Fracción del campo que controla cada equipo (media de la malla; las celdas son iguales). */
export function controlShare(grid: ControlGrid): { home: number; away: number } {
  const home = grid.home.reduce((s, v) => s + v, 0) / grid.home.length
  return { home, away: 1 - home }
}
