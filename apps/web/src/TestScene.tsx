import { Canvas } from '@react-three/fiber'
import type { WorldSnapshot } from '@zgt/shared-types'
import type { CameraPreset } from './pitch/camera.ts'
import { CameraRig } from './pitch/CameraRig.tsx'
import { goals } from './pitch/geometry.ts'
import { GoalMesh } from './pitch/GoalMesh.tsx'
import { Lights } from './pitch/Lights.tsx'
import { PitchMesh } from './pitch/PitchMesh.tsx'
import { BallMesh } from './players/BallMesh.tsx'
import { PlayerMesh } from './players/PlayerMesh.tsx'

interface Props {
  snapshot: WorldSnapshot
  cameraPreset: CameraPreset
  cameraRequest: number
}

/**
 * Escena de prueba: cancha reglamentaria (ZGT-002) con jugadores y balón (ZGT-003).
 * Cada jugador se monta con su id estable como clave, nunca con su índice en la lista.
 */
export function TestScene({ snapshot, cameraPreset, cameraRequest }: Props) {
  const { pitch } = snapshot
  return (
    <Canvas shadows camera={{ fov: 45, near: 1, far: 600 }}>
      <color attach="background" args={['#0b1220']} />
      <Lights pitch={pitch} />
      <PitchMesh pitch={pitch} />
      {goals(pitch).map((g) => (
        <GoalMesh key={g.side} goal={g} />
      ))}

      {snapshot.players.map((p) => (
        <PlayerMesh key={p.id} player={p} />
      ))}
      <BallMesh ball={snapshot.ball} />

      <CameraRig pitch={pitch} preset={cameraPreset} request={cameraRequest} />
    </Canvas>
  )
}
