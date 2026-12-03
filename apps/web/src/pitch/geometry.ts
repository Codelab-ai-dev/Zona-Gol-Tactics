import type { PitchConfig } from '@zgt/shared-types'
import { GOAL, MARKINGS } from './dimensions.ts'

/**
 * Geometría de la cancha en el plano X/Z (Y arriba), centrada en el origen.
 * X va a lo largo (porterías en x = ±length/2), Z a lo ancho. Todo es puro y en
 * metros para poder testear las medidas sin WebGL.
 */

/** Franja rectangular de línea, alineada a los ejes. */
export interface Strip {
  readonly kind: 'strip'
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
}

/**
 * Arco de línea. Los ángulos están en el plano X/Z: el punto en el ángulo φ es
 * (cx + r·cos φ, cz + r·sin φ). `radius` es el borde exterior de la línea.
 */
export interface Arc {
  readonly kind: 'arc'
  readonly cx: number
  readonly cz: number
  readonly radius: number
  readonly start: number
  readonly length: number
}

export interface Spot {
  readonly kind: 'spot'
  readonly cx: number
  readonly cz: number
  readonly radius: number
}

export type Marking = Strip | Arc | Spot

export interface GoalGeometry {
  /** +1 portería derecha (x positiva), -1 izquierda. */
  readonly side: 1 | -1
  /** X del centro de los postes (sobre la línea de meta). */
  readonly postX: number
  /** Z del centro de cada poste. */
  readonly postZ: readonly [number, number]
  /** Y del centro del larguero. */
  readonly crossbarY: number
  /** X del fondo de la red. */
  readonly backX: number
}

const LW = MARKINGS.lineWidth

const strip = (minX: number, maxX: number, minZ: number, maxZ: number): Strip => ({
  kind: 'strip',
  minX,
  maxX,
  minZ,
  maxZ,
})

/** Área (grande o chica) con su lado abierto sobre la línea de meta, que ya está dibujada. */
function areaBox(side: 1 | -1, halfLength: number, depth: number, width: number): Strip[] {
  const goalX = side * halfLength
  const edgeX = side * (halfLength - depth)
  const [nearX, farX] = side === 1 ? [edgeX, goalX] : [goalX, edgeX]
  const halfW = width / 2
  // La línea frontal queda dentro del área: del borde exterior hacia la portería.
  const front = side === 1 ? strip(edgeX, edgeX + LW, -halfW, halfW) : strip(edgeX - LW, edgeX, -halfW, halfW)
  return [front, strip(nearX, farX, -halfW, -halfW + LW), strip(nearX, farX, halfW - LW, halfW)]
}

/** Semiángulo del arco del área: la parte del círculo del penal que queda fuera del área grande. */
export function penaltyArcHalfAngle(): number {
  const inside = MARKINGS.penaltyArea.depth - MARKINGS.penaltyMarkDistance
  return Math.acos(inside / MARKINGS.centerCircleRadius)
}

export function pitchMarkings({ length, width }: PitchConfig): Marking[] {
  const hl = length / 2
  const hw = width / 2
  const markings: Marking[] = [
    // Líneas de banda y de meta, por dentro del perímetro.
    strip(-hl, hl, -hw, -hw + LW),
    strip(-hl, hl, hw - LW, hw),
    strip(-hl, -hl + LW, -hw, hw),
    strip(hl - LW, hl, -hw, hw),
    // Línea media, centrada en x = 0.
    strip(-LW / 2, LW / 2, -hw, hw),
    { kind: 'arc', cx: 0, cz: 0, radius: MARKINGS.centerCircleRadius, start: 0, length: 2 * Math.PI },
    { kind: 'spot', cx: 0, cz: 0, radius: MARKINGS.spotRadius },
  ]

  const arcHalf = penaltyArcHalfAngle()
  for (const side of [1, -1] as const) {
    markings.push(...areaBox(side, hl, MARKINGS.penaltyArea.depth, MARKINGS.penaltyArea.width))
    markings.push(...areaBox(side, hl, MARKINGS.goalArea.depth, MARKINGS.goalArea.width))
    const spotX = side * (hl - MARKINGS.penaltyMarkDistance)
    markings.push({ kind: 'spot', cx: spotX, cz: 0, radius: MARKINGS.spotRadius })
    // El arco mira hacia el centro de la cancha: ángulo π en la derecha, 0 en la izquierda.
    const facing = side === 1 ? Math.PI : 0
    markings.push({
      kind: 'arc',
      cx: spotX,
      cz: 0,
      radius: MARKINGS.centerCircleRadius,
      start: facing - arcHalf,
      length: 2 * arcHalf,
    })
  }

  // Arcos de esquina: cuartos de círculo hacia dentro de la cancha.
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const inward = Math.atan2(-sz, -sx)
    markings.push({
      kind: 'arc',
      cx: sx * hl,
      cz: sz * hw,
      radius: MARKINGS.cornerArcRadius,
      start: inward - Math.PI / 4,
      length: Math.PI / 2,
    })
  }
  return markings
}

export function goals({ length }: PitchConfig): [GoalGeometry, GoalGeometry] {
  const postOffset = GOAL.width / 2 + GOAL.postDiameter / 2
  const build = (side: 1 | -1): GoalGeometry => ({
    side,
    // Los postes tienen el mismo ancho que la línea de meta y quedan alineados con ella.
    postX: side * (length / 2 - LW / 2),
    postZ: [-postOffset, postOffset],
    crossbarY: GOAL.height + GOAL.postDiameter / 2,
    backX: side * (length / 2 + GOAL.depth),
  })
  return [build(1), build(-1)]
}

/** Punto de un arco en el ángulo dado. */
export function arcPoint(arc: Arc, angle: number): { x: number; z: number } {
  return { x: arc.cx + arc.radius * Math.cos(angle), z: arc.cz + arc.radius * Math.sin(angle) }
}
