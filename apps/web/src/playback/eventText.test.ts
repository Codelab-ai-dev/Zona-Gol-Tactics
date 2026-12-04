import { describe, expect, it } from 'vitest'
import { loadTestScene } from '../loadScenario.ts'
import { eventText } from './eventText.ts'

const scene = loadTestScene()
if (!scene.ok) throw new Error('la escena de prueba debe cargar')
const players = scene.simulation.initial.players

describe('eventText', () => {
  it('usa dorsales y distingue pase, disparo, control, gol y fuera', () => {
    expect(eventText(null, players)).toBe('')
    expect(eventText({ type: 'pass', tick: 1, from: 'home-9', to: 'home-7' }, players)).toBe('Pase de 9 a 7')
    expect(eventText({ type: 'pass', tick: 1, from: null, to: 'home-7' }, players)).toBe('Pase a 7')
    expect(eventText({ type: 'pass', tick: 1, from: 'home-11', to: null }, players)).toBe('Disparo de 11')
    expect(eventText({ type: 'reception', tick: 1, player: 'away-1' }, players)).toBe('Controla 1')
    expect(eventText({ type: 'goal', tick: 1, team: 'home' }, players)).toBe('¡Gol! (Local)')
    expect(eventText({ type: 'out', tick: 1, line: 'touch' }, players)).toBe('Fuera de banda')
    expect(eventText({ type: 'out', tick: 1, line: 'goal' }, players)).toBe('Fuera de fondo')
    expect(eventText({ type: 'interception', tick: 1, player: 'away-4' }, players)).toBe('Intercepta 4')
    expect(eventText({ type: 'tackle', tick: 1, player: 'away-5', from: 'home-9' }, players)).toBe('5 roba el balón a 9')
  })
})
