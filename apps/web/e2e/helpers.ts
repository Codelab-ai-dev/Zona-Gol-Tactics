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
