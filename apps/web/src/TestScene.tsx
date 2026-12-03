import { Line, OrbitControls } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import type { TeamId, WorldSnapshot } from '@zgt/shared-types'

const TEAM_COLORS: Record<TeamId, string> = { home: '#2563eb', away: '#dc2626' }
const GOALKEEPER_COLOR = '#facc15'
const PLAYER_HEIGHT = 1.8
const PLAYER_RADIUS = 0.35
const BALL_RADIUS = 0.11
const LINE_Y = 0.01

function outline(length: number, width: number): [number, number, number][] {
  const [x, z] = [length / 2, width / 2]
  return [[-x, LINE_Y, -z], [x, LINE_Y, -z], [x, LINE_Y, z], [-x, LINE_Y, z], [-x, LINE_Y, -z]]
}

/**
 * Escena mínima de ZGT-001 para comprobar el stack (React + Three.js + core).
 * La cancha con marcas reglamentarias y los modelos de jugador llegan en ZGT-002 y ZGT-003.
 */
export function TestScene({ snapshot }: { snapshot: WorldSnapshot }) {
  const { length, width } = snapshot.pitch
  return (
    <Canvas shadows camera={{ position: [0, 55, 65], fov: 45, near: 0.1, far: 500 }}>
      <color attach="background" args={['#0b1220']} />
      <hemisphereLight args={['#ffffff', '#1e293b', 0.8]} />
      <directionalLight position={[30, 60, 20]} intensity={1.6} castShadow />

      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[length, width]} />
        <meshStandardMaterial color="#1f8a3e" />
      </mesh>
      {/* Contorno y línea media provisionales, ligeramente sobre el césped para evitar z-fighting. */}
      <Line points={outline(length, width)} color="#ffffff" lineWidth={1.5} />
      <Line points={[[0, LINE_Y, -width / 2], [0, LINE_Y, width / 2]]} color="#ffffff" lineWidth={1.5} />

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

      <OrbitControls makeDefault target={[0, 0, 0]} maxPolarAngle={Math.PI / 2 - 0.05} />
    </Canvas>
  )
}
