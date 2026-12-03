import type { PitchConfig } from '@zgt/shared-types'

/** Cancha por defecto: 105 x 68 m (tamaño recomendado por FIFA para partidos internacionales). */
export const DEFAULT_PITCH: PitchConfig = Object.freeze({ length: 105, width: 68 })

/**
 * Rangos de las Reglas de Juego de la IFAB para fútbol 11. Las marcas reglamentarias
 * (áreas de 40,32 m, círculo de 9,15 m) solo caben sin solaparse dentro de estos rangos;
 * las canchas reducidas quedan para un esquema de escenario posterior.
 */
export const PITCH_LIMITS = Object.freeze({
  length: Object.freeze({ min: 90, max: 120 }),
  width: Object.freeze({ min: 45, max: 90 }),
})

/** Errores de dimensiones de cancha; lista vacía si es válida. */
export function pitchErrors(pitch: { length: unknown; width: unknown }): string[] {
  const errors: string[] = []
  for (const key of ['length', 'width'] as const) {
    const value = pitch[key]
    const { min, max } = PITCH_LIMITS[key]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
      errors.push(`pitch.${key}: debe estar entre ${min} y ${max} m`)
    }
  }
  if (errors.length === 0 && (pitch.length as number) <= (pitch.width as number)) {
    errors.push('pitch: el largo debe ser mayor que el ancho')
  }
  return errors
}

/** Portería reglamentaria (IFAB, Regla 1), en metros: medidas interiores. */
export const GOAL_SIZE = Object.freeze({ width: 7.32, height: 2.44 })
