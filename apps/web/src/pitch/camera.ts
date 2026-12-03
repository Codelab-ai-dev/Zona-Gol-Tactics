import type { PitchConfig } from '@zgt/shared-types'
import { PerspectiveCamera, Vector3 } from 'three'
import { GOAL } from './dimensions.ts'

export type CameraPreset = 'oblique' | 'top'

export interface CameraPose {
  readonly position: readonly [number, number, number]
  readonly target: readonly [number, number, number]
}

/** Fracción máxima del viewport (en NDC) que puede ocupar la cancha: deja aire en los bordes. */
const FRAME_FILL = 0.92
/** Elevación de la vista oblicua sobre el plano del césped. */
const OBLIQUE_ELEVATION = (40 * Math.PI) / 180
/** Una mínima componente en Z evita la singularidad de OrbitControls mirando justo hacia abajo. */
const TOP_EPSILON = 0.001

/**
 * Distancia a la que una cámara en perspectiva encuadra un rectángulo de
 * `spanX` x `spanY` visto de frente, con el FOV vertical dado en grados.
 */
export function fitDistance(spanX: number, spanY: number, fovDeg: number, aspect: number): number {
  const halfFov = (fovDeg * Math.PI) / 360
  const distForHeight = spanY / 2 / Math.tan(halfFov)
  const distForWidth = spanX / 2 / (Math.tan(halfFov) * aspect)
  return Math.max(distForHeight, distForWidth)
}

/** Puntos que deben quedar en cuadro: esquinas de la cancha y fondo de las porterías. */
export function framingPoints({ length, width }: PitchConfig): Vector3[] {
  const hl = length / 2 + GOAL.depth
  const hw = width / 2
  return [-1, 1].flatMap((sx) => [-1, 1].map((sz) => new Vector3(sx * hl, 0, sz * hw)))
}

/** Proyecta los puntos con una cámara en esa pose y devuelve el mayor |NDC| en X o Y. */
export function maxNdc(pose: CameraPose, points: Vector3[], fovDeg: number, aspect: number): number {
  const camera = new PerspectiveCamera(fovDeg, aspect, 0.1, 1000)
  camera.position.set(...pose.position)
  camera.lookAt(...pose.target)
  camera.updateMatrixWorld()
  return Math.max(
    ...points.map((p) => {
      const ndc = p.clone().project(camera)
      return Math.max(Math.abs(ndc.x), Math.abs(ndc.y))
    }),
  )
}

function poseAt(preset: CameraPreset, distance: number): CameraPose {
  if (preset === 'top') return { position: [0, distance, TOP_EPSILON], target: [0, 0, 0] }
  return {
    position: [0, distance * Math.sin(OBLIQUE_ELEVATION), distance * Math.cos(OBLIQUE_ELEVATION)],
    target: [0, 0, 0],
  }
}

/**
 * Pose del preset que encuadra la cancha entera. Parte de la distancia frontal y la
 * ajusta proyectando las esquinas reales, porque en la vista oblicua la banda cercana
 * se ve más grande que la lejana.
 */
export function cameraPose(preset: CameraPreset, pitch: PitchConfig, fovDeg: number, aspect: number): CameraPose {
  const points = framingPoints(pitch)
  let distance = fitDistance(pitch.length, pitch.width, fovDeg, aspect)
  let pose = poseAt(preset, distance)
  for (let i = 0; i < 100 && maxNdc(pose, points, fovDeg, aspect) > FRAME_FILL; i++) {
    distance *= 1.02
    pose = poseAt(preset, distance)
  }
  return pose
}
