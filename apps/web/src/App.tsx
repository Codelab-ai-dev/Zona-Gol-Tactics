import { loadTestScene } from './loadScenario.ts'
import { TestScene } from './TestScene.tsx'

// La escena de prueba es estática: se valida una sola vez al cargar el módulo.
const scene = loadTestScene()

export function App() {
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

  return (
    <main className="app">
      <TestScene snapshot={scene.snapshot} />
      <header className="hud">
        <strong>Zona Gol Tactics</strong>
        <span>
          {scene.name} · tick {scene.snapshot.tick}
        </span>
      </header>
    </main>
  )
}
