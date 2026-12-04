import type { EntityId, Scenario } from '@zgt/shared-types'
import { validateScenario } from '@zgt/simulation-core'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ChangeEvent } from 'react'
import type { Layers } from './analytics/AnalyticsOverlays.tsx'
import { AnalyticsPanel } from './analytics/AnalyticsPanel.tsx'
import { EditorPanel } from './editor/EditorPanel.tsx'
import { downloadScenario, readScenarioFile, scenarioFileName } from './editor/files.ts'
import { createHistory, historyReducer, type History, type HistoryAction } from './editor/history.ts'
import { loadScene, loadTestScene, SCENES, simulate } from './loadScenario.ts'
import type { CameraPreset } from './pitch/camera.ts'
import { PlaybackControls } from './playback/PlaybackControls.tsx'
import { PlaybackStore } from './playback/store.ts'
import { TestScene, type Mode } from './TestScene.tsx'

// La escena de prueba es estática: se valida una sola vez al cargar el módulo.
const scene = loadTestScene()
const store = scene.ok ? new PlaybackStore(scene.simulation) : null

const PRESETS: { id: CameraPreset; label: string; key: string }[] = [
  { id: 'oblique', label: 'Oblicua', key: '1' },
  { id: 'top', label: 'Cenital', key: '2' },
]

/** En campos de texto y selectores todas las teclas son del campo: ahí no hay atajos. */
const isTextEntry = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.closest('input, select, textarea, [contenteditable="true"]') !== null
/** Sobre un botón, Espacio y Enter lo activan: no se usan como atajos. El resto sí. */
const isButton = (target: EventTarget | null) => target instanceof HTMLElement && target.closest('button') !== null

type Notice = { kind: 'ok'; text: string } | { kind: 'error'; title: string; errors: readonly string[] }

