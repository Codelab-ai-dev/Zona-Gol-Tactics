import type { Scenario } from '@zgt/shared-types'
import { validateScenario, type ValidationResult } from './validation.ts'

/** Tamaño máximo de un archivo de escenario. Un 3v2 con guiones ocupa unos pocos KB. */
export const MAX_SCENARIO_BYTES = 1_000_000

/**
 * Lee un escenario desde el texto de un archivo JSON. Nunca lanza: los errores de sintaxis,
 * tamaño, versión o contenido vuelven como lista para mostrarlos en la UI.
 */
export function parseScenarioJson(text: string): ValidationResult {
  // Longitud en unidades UTF-16: cota inferior suficiente para rechazar archivos absurdos.
  if (text.length > MAX_SCENARIO_BYTES) {
    return { ok: false, errors: [`el archivo es demasiado grande (máximo ${MAX_SCENARIO_BYTES / 1_000_000} MB)`] }
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (e) {
    return { ok: false, errors: [`JSON no válido: ${e instanceof Error ? e.message : String(e)}`] }
  }
  return validateScenario(data)
}

/** JSON canónico del escenario (normalizado, 2 espacios, salto de línea final). */
export function serializeScenario(scenario: Scenario): string {
  const result = validateScenario(scenario)
  if (!result.ok) throw new Error(`no se puede exportar un escenario inválido: ${result.errors.join('; ')}`)
  return `${JSON.stringify(result.scenario, null, 2)}\n`
}
