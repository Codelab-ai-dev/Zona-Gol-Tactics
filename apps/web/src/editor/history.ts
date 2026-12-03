/** Historial de ediciones con deshacer/rehacer. Inmutable: cada acción devuelve uno nuevo. */
export interface History<T> {
  readonly past: readonly T[]
  readonly present: T
  readonly future: readonly T[]
}

export const MAX_HISTORY = 100

export type HistoryAction<T> =
  /** `checkpoint: false` sustituye el estado actual sin crear un paso (arrastres en curso). */
  | { type: 'apply'; update: (present: T) => T; checkpoint: boolean }
  | { type: 'undo' }
  | { type: 'redo' }

export const createHistory = <T>(present: T): History<T> => ({ past: [], present, future: [] })

export function historyReducer<T>(h: History<T>, action: HistoryAction<T>): History<T> {
  switch (action.type) {
    case 'apply': {
      const next = action.update(h.present)
      if (next === h.present) return h
      if (!action.checkpoint) return { ...h, present: next, future: [] }
      return { past: [...h.past, h.present].slice(-MAX_HISTORY), present: next, future: [] }
    }
    case 'undo': {
      const previous = h.past[h.past.length - 1]
      if (previous === undefined) return h
      return { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future] }
    }
    case 'redo': {
      const [next, ...rest] = h.future
      if (next === undefined) return h
      return { past: [...h.past, h.present], present: next, future: rest }
    }
  }
}