export function App() {
  if (!scene.ok || !store) {
    return (
      <main className="errors" role="alert">
        <h1>No se pudo cargar el escenario</h1>
        <ul>
          {(scene.ok ? [] : scene.errors).map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </main>
    )
  }
  return <Studio initial={scene.scenario} store={store} />
}

const reducer = (h: History<Scenario>, a: HistoryAction<Scenario>) => historyReducer(h, a)

function Studio({ initial, store }: { initial: Scenario; store: PlaybackStore }) {
  const [history, dispatch] = useReducer(reducer, initial, createHistory)
  const draft = history.present
  const validation = useMemo(() => validateScenario(draft), [draft])
  const errors = validation.ok ? [] : validation.errors

  const [mode, setMode] = useState<Mode>('play')
  const [picked, setPicked] = useState<EntityId | null>(initial.players[0]?.id ?? null)
  // Derivado: si el jugador elegido ya no existe (otro escenario importado), no hay selección.
  const selected = draft.players.some((p) => p.id === picked) ? picked : null
  const [notice, setNotice] = useState<Notice | null>(null)
  const [analysisOpen, setAnalysisOpen] = useState(false)
  // Las capas siguen visibles con el panel plegado: así se ve el campo entero sin la tabla.
  const [layers, setLayers] = useState<Layers>({ control: false, lanes: false })
  const [camera, setCamera] = useState<{ preset: CameraPreset; request: number }>({ preset: 'oblique', request: 0 })
  /** Escenario que tiene cargado el reproductor. */
  const loaded = useRef<Scenario>(initial)
  const fileInput = useRef<HTMLInputElement>(null)

  // Volver a elegir el mismo preset restablece la vista tras rotar o hacer zoom.
  const applyPreset = (preset: CameraPreset) => setCamera((c) => ({ preset, request: c.request + 1 }))

  const edit = useCallback((update: (s: Scenario) => Scenario, checkpoint = true) => dispatch({ type: 'apply', update, checkpoint }), [])

  const startEditing = useCallback(() => {
    store.dispatch({ type: 'reset' })
    setNotice(null)
    setMode('edit')
  }, [store])

  const finishEditing = useCallback(() => {
    if (!validation.ok) return
    if (loaded.current !== draft) {
      store.load(simulate(validation.scenario))
      loaded.current = draft
    }
    setMode('play')
  }, [draft, store, validation])

  const onImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const file = input.files?.[0]
    // Vaciar el campo permite volver a elegir el mismo archivo tras corregirlo.
    input.value = ''
    if (!file) return
    const result = await readScenarioFile(file)
    if (!result.ok) {
      setNotice({ kind: 'error', title: `No se pudo importar «${file.name}». El escenario actual no ha cambiado.`, errors: result.errors })
      return
    }
    replaceScenario(result.scenario)
    setNotice({ kind: 'ok', text: `Importado «${result.scenario.name}»` })
  }

  /** Sustituye el escenario (importado o elegido): se puede deshacer en el editor. */
  const replaceScenario = (scenario: Scenario) => {
    edit(() => scenario)
    if (mode === 'play') {
      store.load(simulate(scenario))
      loaded.current = scenario
    }
  }

  const onPickScene = (id: string) => {
    const scene = SCENES.find((s) => s.id === id)
    if (!scene) return
    const result = loadScene(scene.data)
    if (!result.ok) {
      setNotice({ kind: 'error', title: `No se pudo cargar la escena «${scene.label}».`, errors: result.errors })
      return
    }
    replaceScenario(result.scenario)
    setNotice(null)
  }

  const onExport = () => {
    if (!validation.ok) return
    downloadScenario(validation.scenario)
    setNotice({ kind: 'ok', text: `Exportado como ${scenarioFileName(validation.scenario)}` })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (isTextEntry(e.target)) return
      if (mode === 'edit' && mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
        return
      }
      if (mod || e.altKey) return
      if ((e.key === ' ' || e.key === 'Enter') && isButton(e.target)) return
      const preset = PRESETS.find((p) => p.key === e.key)
      if (preset) return applyPreset(preset.id)
      if (e.key === 'e' || e.key === 'E') return mode === 'edit' ? finishEditing() : startEditing()
      if (mode !== 'play') return
      if (e.key === ' ') {
        e.preventDefault()
        store.dispatch({ type: 'toggle' })
      } else if (e.key === 'ArrowRight') {
        store.dispatch({ type: 'step' })
      } else if (e.key === 'r' || e.key === 'R') {
        store.dispatch({ type: 'reset' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode, store, startEditing, finishEditing])

  const { pitch } = draft
  return (
    <main className={`app app--${mode}`}>
      <TestScene
        mode={mode}
        draft={draft}
        store={store}
        selected={selected}
        onSelect={setPicked}
        edit={edit}
        cameraPreset={camera.preset}
        cameraRequest={camera.request}
        layers={layers}
      />
      <header className="hud">
        <strong>Zona Gol Tactics</strong>
        <span>
          {draft.name} · {pitch.length} × {pitch.width} m
        </span>

        <div className="scene-picker">
          <label htmlFor="scene-picker">Escena</label>
          <select id="scene-picker" value={SCENES.some((s) => s.id === draft.id) ? draft.id : ''} onChange={(e) => onPickScene(e.target.value)}>
            {SCENES.some((s) => s.id === draft.id) ? null : (
              <option value="" disabled>
                {draft.name}
              </option>
            )}
            {SCENES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="view-buttons" role="group" aria-label="Modo">
          <button type="button" aria-pressed={mode === 'play'} onClick={finishEditing} disabled={mode === 'edit' && !validation.ok} title="Reproducir la jugada (E)">
            Reproducir
          </button>
          <button type="button" aria-pressed={mode === 'edit'} onClick={() => mode === 'play' && startEditing()} title="Editar posiciones, rutas y pases (E)">
            Editar
          </button>
        </div>

        <div className="view-buttons" role="group" aria-label="Vista de cámara">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" aria-pressed={camera.preset === p.id} title={`${p.label} (tecla ${p.key})`} onClick={() => applyPreset(p.id)}>
              {p.label}
            </button>
          ))}
        </div>

        {mode === 'play' ? <PlaybackControls store={store} players={store.initialSnapshot().players} /> : null}

        <div className="view-buttons" role="group" aria-label="Archivo">
          <button type="button" onClick={() => fileInput.current?.click()}>
            Importar…
          </button>
          <button type="button" onClick={onExport} disabled={!validation.ok} title={validation.ok ? 'Descargar el escenario como JSON' : 'Corrige los problemas del escenario para exportarlo'}>
            Exportar
          </button>
          <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={onImport} aria-label="Archivo de escenario" />
        </div>

        {notice?.kind === 'ok' ? (
          <p className="notice notice--ok" role="status">
            {notice.text}
          </p>
        ) : null}
        {notice?.kind === 'error' ? (
          <div className="notice notice--error" role="alert">
            <p>{notice.title}</p>
            <ul>
              {notice.errors.slice(0, 8).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            {notice.errors.length > 8 ? <p>… y {notice.errors.length - 8} más.</p> : null}
            <button type="button" onClick={() => setNotice(null)}>
              Cerrar
            </button>
          </div>
        ) : null}

        <small>{mode === 'play' ? 'Espacio: reproducir/pausar · →: paso · R: reiniciar · E: editar' : 'E: probar jugada · ⌘/Ctrl+Z: deshacer'}</small>
        <small>Arrastrar: rotar · Clic derecho: desplazar · Rueda: zoom</small>
      </header>

      {mode === 'play' ? (
        <AnalyticsPanel store={store} open={analysisOpen} onToggle={() => setAnalysisOpen((o) => !o)} layers={layers} onLayers={setLayers} />
      ) : null}

      {mode === 'edit' ? (
        <EditorPanel
          scenario={draft}
          errors={errors}
          selected={selected}
          onSelect={setPicked}
          edit={edit}
          canUndo={history.past.length > 0}
          canRedo={history.future.length > 0}
          onUndo={() => dispatch({ type: 'undo' })}
          onRedo={() => dispatch({ type: 'redo' })}
          onDone={finishEditing}
        />
      ) : null}
    </main>
  )
}
