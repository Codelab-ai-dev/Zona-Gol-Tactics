import { DoubleSide } from 'three'
import { GOAL } from './dimensions.ts'
import type { GoalGeometry } from './geometry.ts'

const POST_R = GOAL.postDiameter / 2
const FRAME_COLOR = '#ffffff'
const NET_CELL = 0.25

function NetPanel({ position, rotation, size }: {
  position: [number, number, number]
  rotation: [number, number, number]
  size: [number, number]
}) {
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={[size[0], size[1], Math.ceil(size[0] / NET_CELL), Math.ceil(size[1] / NET_CELL)]} />
      <meshBasicMaterial color="#e2e8f0" wireframe transparent opacity={0.3} side={DoubleSide} />
    </mesh>
  )
}

export function GoalMesh({ goal }: { goal: GoalGeometry }) {
  const [z0, z1] = goal.postZ
  const postHeight = GOAL.height + GOAL.postDiameter
  const depth = Math.abs(goal.backX - goal.postX)
  const netMidX = (goal.postX + goal.backX) / 2
  const netWidth = z1 - z0

  return (
    <group>
      {[z0, z1].map((z) => (
        <mesh key={z} position={[goal.postX, postHeight / 2, z]} castShadow>
          <cylinderGeometry args={[POST_R, POST_R, postHeight, 16]} />
          <meshStandardMaterial color={FRAME_COLOR} />
        </mesh>
      ))}
      <mesh position={[goal.postX, goal.crossbarY, 0]} rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[POST_R, POST_R, netWidth + GOAL.postDiameter, 16]} />
        <meshStandardMaterial color={FRAME_COLOR} />
      </mesh>

      <NetPanel position={[goal.backX, GOAL.height / 2, 0]} rotation={[0, Math.PI / 2, 0]} size={[netWidth, GOAL.height]} />
      <NetPanel position={[netMidX, GOAL.height, 0]} rotation={[-Math.PI / 2, 0, 0]} size={[depth, netWidth]} />
      {[z0, z1].map((z) => (
        <NetPanel key={z} position={[netMidX, GOAL.height / 2, z]} rotation={[0, 0, 0]} size={[depth, GOAL.height]} />
      ))}
    </group>
  )
}
