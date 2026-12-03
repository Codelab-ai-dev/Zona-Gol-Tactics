import type { BallState } from '@zgt/shared-types'
import type { Ref } from 'react'
import type { Mesh } from 'three'

/** Balón talla 5: 68–70 cm de circunferencia, unos 11 cm de radio. */
export const BALL_RADIUS = 0.11

/** Balón como esfera primitiva; su posición es la del centro, como en el escenario. */
export function BallMesh({ ball, ref }: { ball: BallState; ref?: Ref<Mesh> }) {
  const { x, y, z } = ball.position
  return (
    <mesh ref={ref ?? null} position={[x, y, z]} name="ball" castShadow>
      <sphereGeometry args={[BALL_RADIUS, 24, 16]} />
      <meshStandardMaterial color="#ffffff" roughness={0.45} />
    </mesh>
  )
}
