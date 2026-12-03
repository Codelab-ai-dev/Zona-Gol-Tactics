import { DEFAULT_PITCH } from '@zgt/simulation-core'
import { describe, expect, it } from 'vitest'
import { GOAL, MARKINGS } from './dimensions.ts'
import { arcPoint, goals, pitchMarkings, type Arc, type Marking, type Spot, type Strip } from './geometry.ts'

const strips = (m: Marking[]) => m.filter((x): x is Strip => x.kind === 'strip')
const arcs = (m: Marking[]) => m.filter((x): x is Arc => x.kind === 'arc')
const spots = (m: Marking[]) => m.filter((x): x is Spot => x.kind === 'spot')
const LW = MARKINGS.lineWidth

describe('pitchMarkings (105 x 68 por defecto)', () => {
  const markings = pitchMarkings(DEFAULT_PITCH)

  it('el perímetro exterior de las líneas mide exactamente 105 x 68', () => {
    const s = strips(markings)
    expect(Math.min(...s.map((x) => x.minX))).toBe(-52.5)
    expect(Math.max(...s.map((x) => x.maxX))).toBe(52.5)
    expect(Math.min(...s.map((x) => x.minZ))).toBe(-34)
    expect(Math.max(...s.map((x) => x.maxZ))).toBe(34)
  })

  it('todas las líneas tienen 12 cm de ancho', () => {
    for (const s of strips(markings)) {
      expect(Math.min(s.maxX - s.minX, s.maxZ - s.minZ)).toBeCloseTo(LW, 10)
    }
  })

  it('la línea media está centrada en x = 0', () => {
    const halfway = strips(markings).find((s) => s.minX < 0 && s.maxX > 0 && s.maxX - s.minX < 1)
    expect(halfway).toMatchObject({ minX: -LW / 2, maxX: LW / 2, minZ: -34, maxZ: 34 })
  })

  it('las áreas grandes miden 16,5 x 40,32 m hasta el borde exterior de la línea', () => {
    for (const side of [1, -1]) {
      const front = strips(markings).find(
        (s) => s.maxZ - s.minZ === MARKINGS.penaltyArea.width && Math.sign(s.minX) === side && Math.abs(s.maxX - s.minX - LW) < 1e-9,
      )
      expect(front).toBeDefined()
      const outerEdge = side === 1 ? front!.minX : front!.maxX
      expect(52.5 - Math.abs(outerEdge)).toBeCloseTo(16.5, 10)
      expect(front!.maxZ - front!.minZ).toBeCloseTo(40.32, 10)
    }
  })

  it('las áreas chicas miden 5,5 x 18,32 m', () => {
    const fronts = strips(markings).filter((s) => s.maxZ - s.minZ === MARKINGS.goalArea.width)
    expect(fronts).toHaveLength(2)
    for (const f of fronts) {
      const outerEdge = f.minX > 0 ? f.minX : f.maxX
      expect(52.5 - Math.abs(outerEdge)).toBeCloseTo(5.5, 10)
    }
  })

  it('los puntos penales están a 11 m de la línea de meta y hay punto central', () => {
    const xs = spots(markings).map((s) => s.cx).sort((a, b) => a - b)
    expect(xs).toEqual([-41.5, 0, 41.5])
  })

  it('el círculo central tiene 9,15 m de radio y es completo', () => {
    const circle = arcs(markings).find((a) => a.cx === 0 && a.cz === 0)
    expect(circle).toMatchObject({ radius: 9.15, length: 2 * Math.PI })
  })

  it('los arcos del área terminan sobre la línea del área grande y quedan fuera de ella', () => {
    const penaltyArcs = arcs(markings).filter((a) => Math.abs(a.cx) === 41.5)
    expect(penaltyArcs).toHaveLength(2)
    for (const arc of penaltyArcs) {
      const boxEdge = Math.sign(arc.cx) * (52.5 - 16.5)
      for (const angle of [arc.start, arc.start + arc.length]) {
        expect(arcPoint(arc, angle).x).toBeCloseTo(boxEdge, 10)
      }
      const mid = arcPoint(arc, arc.start + arc.length / 2)
      expect(Math.abs(mid.x)).toBeLessThan(Math.abs(boxEdge))
      expect(Math.abs(boxEdge - mid.x)).toBeCloseTo(9.15 - 5.5, 10)
    }
  })

  it('los cuatro arcos de esquina miden 1 m y apuntan hacia dentro', () => {
    const corners = arcs(markings).filter((a) => a.radius === MARKINGS.cornerArcRadius)
    expect(corners).toHaveLength(4)
    for (const c of corners) {
      const mid = arcPoint(c, c.start + c.length / 2)
      expect(Math.abs(mid.x)).toBeLessThan(52.5)
      expect(Math.abs(mid.z)).toBeLessThan(34)
      expect(c.length).toBeCloseTo(Math.PI / 2, 10)
    }
  })

  it('ninguna marca se sale de la cancha', () => {
    for (const s of strips(markings)) {
      expect(s.minX).toBeGreaterThanOrEqual(-52.5)
      expect(s.maxX).toBeLessThanOrEqual(52.5)
      expect(s.minZ).toBeGreaterThanOrEqual(-34)
      expect(s.maxZ).toBeLessThanOrEqual(34)
    }
  })
})

describe('pitchMarkings con otra cancha configurada', () => {
  it('el perímetro sigue a la configuración y las áreas mantienen la medida reglamentaria', () => {
    const markings = pitchMarkings({ length: 100, width: 64 })
    const s = strips(markings)
    expect(Math.max(...s.map((x) => x.maxX))).toBe(50)
    expect(Math.max(...s.map((x) => x.maxZ))).toBe(32)
    expect(spots(markings).map((p) => Math.abs(p.cx)).sort()).toEqual([0, 39, 39])
  })
})

describe('goals', () => {
  const [right, left] = goals(DEFAULT_PITCH)

  it('hay una portería en cada línea de meta', () => {
    expect(right.side).toBe(1)
    expect(left.side).toBe(-1)
    expect(right.postX).toBeCloseTo(52.5 - LW / 2, 10)
    expect(left.postX).toBeCloseTo(-52.5 + LW / 2, 10)
  })

  it('miden 7,32 m entre postes por dentro y 2,44 m de alto', () => {
    for (const g of [right, left]) {
      const inner = g.postZ[1] - g.postZ[0] - GOAL.postDiameter
      expect(inner).toBeCloseTo(7.32, 10)
      expect(g.crossbarY - GOAL.postDiameter / 2).toBeCloseTo(2.44, 10)
      expect(g.postZ[0]).toBeCloseTo(-g.postZ[1], 10)
    }
  })

  it('la red queda fuera de la cancha', () => {
    expect(right.backX).toBeGreaterThan(52.5)
    expect(left.backX).toBeLessThan(-52.5)
  })
})
