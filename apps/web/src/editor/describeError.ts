import type { Scenario } from '@zgt/shared-types'
import { playerAppearance } from '../players/appearance.ts'

/**
 * Traduce la ruta técnica de un error de validación ("players[0].path[1].time: …") a algo
 * que entiende quien edita ("Local 9 · punto 2 · tiempo: …").
 */
export function describeError(error: string, s: Scenario): string {
  const sep = error.indexOf(': ')
  if (sep < 0) return error
  const path = error.slice(0, sep)
  const message = error.slice(sep + 2)
  const parts: string[] = []
  const re = /([a-zA-Z]+)(?:\[(\d+)\])?/g
  for (const m of path.matchAll(re)) {
    const [, key, index] = m
    const i = index === undefined ? -1 : Number(index)
    switch (key) {
      case 'players': {
        const p = s.players[i]
        parts.push(p ? playerAppearance(p).label : `jugador ${i + 1}`)
        break
      }
      case 'path':
        parts.push(i >= 0 ? `punto ${i + 1}` : 'ruta')
        break
      case 'passes':
        parts.push(i >= 0 ? `pase ${i + 1}` : 'pases')
        break
      default:
        parts.push(FIELD_NAMES[key!] ?? key!)
    }
  }
  return `${parts.join(' · ')}: ${message}`
}

const FIELD_NAMES: Record<string, string> = {
  ball: 'balón',
  position: 'posición',
  velocity: 'velocidad',
  owner: 'dueño',
  controller: 'control',
  time: 'tiempo',
  speed: 'velocidad',
  to: 'destino',
  target: 'punto',
  number: 'dorsal',
  pitch: 'campo',
}

/** Errores que tocan un campo concreto: el propio campo o el elemento que lo contiene. */
export function errorsAt(errors: readonly string[], ...paths: string[]): string[] {
  return errors.filter((e) => {
    const field = e.slice(0, e.indexOf(': '))
    return paths.includes(field)
  })
}
