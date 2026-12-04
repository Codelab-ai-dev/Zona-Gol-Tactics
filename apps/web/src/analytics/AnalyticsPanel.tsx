import { matchMetrics, type TeamMetrics } from '@zgt/analytics'
import { useId, useSyncExternalStore } from 'react'
import { KITS } from '../players/appearance.ts'
import type { PlaybackStore } from '../playback/store.ts'
import type { Layers } from './AnalyticsOverlays.tsx'
import { CONTROL_COLORS, fmtMeters, fmtPercent, LANE_STYLES } from './overlay.ts'

interface Props {
  store: PlaybackStore
  open: boolean
  onToggle: () => void
  layers: Layers
  onLayers: (layers: Layers) => void
}

const css = ([r, g, b]: readonly number[]) => `rgb(${r} ${g} ${b})`

/** Filas de la tabla: etiqueta, definición breve (ver docs/metrics.md) y valor. */
const ROWS: { label: string; hint: string; value: (m: TeamMetrics) => string }[] = [
  { label: 'Control del espacio', hint: 'Parte del campo a la que llega antes que el rival', value: (m) => fmtPercent(m.control) },
  { label: 'Pases completados', hint: 'Pases a un compañero que acaba controlando su equipo / intentados', value: (m) => `${m.passes.completed} / ${m.passes.attempted}` },
  { label: 'Recuperaciones', hint: 'Robos e interceptaciones de pases rivales', value: (m) => String(m.recoveries) },
  { label: 'Anchura', hint: 'Separación lateral entre sus jugadores de campo más alejados', value: (m) => fmtMeters(m.width) },
  { label: 'Profundidad', hint: 'Separación a lo largo entre sus jugadores de campo más alejados', value: (m) => fmtMeters(m.depth) },
  { label: 'Altura de la línea', hint: 'Distancia de su línea de fondo al jugador de campo más retrasado', value: (m) => fmtMeters(m.lineHeight) },
  { label: 'Presión sobre el balón', hint: 'Sin balón: distancia de su jugador más cercano al poseedor rival', value: (m) => fmtMeters(m.pressure) },
  {
    label: 'Líneas de pase',
    hint: 'Con balón: líneas del poseedor abiertas / arriesgadas / cortadas',
    value: (m) => (m.lanes ? `${m.lanes.open} / ${m.lanes.risky} / ${m.lanes.blocked}` : '—'),
  },
]

/** Panel de análisis táctico: capas sobre el campo y métricas del tick actual. */
export function AnalyticsPanel({ store, open, onToggle, layers, onLayers }: Props) {
  const view = useSyncExternalStore(store.subscribe, store.getView)
  const bodyId = useId()
  const metrics = open ? matchMetrics(store.currentSnapshot(), store.timestep()) : null
  const active = Number(layers.control) + Number(layers.lanes)
  return (
    <aside className="analysis" aria-label="Análisis táctico">
      <button type="button" className="analysis__toggle" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        Análisis
        {active ? <span className="analysis__count"> · {active === 1 ? '1 capa activa' : `${active} capas activas`}</span> : null}
      </button>
      {open && metrics ? (
        <div id={bodyId} className="analysis__body">
          <fieldset className="analysis__layers">
            <legend>Capas sobre el campo</legend>
            <label>
              <input type="checkbox" checked={layers.control} onChange={(e) => onLayers({ ...layers, control: e.target.checked })} />
              Control del espacio
            </label>
            {layers.control ? (
              <ul className="legend" aria-label="Leyenda del control del espacio">
                <li>
                  <span className="swatch" style={{ background: css(CONTROL_COLORS.home) }} aria-hidden="true" /> {KITS.home.label} llega antes
                </li>
                <li>
                  <span className="swatch" style={{ background: css(CONTROL_COLORS.away) }} aria-hidden="true" /> {KITS.away.label} llega antes
                </li>
                <li>Sin color: en disputa</li>
              </ul>
            ) : null}
            <label>
              <input type="checkbox" checked={layers.lanes} onChange={(e) => onLayers({ ...layers, lanes: e.target.checked })} />
              Líneas de pase del poseedor
            </label>
            {layers.lanes ? (
              <ul className="legend" aria-label="Leyenda de las líneas de pase">
                {(['open', 'risky', 'blocked'] as const).map((s) => {
                  const style = LANE_STYLES[s]
                  return (
                    <li key={s}>
                      <span className={`lane-swatch lane-swatch--${s}`} style={{ ['--lane' as string]: style.color }} aria-hidden="true" /> {style.label}
                    </li>
                  )
                })}
              </ul>
            ) : null}
          </fieldset>
          <table className="metrics">
            <caption>
              Métricas · tick {view.tick}
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="visually-hidden">Métrica</span>
                </th>
                <th scope="col">{KITS.home.label}</th>
                <th scope="col">{KITS.away.label}</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.label}>
                  <th scope="row" title={row.hint}>
                    {row.label}
                  </th>
                  <td>{row.value(metrics.home)}</td>
                  <td>{row.value(metrics.away)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </aside>
  )
}
