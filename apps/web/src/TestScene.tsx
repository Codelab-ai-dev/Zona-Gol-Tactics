import { Canvas } from '@react-three/fiber'
import type { TeamId, WorldSnapshot } from '@zgt/shared-types'
import type { CameraPreset } from './pitch/camera.ts'
import { CameraRig } from './pitch/CameraRig.tsx'
import { goals } from './pitch/geometry.ts'
import { GoalMesh } from './pitch/GoalMesh.tsx'
import { Lights } from './pitch/Lights.tsx'
import { PitchMesh } from './pitch/PitchMesh.tsx'

const TEAM_COLORS: Record<TeamId, string> = { home: '#2563eb', away: '#dc2626' }
const GOALKEEPER_COLOR = '#facc15'
const PLAYER_HEIGHT = 1.8
const PLAYER_RADIUS = 0.35
const BALL_RADIUS = 0.11

interface Props {
  snapshot: WorldSnapshot
  cameraPreset: CameraPreset
  cameraRequest: number
}

/**
 * Escena de prueba: cancha reglamentaria (ZGT-002) con las entidades del snapshot.
 * Los modelos de jugador llegan en ZGT-003.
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
        <mesh key={p.id} position={[p.position.x, p.position.y + PLAYER_HEIGHT / 2, p.position.z]} castShadow>
          <capsuleGeometry args={[PLAYER_RADIUS, PLAYER_HEIGHT - 2 * PLAYER_RADIUS, 4, 12]} />
          <meshStandardMaterial color={p.role === 'goalkeeper' ? GOALKEEPER_COLOR : TEAM_COLORS[p.team]} />
        </mesh>
      ))}

      <mesh position={[snapshot.ball.position.x, snapshot.ball.position.y, snapshot.ball.position.z]} castShadow>
        <sphereGeometry args={[BALL_RADIUS, 24, 16]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>

      <CameraRig pitch={pitch} preset={cameraPreset} request={cameraRequest} />
    </Canvas>
  )
}
