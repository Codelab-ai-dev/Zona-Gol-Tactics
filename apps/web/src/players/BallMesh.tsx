import type { Vector3 } from '@zgt/shared-types'
import { BALL_RADIUS } from '@zgt/simulation-core'
import type { Ref } from 'react'
import type { Mesh } from 'three'


/** Balón como esfera primitiva; su posición es la del centro, como en el escenario. */
export function BallMesh({ ball, ref }: { ball: { readonly position: Vector3 }; ref?: Ref<Mesh> }) {
  const { x, y, z } = ball.position
  return (
    <mesh ref={ref ?? null} position={[x, y, z]} name="ball" castShadow>
      <sphereGeometry args={[BALL_RADIUS, 24, 16]} />
      <meshStandardMaterial color="#ffffff" roughness={0.45} />
    </mesh>
  )
}
