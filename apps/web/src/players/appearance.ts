import type { PlayerState, TeamId } from '@zgt/shared-types'
import { readableTextColor } from './color.ts'

/** Forma del distintivo con el dorsal: identifica al equipo sin depender del color. */
export type BadgeShape = 'circle' | 'diamond'

export interface TeamKit {
  readonly label: string
  readonly shirt: string
  readonly shorts: string
  readonly goalkeeperShirt: string
  readonly badge: BadgeShape
}

/**
 * Equipaciones originales. La paleta se eligió para que camisetas y porteros se distingan
 * entre sí y del césped también con protanopía, deuteranopía y tritanopía (ver appearance.test.ts).
 * El rojo quedó descartado: sobre césped verde casi desaparece con protanopía.
 */
export const KITS: Readonly<Record<TeamId, TeamKit>> = Object.freeze({
  home: Object.freeze({ label: 'Local', shirt: '#1d4ed8', shorts: '#f8fafc', goalkeeperShirt: '#f472b6', badge: 'circle' }),
  away: Object.freeze({ label: 'Visitante', shirt: '#fbbf24', shorts: '#1e293b', goalkeeperShirt: '#111827', badge: 'diamond' }),
})

export interface PlayerAppearance {
  readonly shirt: string
  readonly shorts: string
  /** Fondo del distintivo del dorsal: el color de la camiseta. */
  readonly badgeColor: string
  readonly numberColor: string
  readonly badge: BadgeShape
  readonly number: number
  /** Texto accesible, p. ej. "Visitante 1 (portero)". */
  readonly label: string
}

/**
 * Aspecto de un jugador. Depende solo de su equipo, rol y dorsal, nunca del orden en el
 * snapshot, así que el mismo jugador se ve igual en cada tick.
 */
export function playerAppearance(player: Pick<PlayerState, 'team' | 'role' | 'number'>): PlayerAppearance {
  const kit = KITS[player.team]
  const shirt = player.role === 'goalkeeper' ? kit.goalkeeperShirt : kit.shirt
  return {
    shirt,
    shorts: kit.shorts,
    badgeColor: shirt,
    numberColor: readableTextColor(shirt),
    badge: kit.badge,
    number: player.number,
    label: `${kit.label} ${player.number}${player.role === 'goalkeeper' ? ' (portero)' : ''}`,
  }
}

/** Clave de la textura del distintivo: jugadores con el mismo aspecto la comparten. */
export const badgeKey = (a: PlayerAppearance) => `${a.badge}:${a.badgeColor}:${a.numberColor}:${a.number}`

/** Medidas del maniquí, en metros. La altura total coincide con la del jugador (1,8 m). */
export const BODY = Object.freeze({
  height: 1.8,
  legLength: 0.82,
  legRadius: 0.09,
  legSpacing: 0.22,
  torsoRadius: 0.22,
  torsoBottom: 0.78,
  torsoTop: 1.58,
  headRadius: 0.11,
  /** Anillo de suelo en el color de la camiseta: identifica al equipo desde la vista cenital. */
  ringInner: 0.5,
  ringOuter: 0.65,
  /** El distintivo flota sobre la cabeza. */
  badgeHeight: 2.35,
})
