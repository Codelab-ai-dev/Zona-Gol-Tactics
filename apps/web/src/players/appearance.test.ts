import type { PlayerState } from '@zgt/shared-types'
import { describe, expect, it } from 'vitest'
import { loadTestScene } from '../loadScenario.ts'
import { GRASS, SURROUND } from '../pitch/palette.ts'
import { badgeKey, BODY, KITS, playerAppearance } from './appearance.ts'
import { contrastRatio, deltaE, simulateColorVision, type ColorVision } from './color.ts'

const VISIONS: ColorVision[] = ['normal', 'protanopia', 'deuteranopia', 'tritanopia']
/** ΔE*76 mínimo exigido; ~10 ya se distingue de un vistazo. */
const MIN_DELTA_E = 20

const shirts = {
  'local': KITS.home.shirt,
  'visitante': KITS.away.shirt,
  'portero local': KITS.home.goalkeeperShirt,
  'portero visitante': KITS.away.goalkeeperShirt,
}
const pairs = Object.entries(shirts).flatMap(([a, ca], i, all) => all.slice(i + 1).map(([b, cb]) => [a, ca, b, cb] as const))

const scene = loadTestScene()
if (!scene.ok) throw new Error('la escena de prueba debe cargar')
const players = scene.simulation.initial.players

describe('equipos distinguibles', () => {
  it.each(VISIONS)('las cuatro camisetas se distinguen entre sí (visión %s)', (vision) => {
    for (const [a, ca, b, cb] of pairs) {
      const d = deltaE(simulateColorVision(ca, vision), simulateColorVision(cb, vision))
      expect(d, `${a} vs ${b}`).toBeGreaterThanOrEqual(MIN_DELTA_E)
    }
  })

  it.each(VISIONS)('ninguna camiseta se confunde con el césped (visión %s)', (vision) => {
    for (const [name, shirt] of Object.entries(shirts)) {
      for (const grass of [...GRASS, SURROUND]) {
        const d = deltaE(simulateColorVision(shirt, vision), simulateColorVision(grass, vision))
        expect(d, `${name} vs ${grass}`).toBeGreaterThanOrEqual(MIN_DELTA_E)
      }
    }
  })

  it('cada equipo tiene una forma de distintivo propia, también su portero', () => {
    expect(KITS.home.badge).not.toBe(KITS.away.badge)
    for (const p of players) expect(playerAppearance(p).badge).toBe(KITS[p.team].badge)
  })

  it('los porteros llevan otra camiseta pero conservan el pantalón de su equipo', () => {
    const gk = players.find((p) => p.role === 'goalkeeper')!
    const mate = players.find((p) => p.team === gk.team && p.role === 'outfield')!
    expect(playerAppearance(gk).shirt).not.toBe(playerAppearance(mate).shirt)
    expect(playerAppearance(gk).shorts).toBe(playerAppearance(mate).shorts)
  })

  it('el dorsal se lee sobre su distintivo (contraste WCAG ≥ 4,5)', () => {
    for (const team of ['home', 'away'] as const) {
      for (const role of ['outfield', 'goalkeeper'] as const) {
        const a = playerAppearance({ team, role, number: 10 })
        expect(contrastRatio(a.badgeColor, a.numberColor), `${team} ${role}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('identidad estable', () => {
  it('el aspecto depende del jugador, no de su posición en la lista', () => {
    const byId = (list: readonly PlayerState[]) => Object.fromEntries(list.map((p) => [p.id, playerAppearance(p)]))
    expect(byId([...players].reverse())).toEqual(byId(players))
  })

  it('cada jugador de la escena tiene id y etiqueta únicos y muestra su dorsal', () => {
    const appearances = players.map(playerAppearance)
    expect(new Set(players.map((p) => p.id)).size).toBe(players.length)
    expect(new Set(appearances.map((a) => a.label)).size).toBe(players.length)
    appearances.forEach((a, i) => expect(a.number).toBe(players[i]!.number))
    expect(appearances.map((a) => a.label)).toContain('Visitante 1 (portero)')
  })

  it('jugadores con el mismo aspecto comparten textura; dorsales distintos no', () => {
    const a = playerAppearance({ team: 'home', role: 'outfield', number: 7 })
    expect(badgeKey(a)).toBe(badgeKey(playerAppearance({ team: 'home', role: 'outfield', number: 7 })))
    expect(badgeKey(a)).not.toBe(badgeKey(playerAppearance({ team: 'home', role: 'outfield', number: 9 })))
    expect(badgeKey(a)).not.toBe(badgeKey(playerAppearance({ team: 'away', role: 'outfield', number: 7 })))
  })
})

describe('maniquí', () => {
  it('las piezas encajan y suman la altura del jugador', () => {
    expect(BODY.legLength).toBeLessThanOrEqual(BODY.torsoBottom + BODY.torsoRadius)
    expect(BODY.torsoTop + 2 * BODY.headRadius).toBeCloseTo(BODY.height)
    expect(BODY.badgeHeight).toBeGreaterThan(BODY.height)
    expect(BODY.ringInner).toBeLessThan(BODY.ringOuter)
  })
})
