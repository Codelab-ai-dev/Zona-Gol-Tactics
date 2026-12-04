import { Canvas } from '@react-three/fiber'
import type { EntityId, Scenario } from '@zgt/shared-types'
import { AnalyticsOverlays, type Layers } from './analytics/AnalyticsOverlays.tsx'
import { EditLayer, type DragEdit } from './editor/EditLayer.tsx'
import type { CameraPreset } from './pitch/camera.ts'
import { CameraRig } from './pitch/CameraRig.tsx'
import { goals } from './pitch/geometry.ts'
import { GoalMesh } from './pitch/GoalMesh.tsx'
import { Lights } from './pitch/Lights.tsx'
import { PitchMesh } from './pitch/PitchMesh.tsx'
import { SimulationView } from './playback/SimulationView.tsx'
import type { PlaybackStore } from './playback/store.ts'

export type Mode = 'play' | 'edit'

interface Props {
  mode: Mode
  /** Escenario en edición: en modo edición se dibuja tal cual, aunque aún no sea válido. */
  draft: Scenario
  store: PlaybackStore
  selected: EntityId | null
  onSelect: (id: EntityId) => void
  edit: DragEdit
  cameraPreset: CameraPreset
  cameraRequest: number
  /** Capas de análisis visibles durante la reproducción. */
  layers: Layers
}

/**
 * Escena: cancha reglamentaria (ZGT-002), jugadores y balón (ZGT-003) animados por la
 * reproducción del núcleo (ZGT-004/005) o, en modo edición, el estado inicial editable (ZGT-006).
 */
export function TestScene({ mode, draft, store, selected, onSelect, edit, cameraPreset, cameraRequest, layers }: Props) {
  const { pitch } = draft
  return (
    <div className="stage">
    <Canvas shadows camera={{ fov: 45, near: 1, far: 600 }}>
      <color attach="background" args={['#0b1220']} />
      <Lights pitch={pitch} />
      <PitchMesh pitch={pitch} />
      {goals(pitch).map((g) => (
        <GoalMesh key={g.side} goal={g} />
      ))}

      {mode === 'play' ? (
        // Al cambiar de simulación (key), las entidades se vuelven a montar con sus nuevos ids.
        <>
          <SimulationView key={store.simulationKey()} store={store} initial={store.initialSnapshot()} />
          <AnalyticsOverlays key={`analytics-${store.simulationKey()}`} store={store} layers={layers} />
        </>
      ) : (
        <EditLayer scenario={draft} selected={selected} onSelect={onSelect} edit={edit} />
      )}

      <CameraRig pitch={pitch} preset={cameraPreset} request={cameraRequest} layout={mode} />
    </Canvas>
    </div>
  )
}
