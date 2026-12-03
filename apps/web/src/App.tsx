import { useEffect, useState } from 'react'
import { loadTestScene } from './loadScenario.ts'
import type { CameraPreset } from './pitch/camera.ts'
import { PlaybackControls } from './playback/PlaybackControls.tsx'
import { PlaybackStore } from './playback/store.ts'
import { TestScene } from './TestScene.tsx'

// La escena de prueba es estática: se valida una sola vez al cargar el módulo.
const scene = loadTestScene()
const store = scene.ok ? new PlaybackStore(scene.simulation) : null

const PRESETS: { id: CameraPreset; label: string; key: string }[] = [
  { id: 'oblique', label: 'Oblicua', key: '1' },
  { id: 'top', label: 'Cenital', key: '2' },
]

/** Los atajos no deben robar teclas a un control enfocado (Espacio activa botones, etc.). */
const isInteractive = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.closest('button, input, select, textarea, [contenteditable="true"]') !== null

export function App() {
  const [camera, setCamera] = useState<{ preset: CameraPreset; request: number }>({ preset: 'oblique', request: 0 })
  // Volver a elegir el mismo preset restablece la vista tras rotar o hacer zoom.
  const applyPreset = (preset: CameraPreset) => setCamera((c) => ({ preset, request: c.request + 1 }))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isInteractive(e.target)) return
      const preset = PRESETS.find((p) => p.key === e.key)
      if (preset) return applyPreset(preset.id)
      if (!store) return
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
  }, [])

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

  const { pitch } = scene.simulation.initial
  return (
    <main className="app">
      <TestScene simulation={scene.simulation} store={store} cameraPreset={camera.preset} cameraRequest={camera.request} />
      <header className="hud">
        <strong>Zona Gol Tactics</strong>
        <span>
          {scene.name} · {pitch.length} × {pitch.width} m
        </span>
        <div className="view-buttons" role="group" aria-label="Vista de cámara">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={camera.preset === p.id}
              title={`${p.label} (tecla ${p.key})`}
              onClick={() => applyPreset(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <PlaybackControls store={store} players={scene.simulation.initial.players} />
        <small>Espacio: reproducir/pausar · →: paso · R: reiniciar</small>
        <small>Arrastrar: rotar · Clic derecho: desplazar · Rueda: zoom</small>
      </header>
    </main>
  )
}
