import { useSyncExternalStore } from 'react'
import type { PlaybackStore } from './store.ts'

export const SPEEDS = [0.25, 0.5, 1, 2, 4] as const

const fmt = (seconds: number) => seconds.toFixed(2).replace('.', ',')

/** Controles de reproducción. Las órdenes van a la cola del store; el núcleo las aplica entre ticks. */
export function PlaybackControls({ store }: { store: PlaybackStore }) {
  const view = useSyncExternalStore(store.subscribe, store.getView)
  const playing = view.status === 'playing'
  return (
    <div className="playback">
      <div className="view-buttons" role="group" aria-label="Reproducción">
        <button type="button" className="toggle" onClick={() => store.dispatch({ type: 'toggle' })} title="Reproducir o pausar (Espacio)">
          {playing ? 'Pausar' : view.finished ? 'Repetir' : 'Reproducir'}
        </button>
        <button type="button" onClick={() => store.dispatch({ type: 'step' })} title="Avanzar un tick (→)">
          Paso
        </button>
        <button type="button" onClick={() => store.dispatch({ type: 'reset' })} title="Volver al inicio (R)">
          Reiniciar
        </button>
        <label className="speed">
          <span>Velocidad</span>
          <select value={view.speed} onChange={(e) => store.dispatch({ type: 'setSpeed', speed: Number(e.target.value) })}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {String(s).replace('.', ',')}×
              </option>
            ))}
          </select>
        </label>
      </div>
      <span className="clock" aria-live="off">
        {fmt(view.seconds)} / {fmt(view.endSeconds)} s · tick {view.tick}
      </span>
    </div>
  )
}
