import { Canvas } from '@react-three/fiber'
import type { Simulation } from '@zgt/simulation-core'
import type { CameraPreset } from './pitch/camera.ts'
import { CameraRig } from './pitch/CameraRig.tsx'
import { goals } from './pitch/geometry.ts'
import { GoalMesh } from './pitch/GoalMesh.tsx'
import { Lights } from './pitch/Lights.tsx'
import { PitchMesh } from './pitch/PitchMesh.tsx'
import { SimulationView } from './playback/SimulationView.tsx'
import type { PlaybackStore } from './playback/store.ts'

interface Props {
  simulation: Simulation
  store: PlaybackStore
  cameraPreset: CameraPreset
  cameraRequest: number
}

/**
 * Escena de prueba: cancha reglamentaria (ZGT-002), jugadores y balón (ZGT-003) animados
 * por la reproducción del núcleo (ZGT-004). Cada jugador se monta con su id estable como clave.
 */
export function TestScene({ simulation, store, cameraPreset, cameraRequest }: Props) {
  const { pitch } = simulation.initial
  return (
    <Canvas shadows camera={{ fov: 45, near: 1, far: 600 }}>
      <color attach="background" args={['#0b1220']} />
      <Lights pitch={pitch} />
      <PitchMesh pitch={pitch} />
      {goals(pitch).map((g) => (
        <GoalMesh key={g.side} goal={g} />
      ))}

      <SimulationView store={store} initial={simulation.initial} />

      <CameraRig pitch={pitch} preset={cameraPreset} request={cameraRequest} />
    </Canvas>
  )
}
