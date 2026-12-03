import type { PitchConfig } from '@zgt/shared-types'

/** Luz de cielo + "sol" con sombras cuyo volumen cubre la cancha y las porterías. */
export function Lights({ pitch }: { pitch: PitchConfig }) {
  const half = Math.max(pitch.length, pitch.width) / 2 + 8
  return (
    <>
      <hemisphereLight args={['#dbeafe', '#14532d', 0.9]} />
      <directionalLight
        position={[35, 70, 25]}
        intensity={1.8}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-half}
        shadow-camera-right={half}
        shadow-camera-top={half}
        shadow-camera-bottom={-half}
        shadow-camera-near={1}
        shadow-camera-far={200}
        shadow-bias={-0.0005}
      />
    </>
  )
}
