/** Punto o vector en el plano del suelo (X largo, Z ancho), en metros. */
export interface P {
  readonly x: number
  readonly z: number
}

export const ground = (v: { x: number; z: number }): P => ({ x: v.x, z: v.z })
export const add = (a: P, b: P): P => ({ x: a.x + b.x, z: a.z + b.z })
export const sub = (a: P, b: P): P => ({ x: a.x - b.x, z: a.z - b.z })
export const scale = (a: P, k: number): P => ({ x: a.x * k, z: a.z * k })
export const len = (a: P) => Math.hypot(a.x, a.z)
export const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z)
export const lerp = (a: P, b: P, t: number): P => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/** Vector unitario; el vector nulo se queda nulo. */
export function norm(a: P): P {
  const l = len(a)
  return l > 1e-9 ? { x: a.x / l, z: a.z / l } : { x: 0, z: 0 }
}

/** Gira un vector `deg` grados en el plano (sentido de X hacia Z). */
export function rotate(a: P, deg: number): P {
  const r = (deg * Math.PI) / 180
  const c = Math.cos(r)
  const s = Math.sin(r)
  return { x: a.x * c - a.z * s, z: a.x * s + a.z * c }
}

/** Distancia del punto `c` al segmento a–b. */
export function segmentDistance(a: P, b: P, c: P): number {
  const d = sub(b, a)
  const l2 = d.x * d.x + d.z * d.z
  const t = l2 > 0 ? clamp01(((c.x - a.x) * d.x + (c.z - a.z) * d.z) / l2) : 0
  return dist(add(a, scale(d, t)), c)
}

/** Mantiene un punto dentro del campo, a `margin` metros de las líneas. */
export function inside(p: P, pitch: { length: number; width: number }, margin = 1): P {
  const hx = pitch.length / 2 - margin
  const hz = pitch.width / 2 - margin
  return { x: Math.min(hx, Math.max(-hx, p.x)), z: Math.min(hz, Math.max(-hz, p.z)) }
}
