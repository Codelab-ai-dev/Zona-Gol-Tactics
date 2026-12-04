import type { TeamPhase } from '@zgt/player-ai'

/** Fase de un equipo en palabras, para el HUD. */
export const PHASE_TEXT: Record<TeamPhase, string> = {
  attack: 'ataque',
  counter: 'contraataque',
  defend: 'defensa',
  counterpress: 'contrapresión',
  loose: 'balón dividido',
  dead: 'balón parado',
}
