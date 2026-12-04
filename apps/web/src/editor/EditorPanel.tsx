import type { EntityId, Scenario } from '@zgt/shared-types'
import { formationLines, type Line } from '@zgt/player-ai'
import { Fragment, useId, useMemo } from 'react'
import { KITS, playerAppearance } from '../players/appearance.ts'
import { describeError, errorsAt } from './describeError.ts'
import { NumberField } from './NumberField.tsx'
import {
  addKeyframe,
  addPass,
  moveBall,
  movePlayerStart,
  removeKeyframe,
  removePass,
  setBallOwner,
  setController,
  setKeyframe,
  setPass,
} from './operations.ts'

export type Edit = (update: (s: Scenario) => Scenario) => void

interface Props {
  scenario: Scenario
  errors: readonly string[]
  selected: EntityId | null
  onSelect: (id: EntityId) => void
  edit: Edit
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onDone: () => void
}

const POINT = '__point__'

const LINE_TEXT: Record<Line, string> = {
  goalkeeper: 'portería',
  defender: 'defensa',
  midfielder: 'medio',
  forward: 'delantera',
}

/** Panel lateral del modo edición: jugadores, ruta del seleccionado, balón y pases. */
export function EditorPanel({ scenario, errors, selected, onSelect, edit, canUndo, canRedo, onUndo, onRedo, onDone }: Props) {
  const summaryId = useId()
  const index = scenario.players.findIndex((p) => p.id === selected)
  const player = index >= 0 ? scenario.players[index]! : null
  const valid = errors.length === 0
  const at = (...paths: string[]) => errorsAt(errors, ...paths)
  const lines = useMemo(() => formationLines(scenario.players), [scenario.players])

  return (
    <aside className="editor" aria-label="Editor de escenario">
      <header className="editor__header">
        <h2>Editar escenario</h2>
        <div className="editor__history" role="group" aria-label="Historial">
          <button type="button" onClick={onUndo} disabled={!canUndo} title="Deshacer (⌘/Ctrl+Z)">
            Deshacer
          </button>
          <button type="button" onClick={onRedo} disabled={!canRedo} title="Rehacer (⇧⌘/Ctrl+Shift+Z)">
            Rehacer
          </button>
        </div>
      </header>
      <p className="editor__hint">
        Arrastra jugadores, balón y puntos de ruta sobre el campo, o escribe los valores. X recorre el largo (el local ataca hacia +X); Z, el ancho.
      </p>

      <div id={summaryId} className={`editor__status${valid ? '' : ' editor__status--error'}`} role="status">
        {valid ? (
          'Escenario válido'
        ) : (
          <>
            <strong>
              {errors.length === 1
                ? 'Hay 1 problema que impide reproducir o exportar:'
                : `Hay ${errors.length} problemas que impiden reproducir o exportar:`}
            </strong>
            <ul>
              {errors.map((e) => (
                <li key={e}>{describeError(e, scenario)}</li>
              ))}
            </ul>
          </>
        )}
      </div>

      <section aria-labelledby="ed-players">
        <h3 id="ed-players">Jugadores</h3>
        <div className="player-picker" role="group" aria-label="Elegir jugador">
          {scenario.players.map((p) => {
            const a = playerAppearance(p)
            return (
              <button
                key={p.id}
                type="button"
                className={`chip chip--${a.badge}`}
                style={{ ['--kit' as string]: a.badgeColor, ['--kit-text' as string]: a.numberColor }}
                aria-pressed={p.id === selected}
                aria-label={a.label}
                onClick={() => onSelect(p.id)}
              >
                <span className="chip__badge" aria-hidden="true">
                  <span>{p.number}</span>
                </span>
              </button>
            )
          })}
        </div>

        {player ? (
          <div className="player-detail">
            <h4>{playerAppearance(player).label}</h4>
            <div className="field">
              <label htmlFor="ed-controller">Lo mueve</label>
              <select
                id="ed-controller"
                value={player.controller ?? 'script'}
                onChange={(e) => edit((s) => setController(s, player.id, e.target.value === 'agent' ? 'agent' : 'script'))}
                aria-describedby="ed-controller-hint"
              >
                <option value="script">Su guion (ruta)</option>
                <option value="agent">La IA</option>
              </select>
              <p id="ed-controller-hint" className="field__hint">
                {player.controller === 'agent'
                  ? `Decide solo: percibe la jugada, elige qué hacer y se mueve. No tiene ruta. Línea: ${LINE_TEXT[lines.get(player.id) ?? 'midfielder']} (según su posición inicial, que es su puesto en la formación).`
                  : 'Sigue la ruta de abajo y los pases programados.'}
              </p>
            </div>
            <fieldset>
              <legend>Posición inicial</legend>
              <div className="field-row">
                <NumberField
                  label="X"
                  unit="m"
                  value={player.position.x}
                  errors={at(`players[${index}].position`)}
                  onCommit={(x) => edit((s) => movePlayerStart(s, player.id, x, player.position.z))}
                />
                <NumberField
                  label="Z"
                  unit="m"
                  value={player.position.z}
                  onCommit={(z) => edit((s) => movePlayerStart(s, player.id, player.position.x, z))}
                />
              </div>
            </fieldset>

            {player.controller === 'agent' ? null : (
            <fieldset>
              <legend>Ruta</legend>
              {player.path?.length ? (
                <table className="rows">
                  <thead>
                    <tr>
                      <th scope="col">Punto</th>
                      <th scope="col">Tiempo (s)</th>
                      <th scope="col">X (m)</th>
                      <th scope="col">Z (m)</th>
                      <th scope="col">
                        <span className="visually-hidden">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {player.path.map((k, i) => {
                      const base = `players[${index}].path[${i}]`
                      const rowErrors = at(base)
                      const rowErrorId = rowErrors.length ? `${summaryId}-path-${i}` : undefined
                      return (
                        <Fragment key={i}>
                        <tr className={rowErrors.length ? 'row--invalid' : undefined}>
                          <th scope="row">{i + 1}</th>
                          <td>
                            <NumberField hideLabel groupErrorId={rowErrorId} label={`Tiempo del punto ${i + 1}`} value={k.time} errors={at(`${base}.time`)} onCommit={(time) => edit((s) => setKeyframe(s, player.id, i, { time }))} />
                          </td>
                          <td>
                            <NumberField hideLabel groupErrorId={rowErrorId} label={`X del punto ${i + 1}`} value={k.x} onCommit={(x) => edit((s) => setKeyframe(s, player.id, i, { x }))} />
                          </td>
                          <td>
                            <NumberField hideLabel groupErrorId={rowErrorId} label={`Z del punto ${i + 1}`} value={k.z} onCommit={(z) => edit((s) => setKeyframe(s, player.id, i, { z }))} />
                          </td>
                          <td>
                            <button type="button" className="icon-button" aria-label={`Quitar punto ${i + 1}`} onClick={() => edit((s) => removeKeyframe(s, player.id, i))}>
                              ×
                            </button>
                          </td>
                        </tr>
                        {rowErrors.length ? (
                          <tr>
                            <td id={rowErrorId} className="row-error" colSpan={5}>
                              {rowErrors.map((e) => e.slice(e.indexOf(': ') + 2)).join(' · ')}
                            </td>
                          </tr>
                        ) : null}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="empty">Sin ruta: se queda en su posición inicial.</p>
              )}
              <button type="button" onClick={() => edit((s) => addKeyframe(s, player.id))}>
                Añadir punto
              </button>
            </fieldset>
            )}
          </div>
        ) : (
          <p className="empty">Elige un jugador para editar su posición y su ruta.</p>
        )}
      </section>

      <section aria-labelledby="ed-ball">
        <h3 id="ed-ball">Balón</h3>
        <div className="field">
          <label htmlFor="ed-ball-owner">Lo tiene</label>
          <select
            id="ed-ball-owner"
            value={scenario.ball.owner ?? ''}
            onChange={(e) => edit((s) => setBallOwner(s, e.target.value || null))}
          >
            <option value="">Nadie (suelto)</option>
            {scenario.players.map((p) => (
              <option key={p.id} value={p.id}>
                {playerAppearance(p).label}
              </option>
            ))}
          </select>
        </div>
        <div className="field-row">
          <NumberField label="X" unit="m" value={scenario.ball.position.x} errors={at('ball.position')} onCommit={(x) => edit((s) => moveBall(s, x, s.ball.position.z))} />
          <NumberField label="Z" unit="m" value={scenario.ball.position.z} onCommit={(z) => edit((s) => moveBall(s, s.ball.position.x, z))} />
        </div>
      </section>

      <section aria-labelledby="ed-passes">
        <h3 id="ed-passes">Pases y tiros</h3>
        {scenario.passes?.length ? (
          <ol className="passes">
            {scenario.passes.map((p, i) => {
              const base = `passes[${i}]`
              const destination = p.to ?? POINT
              return (
                <li key={i} className={at(base).length ? 'row--invalid' : undefined}>
                  <div className="pass__head">
                    <span>Pase {i + 1}</span>
                    <button type="button" className="icon-button" aria-label={`Quitar pase ${i + 1}`} onClick={() => edit((s) => removePass(s, i))}>
                      ×
                    </button>
                  </div>
                  <div className="field-row">
                    <NumberField label="Tiempo" unit="s" value={p.time} errors={at(`${base}.time`)} onCommit={(time) => edit((s) => setPass(s, i, { time }))} />
                    <NumberField label="Velocidad" unit="m/s" step={1} value={p.speed} errors={at(`${base}.speed`)} onCommit={(speed) => edit((s) => setPass(s, i, { speed }))} />
                  </div>
                  <div className="field">
                    <label htmlFor={`ed-pass-${i}-to`}>Hacia</label>
                    <select
                      id={`ed-pass-${i}-to`}
                      value={destination}
                      onChange={(e) => {
                        const v = e.target.value
                        edit((s) => setPass(s, i, { destination: v === POINT ? { target: { x: s.pitch.length / 2 + 1, z: 0 } } : { to: v } }))
                      }}
                    >
                      {(['home', 'away'] as const).map((team) => (
                        <optgroup key={team} label={KITS[team].label}>
                          {scenario.players
                            .filter((q) => q.team === team)
                            .map((q) => (
                              <option key={q.id} value={q.id}>
                                {playerAppearance(q).label}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                      <option value={POINT}>Un punto (tiro o pase al espacio)</option>
                    </select>
                  </div>
                  {p.target ? (
                    <div className="field-row">
                      <NumberField label="X destino" unit="m" value={p.target.x} errors={at(`${base}.target`)} onCommit={(x) => edit((s) => setPass(s, i, { destination: { target: { x, z: p.target!.z } } }))} />
                      <NumberField label="Z destino" unit="m" value={p.target.z} onCommit={(z) => edit((s) => setPass(s, i, { destination: { target: { x: p.target!.x, z } } }))} />
                    </div>
                  ) : null}
                  {at(base).length ? (
                    <p className="row-error" role="note">
                      {at(base).map((e) => e.slice(e.indexOf(': ') + 2)).join(' · ')}
                    </p>
                  ) : null}
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="empty">Sin pases: el balón solo se mueve si lo conduce alguien.</p>
        )}
        <button type="button" onClick={() => edit(addPass)}>
          Añadir pase
        </button>
      </section>

      <footer className="editor__footer">
        <button type="button" className="primary" onClick={onDone} disabled={!valid} aria-describedby={valid ? undefined : summaryId}>
          Probar jugada
        </button>
      </footer>
    </aside>
  )
}
