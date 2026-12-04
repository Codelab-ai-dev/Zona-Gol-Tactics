import type { Locator, Page } from '@playwright/test'
import { PerspectiveCamera, Vector3 } from 'three'
import { cameraPose, type CameraPreset } from '../src/pitch/camera.ts'

const PITCH = { length: 105, width: 68 }
/** Mismos parámetros de cámara que TestScene. */
const FOV = 45

export async function openStudio(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/')
  await page.locator('canvas').waitFor()
  return errors
}

export const hud = (page: Page) => page.locator('.hud')
export const clock = (page: Page) => page.locator('.clock')

export async function tick(page: Page): Promise<number> {
  const text = await clock(page).innerText()
  return Number(/tick (\d+)/.exec(text)?.[1])
}

/**
 * Coordenadas de pantalla de un punto del campo con la cámara en un preset (recién aplicado,
 * sin que el usuario la haya movido). Usa la misma función de encuadre que la app.
 */
export async function toScreen(canvas: Locator, preset: CameraPreset, x: number, y: number, z: number) {
  const box = (await canvas.boundingBox())!
  const pose = cameraPose(preset, PITCH, FOV, box.width / box.height)
  const camera = new PerspectiveCamera(FOV, box.width / box.height, 1, 600)
  camera.position.set(...pose.position)
  camera.lookAt(new Vector3(...pose.target))
  camera.updateMatrixWorld()
  const ndc = new Vector3(x, y, z).project(camera)
  return { x: box.x + ((ndc.x + 1) / 2) * box.width, y: box.y + ((1 - ndc.y) / 2) * box.height }
}

/** Fichero en memoria para `setInputFiles`. */
export const jsonFile = (name: string, content: string) => ({ name, mimeType: 'application/json', buffer: Buffer.from(content) })

/**
 * Color medio (RGB 0–255) de un cuadro de 5×5 píxeles del canvas alrededor de cada punto de
 * pantalla. La captura se decodifica en el propio navegador (sin dependencias de imagen).
 */
export async function canvasColors(page: Page, canvas: Locator, points: { x: number; y: number }[]) {
  const box = (await canvas.boundingBox())!
  // page.screenshot con recorte: locator.screenshot espera a que el canvas sea «estable» entre
  // frames, y con SwiftShader y el bucle de render esa espera puede no terminar nunca.
  const png = (await page.screenshot({ clip: box })).toString('base64')
  const local = points.map((p) => ({ x: Math.round(p.x - box.x), y: Math.round(p.y - box.y) }))
  return page.evaluate(
    async ({ png, local }) => {
      const blob = await (await fetch(`data:image/png;base64,${png}`)).blob()
      const bitmap = await createImageBitmap(blob)
      const c = new OffscreenCanvas(bitmap.width, bitmap.height)
      const ctx = c.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      return local.map(({ x, y }) => {
        const d = ctx.getImageData(x - 2, y - 2, 5, 5).data
        const sum = [0, 0, 0]
        for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k]! += d[i + k]!
        return sum.map((v) => v / 25) as [number, number, number]
      })
    },
    { png, local },
  )
}
