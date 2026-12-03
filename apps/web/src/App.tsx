import { useEffect, useState } from 'react'
import { loadTestScene } from './loadScenario.ts'
import type { CameraPreset } from './pitch/camera.ts'
import { TestScene } from './TestScene.tsx'

// La escena de prueba es estática: se valida una sola vez al cargar el módulo.
const scene = loadTestScene()

const PRESETS: { id: CameraPreset; label: string; key: string }[] = [
  { id: 'oblique', label: 'Oblicua', key: '1' },
  { id: 'top', label: 'Cenital', key: '2' },
]

export function App() {
  const [camera, setCamera] = useState<{ preset: CameraPreset; request: number }>({ preset: 'oblique', request: 0 })
  // Volver a elegir el mismo preset restablece la vista tras rotar o hacer zoom.
  const applyPreset = (preset: CameraPreset) => setCamera((c) => ({ preset, request: c.request + 1 }))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const preset = PRESETS.find((p) => p.key === e.key)
      if (preset) applyPreset(preset.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!scene.ok) {
    return (
      <main className="errors" role="alert">
        <h1>No se pudo cargar el escenario</h1>
        <ul>
          {scene.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </main>
    )
  }

  const { pitch } = scene.snapshot
  return (
    <main className="app">
      <TestScene snapshot={scene.snapshot} cameraPreset={camera.preset} cameraRequest={camera.request} />
      <header className="hud">
        <strong>Zona Gol Tactics</strong>
        <span>
          {scene.name} · {pitch.length} × {pitch.width} m · tick {scene.snapshot.tick}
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
        <small>Arrastrar: rotar · Clic derecho: desplazar · Rueda: zoom</small>
      </header>
    </main>
  )
}
