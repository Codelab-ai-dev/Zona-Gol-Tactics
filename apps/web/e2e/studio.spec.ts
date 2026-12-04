import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import testScene from '../src/scenarios/test-scene.json' with { type: 'json' }
import controlFixture from './fixtures/analytics-control.json' with { type: 'json' }
import lanesFixture from './fixtures/analytics-lanes.json' with { type: 'json' }
import { canvasColors, clock, hud, jsonFile, openStudio, tick, toScreen } from './helpers.ts'

test.describe('reproducción', () => {
  test('la jugada 3v2 se reproduce hasta el gol y R vuelve al inicio', async ({ page }) => {
    const errors = await openStudio(page)
    await expect(hud(page)).toContainText('Escena de prueba 3v2')
    await page.getByLabel('Velocidad').selectOption('4')
    await page.getByRole('button', { name: 'Reproducir', exact: true }).last().click()

    await expect(page.locator('.scoreline')).toContainText('Local 1 – 0 Visitante', { timeout: 20_000 })
    await expect(page.locator('.scoreline .event')).toHaveText('¡Gol! (Local)')
    await expect(page.getByRole('button', { name: 'Repetir' })).toBeVisible()

    await page.locator('canvas').click({ position: { x: 700, y: 800 } })
    await page.keyboard.press('r')
    await expect(clock(page)).toContainText('tick 0')
    await expect(page.locator('.scoreline')).toContainText('Local 0 – 0 Visitante')
    expect(errors).toEqual([])
  })

  test('pausa, paso y reinicio desde el teclado', async ({ page }) => {
    await openStudio(page)
    await page.keyboard.press(' ')
    await expect.poll(() => tick(page)).toBeGreaterThan(20)
    await page.keyboard.press(' ')
    const paused = await tick(page)
    await page.waitForTimeout(300)
    expect(await tick(page)).toBe(paused)
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => tick(page)).toBe(paused + 1)
    await page.keyboard.press('r')
    await expect.poll(() => tick(page)).toBe(0)
  })
})

test.describe('inteligencia de jugadores', () => {
  test('en la escena con IA los jugadores deciden solos y la jugada acaba en gol', async ({ page }) => {
    // La jugada dura 16,5 s simulados; con WebGL por software y varios workers el reloj real va más lento.
    test.setTimeout(120_000)
    const errors = await openStudio(page)
    await page.getByLabel('Escena', { exact: true }).selectOption('ai-3v2')
    await expect(hud(page)).toContainText('3v2 con IA')
    const agents = page.getByRole('list', { name: 'Qué hace cada jugador con IA' })
    await expect(agents.getByRole('listitem')).toHaveCount(6)
    await expect(agents).toContainText('espera')

    await page.getByLabel('Velocidad').selectOption('4')
    await page.getByRole('button', { name: 'Reproducir', exact: true }).last().click()
    await expect(agents).toContainText('protege la portería')
    await expect(agents).toContainText(/presiona a \d+/)
    await expect(page.locator('.scoreline')).toContainText('Local 1 – 0 Visitante', { timeout: 90_000 })
    expect(errors).toEqual([])
  })

  test('en el 6v6 se ven las fases de cada equipo y la transición tras un robo', async ({ page }) => {
    test.setTimeout(120_000)
    const errors = await openStudio(page)
    await page.getByLabel('Escena', { exact: true }).selectOption('team-6v6')
    const phases = page.locator('.phases')
    await expect(phases).toHaveText('Local: ataque · Visitante: defensa')

    // Doce agentes: la lista de acciones empieza plegada para no tapar el campo.
    const agents = page.getByRole('list', { name: 'Qué hace cada jugador con IA' })
    await expect(agents).toHaveCount(0)
    const toggle = page.getByRole('button', { name: 'Ver qué hace cada jugador (12)' })
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.click()
    await expect(agents.getByRole('listitem')).toHaveCount(12)

    await page.getByLabel('Velocidad').selectOption('4')
    await page.getByRole('button', { name: 'Reproducir', exact: true }).last().click()
    // Primer robo del visitante: el local contrapresiona y el visitante contraataca.
    await expect(phases).toHaveText('Local: contrapresión · Visitante: contraataque', { timeout: 60_000 })
    await expect(page.locator('.scoreline .event')).toContainText('roba el balón')
    expect(errors).toEqual([])
  })

  test('en el editor un jugador pasa de guion a IA y pierde su ruta', async ({ page }) => {
    await openStudio(page)
    await page.getByRole('button', { name: 'Editar', exact: true }).click()
    await page.getByRole('button', { name: 'Local 9' }).click()
    await expect(page.getByRole('group', { name: 'Ruta' })).toBeVisible()
    await page.getByLabel('Lo mueve').selectOption('agent')
    await expect(page.getByRole('group', { name: 'Ruta' })).toHaveCount(0)
    await expect(page.locator('.editor__status')).toHaveText('Escenario válido')
    await page.getByRole('button', { name: 'Deshacer' }).click()
    await expect(page.getByLabel('Lo mueve')).toHaveValue('script')
    await expect(page.getByRole('group', { name: 'Ruta' })).toBeVisible()
  })
})

