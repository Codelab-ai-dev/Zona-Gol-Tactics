import { OrbitControls } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import type { PitchConfig } from '@zgt/shared-types'
import { useEffect, useRef, type ComponentRef } from 'react'
import type { PerspectiveCamera } from 'three'
import { cameraPose, type CameraPreset } from './camera.ts'

interface Props {
  pitch: PitchConfig
  preset: CameraPreset
  /** Cambia cada vez que se pide aplicar el preset, aunque sea el mismo (restablecer vista). */
  request: number
}

/** Cámara orbital (rotar, desplazar, zoom) con presets oblicuo y cenital. */
export function CameraRig({ pitch, preset, request }: Props) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const aspect = useThree((s) => s.size.width / s.size.height)

  useEffect(() => {
    const pose = cameraPose(preset, pitch, camera.fov, aspect)
    camera.position.set(...pose.position)
    camera.updateProjectionMatrix()
    controls.current?.target.set(...pose.target)
    controls.current?.update()
    // El aspecto solo se usa al aplicar el preset: redimensionar no debe pisar la vista del usuario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, request, pitch, camera])

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      zoomToCursor
      minDistance={5}
      maxDistance={250}
      maxPolarAngle={Math.PI / 2 - 0.05}
    />
  )
}
