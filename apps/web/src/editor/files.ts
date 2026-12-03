import type { Scenario } from '@zgt/shared-types'
import { MAX_SCENARIO_BYTES, parseScenarioJson, serializeScenario, type ValidationResult } from '@zgt/simulation-core'

/** Lee un archivo elegido por el usuario. Nunca lanza: devuelve los errores para mostrarlos. */
export async function readScenarioFile(file: File): Promise<ValidationResult> {
  if (file.size > MAX_SCENARIO_BYTES) {
    return { ok: false, errors: [`el archivo es demasiado grande (máximo ${MAX_SCENARIO_BYTES / 1_000_000} MB)`] }
  }
  try {
    return parseScenarioJson(await file.text())
  } catch (e) {
    return { ok: false, errors: [`no se pudo leer el archivo: ${e instanceof Error ? e.message : String(e)}`] }
  }
}

/** Nombre de archivo seguro a partir del id del escenario. */
export const scenarioFileName = (s: Scenario) => `${s.id.replace(/[^\w.-]+/g, '-') || 'escenario'}.json`

/** Descarga el escenario como JSON canónico. */
export function downloadScenario(s: Scenario) {
  const blob = new Blob([serializeScenario(s)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = scenarioFileName(s)
  document.body.append(a)
  a.click()
  a.remove()
  // Tras el clic el navegador ya tiene el blob; liberarlo después evita fugas.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