test.describe('importar y exportar', () => {
  test('ida y vuelta: lo exportado es el escenario y se vuelve a importar', async ({ page }, testInfo) => {
    await openStudio(page)
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar' }).click()])
    expect(download.suggestedFilename()).toBe('test-3v2.json')
    const path = testInfo.outputPath('exportado.json')
    await download.saveAs(path)
    const exported = JSON.parse(await readFile(path, 'utf8'))
    expect(exported).toEqual(testScene)

    const renamed = JSON.stringify({ ...exported, name: 'Mi variante' })
    await page.locator('input[type=file]').setInputFiles(jsonFile('variante.json', renamed))
    await expect(page.getByRole('status').filter({ hasText: 'Importado' })).toHaveText('Importado «Mi variante»')
    await expect(hud(page)).toContainText('Mi variante · 105 × 68 m')
  })

  const malformed = [
    ['JSON roto', '{"schemaVersion": 1,', 'JSON no válido'],
    ['campo con errata', JSON.stringify({ ...testScene, pases: [] }), 'pases: campo desconocido'],
    ['versión futura', JSON.stringify({ ...testScene, schemaVersion: 2 }), 'más nueva que la que admite'],
    ['datos imposibles', JSON.stringify({ ...testScene, pitch: { length: 10, width: 68 } }), 'pitch.length'],
  ] as const

  for (const [label, content, message] of malformed) {
    test(`rechaza un archivo con ${label} sin perder el escenario actual`, async ({ page }) => {
      await openStudio(page)
      await page.locator('input[type=file]').setInputFiles(jsonFile('malo.json', content))
      const alert = page.getByRole('alert')
      await expect(alert).toContainText('No se pudo importar «malo.json». El escenario actual no ha cambiado.')
      await expect(alert).toContainText(message)
      await expect(hud(page)).toContainText('Escena de prueba 3v2')
      await alert.getByRole('button', { name: 'Cerrar' }).click()
      await expect(alert).toBeHidden()
    })
  }
})

test.describe('editor', () => {
  test('arrastrar a un jugador en el campo cambia su posición inicial', async ({ page }) => {
    await openStudio(page)
    await page.getByRole('button', { name: 'Editar', exact: true }).click()
    await page.keyboard.press('2')
    const canvas = page.locator('canvas')
    // Esperar a que el lienzo tenga el tamaño del modo edición (deja sitio al panel).
    await expect.poll(async () => (await canvas.boundingBox())!.width).toBeLessThan(1100)
    await page.waitForTimeout(500)

    const from = await toScreen(canvas, 'top', 18, 1.2, -12)
    const to = await toScreen(canvas, 'top', 10, 0, -20)
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 5 })
    await page.mouse.move(to.x, to.y, { steps: 5 })
    await page.mouse.up()

    await expect(page.getByRole('heading', { name: 'Local 7' })).toBeVisible()
    const start = page.getByRole('group', { name: 'Posición inicial' })
    await expect.poll(async () => Number(await start.getByLabel('X').inputValue())).toBeCloseTo(10, 0)
    await expect.poll(async () => Number(await start.getByLabel('Z').inputValue())).toBeCloseTo(-20, 0)

    // Todo el arrastre se deshace de una vez.
    await page.getByRole('button', { name: 'Deshacer' }).click()
    await expect(start.getByLabel('X')).toHaveValue('18')
  })

  test('editar una ruta: los errores se explican y bloquean la reproducción hasta corregirlos', async ({ page }) => {
    await openStudio(page)
    await page.getByRole('button', { name: 'Editar', exact: true }).click()
    await page.getByRole('button', { name: 'Local 9' }).click()

    const time = page.getByLabel('Tiempo del punto 1')
    await time.fill('0.2')
    await time.press('Enter')
    await expect(page.locator('.editor__status')).toContainText('Local 9 · punto 1: velocidad de 22.4 m/s, máximo 12 m/s')
    await expect(time).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByRole('button', { name: 'Probar jugada' })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Exportar' })).toBeDisabled()

    await time.fill('1.5')
    await time.press('Enter')
    await expect(page.locator('.editor__status')).toHaveText('Escenario válido')

    await page.getByRole('button', { name: 'Añadir punto' }).click()
    await expect(page.getByLabel('Tiempo del punto 3')).toHaveValue('7')

    // Probar la jugada editada y exportarla: el cambio está en el archivo.
    await page.getByRole('button', { name: 'Probar jugada' }).click()
    await expect(page.getByLabel('Velocidad')).toBeVisible()
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar' }).click()])
    const exported = JSON.parse(await readFile((await download.path())!, 'utf8'))
    const nine = exported.players.find((p: { id: string }) => p.id === 'home-9')
    expect(nine.path).toEqual([
      { time: 1.5, x: 24, z: -2 },
      { time: 5, x: 36, z: -3 },
      { time: 7, x: 36, z: -3 },
    ])
  })
})

