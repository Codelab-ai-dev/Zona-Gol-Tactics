import type { AgentAction, AgentState } from '@zgt/shared-types'
import { describe, expect, it } from 'vitest'
import { agentText } from './agentText.ts'

const players = [
  { id: 'h9', team: 'home' as const, number: 9, role: 'outfield' as const, position: { x: 0, y: 0, z: 0 } },
  { id: 'a4', team: 'away' as const, number: 4, role: 'outfield' as const, position: { x: 0, y: 0, z: 0 } },
]
const state = (action: AgentAction, targetPlayer: string | null = null): AgentState => ({ id: 'a4', action, targetPlayer, targetPoint: null, utility: 0.5, decidedAt: 1 })

describe('agentText', () => {
  it('describe cada acción con dorsales', () => {
    expect(agentText(state('press', 'h9'), players)).toBe('presiona a 9')
    expect(agentText(state('mark', 'h9'), players)).toBe('marca a 9')
    expect(agentText(state('pass', 'h9'), players)).toBe('pasa a 9')
    expect(agentText(state('pass'), players)).toBe('despeja')
    expect(agentText(state('chase'), players)).toBe('va al balón')
    expect(agentText(state('screen', 'h9'), players)).toBe('corta el pase a 9')
    expect(agentText(state('shape'), players)).toBe('en su puesto')
    expect(agentText(state('mark', 'nadie'), players)).toBe('marca a ?')
  })

  it('tiene texto para todas las acciones', () => {
    const all: AgentAction[] = ['idle', 'hold', 'dribble', 'pass', 'shoot', 'support', 'press', 'screen', 'mark', 'shape', 'chase', 'guard']
    for (const a of all) expect(agentText(state(a), players)).not.toBe('')
  })
})
