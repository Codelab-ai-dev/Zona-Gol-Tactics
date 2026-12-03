import type { PitchConfig } from '@zgt/shared-types'
import { DoubleSide } from 'three'
import { MARKINGS } from './dimensions.ts'
import { pitchMarkings, type Marking } from './geometry.ts'

const GRASS = ['#2e8b3e', '#2a8239'] as const
const SURROUND = '#25703a'
/** Franja de césped alrededor de las líneas, como en un estadio. */
const RUNOFF = 6
/** Altura de las marcas sobre el césped; polygonOffset evita el parpadeo a distancia. */
const LINE_Y = 0.004
const STRIPE_TARGET_WIDTH = 7.5

function MarkingMesh({ marking }: { marking: Marking }) {
  const material = <meshStandardMaterial color="#f8fafc" polygonOffset polygonOffsetFactor={-2} side={DoubleSide} />
  switch (marking.kind) {
    case 'strip':
      return (
        <mesh
          position={[(marking.minX + marking.maxX) / 2, LINE_Y, (marking.minZ + marking.maxZ) / 2]}
          rotation-x={-Math.PI / 2}
          receiveShadow
        >
          <planeGeometry args={[marking.maxX - marking.minX, marking.maxZ - marking.minZ]} />
          {material}
        </mesh>
      )
    case 'arc':
      // El plano XY local queda sobre X/Z al rotar -90° en X, con z = -y: los ángulos se invierten.
      return (
        <mesh position={[marking.cx, LINE_Y, marking.cz]} rotation-x={-Math.PI / 2} receiveShadow>
          <ringGeometry
            args={[
              marking.radius - MARKINGS.lineWidth,
              marking.radius,
              Math.max(12, Math.ceil(marking.length * 24)),
              1,
              -(marking.start + marking.length),
              marking.length,
            ]}
          />
          {material}
        </mesh>
      )
    case 'spot':
      return (
        <mesh position={[marking.cx, LINE_Y, marking.cz]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[marking.radius, 20]} />
          {material}
        </mesh>
      )
  }
}

export function PitchMesh({ pitch }: { pitch: PitchConfig }) {
  const { length, width } = pitch
  const stripes = Math.max(2, Math.round(length / STRIPE_TARGET_WIDTH))
  const stripeWidth = length / stripes
  const markings = pitchMarkings(pitch)

  return (
    <group>
      {/* Debajo del césped: polygonOffset lo empuja hacia atrás en profundidad para que no parpadee. */}
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01} receiveShadow>
        <planeGeometry args={[length + 2 * RUNOFF, width + 2 * RUNOFF]} />
        <meshStandardMaterial color={SURROUND} polygonOffset polygonOffsetFactor={4} polygonOffsetUnits={4} />
      </mesh>
      {Array.from({ length: stripes }, (_, i) => (
        <mesh
          key={i}
          rotation-x={-Math.PI / 2}
          position={[-length / 2 + stripeWidth * (i + 0.5), 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[stripeWidth, width]} />
          <meshStandardMaterial color={i % 2 ? GRASS[1] : GRASS[0]} />
        </mesh>
      ))}
      {markings.map((m, i) => (
        <MarkingMesh key={i} marking={m} />
      ))}
    </group>
  )
}
