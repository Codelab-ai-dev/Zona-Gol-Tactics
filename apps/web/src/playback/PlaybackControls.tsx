import type { PlayerBase } from '@zgt/shared-types'
import { useId, useState, useSyncExternalStore } from 'react'
import { KITS, playerAppearance } from '../players/appearance.ts'
import { agentText } from './agentText.ts'
import { PHASE_TEXT } from './phaseText.ts'
import { eventText } from './eventText.ts'
import type { PlaybackStore } from './store.ts'

export const SPEEDS = [0.25, 0.5, 1, 2, 4] as const
/** Con más agentes que esto, la lista de acciones empieza plegada. */
const COLLAPSE_AGENTS_ABOVE = 6

const fmt = (seconds: number) => seconds.toFixed(2).replace('.', ',')

/** Controles de reproducción. Las órdenes van a la cola del store; el núcleo las aplica entre ticks. */
export function PlaybackControls({ store, players }: { store: PlaybackStore; players: readonly PlayerBase[] }) {
  const view = useSyncExternalStore(store.subscribe, store.getView)
  const playing = view.status === 'playing'
  const listId = useId()
  // Con muchos agentes la lista taparía el campo: empieza plegada (null = según el tamaño).
  const [showAgents, setShowAgents] = useState<boolean | null>(null)
  const agentsOpen = showAgents ?? view.agents.length <= COLLAPSE_AGENTS_ABOVE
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
        {fmt(view.seconds)} s · tick {view.tick}
      </span>
      <span className="scoreline">
        <span>
          {KITS.home.label} {view.score.home} – {view.score.away} {KITS.away.label}
        </span>
        {/* Se anuncia a lectores de pantalla: es el único cambio discreto de la escena. */}
        <span className="event" aria-live="polite">
          {eventText(view.lastEvent, players)}
        </span>
      </span>
      {view.phases ? (
        <p className="phases">
          {KITS.home.label}: <strong>{PHASE_TEXT[view.phases.home]}</strong> · {KITS.away.label}: <strong>{PHASE_TEXT[view.phases.away]}</strong>
        </p>
      ) : null}
      {view.agents.length > COLLAPSE_AGENTS_ABOVE ? (
        <button type="button" className="agents-toggle" aria-expanded={agentsOpen} aria-controls={listId} onClick={() => setShowAgents(!agentsOpen)}>
          {agentsOpen ? 'Ocultar' : 'Ver'} qué hace cada jugador ({view.agents.length})
        </button>
      ) : null}
      {view.agents.length && agentsOpen ? (
        <ul id={listId} className="agents" aria-label="Qué hace cada jugador con IA">
          {view.agents.map((a) => {
            const player = players.find((p) => p.id === a.id)
            if (!player) return null
            const look = playerAppearance(player)
            return (
              <li key={a.id} className={`chip--${look.badge}`} style={{ ['--kit' as string]: look.badgeColor, ['--kit-text' as string]: look.numberColor }}>
                <span className="chip__badge" role="img" aria-label={look.label}>
                  <span aria-hidden="true">{player.number}</span>
                </span>
                <span>{agentText(a, players)}</span>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
