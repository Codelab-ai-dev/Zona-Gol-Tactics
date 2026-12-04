import type { AgentState, PlayerBase } from '@zgt/shared-types'

/** Qué está haciendo un agente, en pocas palabras y con dorsales. */
export function agentText(agent: AgentState, players: readonly PlayerBase[]): string {
  const number = (id: string | null) => players.find((p) => p.id === id)?.number ?? '?'
  switch (agent.action) {
    case 'idle':
      return 'espera'
    case 'hold':
      return 'protege el balón'
    case 'dribble':
      return 'conduce'
    case 'pass':
      return agent.targetPlayer ? `pasa a ${number(agent.targetPlayer)}` : 'despeja'
    case 'shoot':
      return 'tira'
    case 'support':
      return 'se ofrece'
    case 'press':
      return agent.targetPlayer ? `presiona a ${number(agent.targetPlayer)}` : 'presiona'
    case 'mark':
      return `marca a ${number(agent.targetPlayer)}`
    case 'screen':
      return `corta el pase a ${number(agent.targetPlayer)}`
    case 'shape':
      return 'en su puesto'
    case 'chase':
      return 'va al balón'
    case 'guard':
      return 'protege la portería'
  }
}
