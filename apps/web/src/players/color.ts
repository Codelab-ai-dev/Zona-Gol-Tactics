/**
 * Utilidades de color para comprobar que los equipaciones se distinguen: contraste WCAG,
 * diferencia perceptual CIELAB (ΔE*76) y simulación de daltonismo (Machado et al. 2009,
 * severidad 1). Todo es puro: se puede probar sin navegador.
 */

export type Rgb = readonly [number, number, number]

export function hexToRgb(hex: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) throw new Error(`color hex no válido: ${hex}`)
  const n = Number.parseInt(m[1]!, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const toLinear = (c: number) => {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
const toSrgb = (l: number) => {
  const c = Math.min(1, Math.max(0, l))
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
}

/** Luminancia relativa WCAG 2.x. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Razón de contraste WCAG 2.x, de 1 a 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** Color de texto (blanco o casi negro) con mejor contraste sobre el fondo dado. */
export function readableTextColor(background: string): string {
  return contrastRatio(background, WHITE) >= contrastRatio(background, INK) ? WHITE : INK
}
export const WHITE = '#ffffff'
export const INK = '#0f172a'

function rgbToLab([r, g, b]: Rgb): [number, number, number] {
  const [lr, lg, lb] = [r, g, b].map(toLinear) as [number, number, number]
  // sRGB -> XYZ (D65), normalizado al blanco de referencia.
  const x = (0.4124 * lr + 0.3576 * lg + 0.1805 * lb) / 0.95047
  const y = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb
  const z = (0.0193 * lr + 0.1192 * lg + 0.9505 * lb) / 1.08883
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
  const [fx, fy, fz] = [f(x), f(y), f(z)]
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

/** Diferencia perceptual ΔE*76; a partir de ~10 dos colores se distinguen de un vistazo. */
export function deltaE(a: string, b: string): number {
  const [l1, a1, b1] = rgbToLab(hexToRgb(a))
  const [l2, a2, b2] = rgbToLab(hexToRgb(b))
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2)
}

export type ColorVision = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia'

// Matrices de Machado, Oliveira y Fernandes (2009), severidad 1.0, en RGB lineal.
const CVD: Record<Exclude<ColorVision, 'normal'>, readonly number[]> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
}

/** Cómo percibe el color una persona con el tipo de visión dado. */
export function simulateColorVision(hex: string, vision: ColorVision): string {
  if (vision === 'normal') return hex.toLowerCase()
  const m = CVD[vision]
  const [r, g, b] = hexToRgb(hex).map(toLinear) as [number, number, number]
  const out = [0, 1, 2].map((i) => Math.round(toSrgb(m[i * 3]! * r + m[i * 3 + 1]! * g + m[i * 3 + 2]! * b)))
  return `#${out.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}