test.describe('análisis táctico', () => {
  /** Carga un fixture sintético por el importador y deja la vista cenital. */
  async function loadFixture(page: import('@playwright/test').Page, name: string, fixture: unknown) {
    await page.locator('input[type=file]').setInputFiles(jsonFile(`${name}.json`, JSON.stringify(fixture)))
    await expect(page.locator('.notice--ok')).toContainText('Importado')
    await page.locator('canvas').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('2')
    // El encuadre de la cámara se anima: se espera a que termine.
    await page.waitForTimeout(1200)
  }

  test('el control del espacio pinta cada zona del color de quien llega antes (fixture sintético)', async ({ page }) => {
    const errors = await openStudio(page)
    await loadFixture(page, 'analytics-control', controlFixture)
    const canvas = page.locator('canvas')
    // Cerca de cada jugador (no encima: el jugador taparía la capa) y el centro, en disputa.
    const points = [
      await toScreen(canvas, 'top', -25, 0.02, -8),
      await toScreen(canvas, 'top', 25, 0.02, 8),
      // A igual distancia de (−25, −15) y (25, 15): sobre la mediatriz 50·x + 30·z = 0.
      await toScreen(canvas, 'top', -6, 0.02, 10),
    ]
    const before = await canvasColors(page, canvas, points)

    await page.getByRole('button', { name: 'Análisis' }).click()
    await page.getByLabel('Control del espacio').check()
    // Se pliega el panel: las capas siguen visibles y no tapa el campo.
    await page.getByRole('button', { name: /Análisis · 1 capa activa/ }).click()
    await page.waitForTimeout(300)
    const after = await canvasColors(page, canvas, points)

    const [homeBefore, awayBefore, contestedBefore] = before
    const [homeAfter, awayAfter, contestedAfter] = after
    // Local (azul #1d4ed8): sube el azul y baja el verde del césped.
    expect(homeAfter![2] - homeBefore![2]).toBeGreaterThan(40)
    expect(homeAfter![1]).toBeLessThan(homeBefore![1])
    // Visitante (ámbar #fbbf24): sube el rojo, baja el azul.
    expect(awayAfter![0] - awayBefore![0]).toBeGreaterThan(40)
    expect(awayAfter![2]).toBeLessThanOrEqual(awayBefore![2] + 5)
    // En disputa: casi sin color.
    for (let k = 0; k < 3; k++) expect(Math.abs(contestedAfter![k]! - contestedBefore![k]!)).toBeLessThan(25)
    expect(errors).toEqual([])
  })

  test('las líneas de pase y las métricas coinciden con el fixture sintético', async ({ page }) => {
    const errors = await openStudio(page)
    await loadFixture(page, 'analytics-lanes', lanesFixture)
    const canvas = page.locator('canvas')
    // A mitad de la línea abierta (hacia el 7) y de la cortada (hacia el 11).
    // La cortada es a trazos: se muestrean varios puntos y cuenta el más oscuro.
    const along = [3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7].map((z) => ({ x: 0.7 - (0.7 * z) / 20, z }))
    const points = [await toScreen(canvas, 'top', 10, 0.08, 0), ...(await Promise.all(along.map((p) => toScreen(canvas, 'top', p.x, 0.08, p.z))))]
    const before = await canvasColors(page, canvas, points)

    await page.getByRole('button', { name: 'Análisis' }).click()
    const table = page.getByRole('table')
    const row = (label: string) => table.getByRole('row', { name: new RegExp(label) })
    await expect(row('Líneas de pase')).toContainText('1 / 1 / 1')
    await expect(row('Anchura')).toContainText('32,0 m')
    await expect(row('Profundidad')).toContainText('35,0 m')
    await expect(row('Presión sobre el balón')).toContainText('10,0 m')
    await expect(row('Control del espacio')).toContainText('%')

    await page.getByLabel('Líneas de pase del poseedor').check()
    await page.getByRole('button', { name: /Análisis · 1 capa activa/ }).click()
    await page.waitForTimeout(300)
    const after = await canvasColors(page, canvas, points)
    const brightness = (c: number[]) => c[0]! + c[1]! + c[2]!
    // Abierta: trazo claro sobre el césped. Cortada: trazo oscuro.
    expect(brightness(after[0]!)).toBeGreaterThan(brightness(before[0]!) + 120)
    const darkest = Math.min(...after.slice(1).map((c, i) => brightness(c) - brightness(before[i + 1]!)))
    // Cada muestra promedia 5×5 px y los huecos del trazo la diluyen; sin línea el cambio es ~0.
    expect(darkest).toBeLessThan(-30)
    expect(errors).toEqual([])
  })
})
