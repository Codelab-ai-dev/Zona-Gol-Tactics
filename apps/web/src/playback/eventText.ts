import type { PlayerBase, SimulationEvent } from '@zgt/shared-types'
import { KITS } from '../players/appearance.ts'

/** Texto breve del evento para el HUD, con dorsales en vez de ids. */
export function eventText(event: SimulationEvent | null, players: readonly PlayerBase[]): string {
  if (!event) return ''
  const name = (id: string | null) => {
    const p = id === null ? undefined : players.find((q) => q.id === id)
    return p ? `${p.number}` : '?'
  }
  switch (event.type) {
    case 'pass':
      if (event.to === null) return event.from === null ? 'Disparo' : `Disparo de ${name(event.from)}`
      return event.from === null ? `Pase a ${name(event.to)}` : `Pase de ${name(event.from)} a ${name(event.to)}`
    case 'reception':
      return `Controla ${name(event.player)}`
    case 'interception':
      return `Intercepta ${name(event.player)}`
    case 'tackle':
      return `${name(event.player)} roba el balón a ${name(event.from)}`
    case 'goal':
      return `¡Gol! (${KITS[event.team].label})`
    case 'out':
      return event.line === 'touch' ? 'Fuera de banda' : 'Fuera de fondo'
  }
}
