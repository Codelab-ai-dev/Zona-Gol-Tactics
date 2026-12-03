import { CanvasTexture, SRGBColorSpace } from 'three'
import type { PlayerAppearance } from './appearance.ts'

const SIZE = 128
/** Pila de fuentes del sistema: no se descarga ni se distribuye ningún archivo de fuente. */
const FONT = `bold ${SIZE * 0.46}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`

/** Traza el contorno del distintivo: círculo (local) o rombo (visitante). */
function shapePath(ctx: CanvasRenderingContext2D, shape: PlayerAppearance['badge'], r: number) {
  const c = SIZE / 2
  ctx.beginPath()
  if (shape === 'circle') {
    ctx.arc(c, c, r, 0, Math.PI * 2)
  } else {
    ctx.moveTo(c, c - r)
    ctx.lineTo(c + r, c)
    ctx.lineTo(c, c + r)
    ctx.lineTo(c - r, c)
    ctx.closePath()
  }
}

/** Dibuja el distintivo del dorsal en un canvas propio. Se genera en tiempo de ejecución. */
export function createBadgeTexture(a: PlayerAppearance): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 2D no disponible')

  // El rombo necesita más radio para dejar el mismo espacio útil al número.
  const r = a.badge === 'circle' ? SIZE * 0.42 : SIZE * 0.48
  shapePath(ctx, a.badge, r)
  ctx.fillStyle = a.badgeColor
  ctx.fill()
  ctx.lineWidth = SIZE * 0.05
  ctx.strokeStyle = a.numberColor
  ctx.stroke()

  ctx.fillStyle = a.numberColor
  ctx.font = FONT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(a.number), SIZE / 2, SIZE / 2 + SIZE * 0.03, SIZE * 0.56)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
