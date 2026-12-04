import type { PlayerState, Scenario, SimulationEvent, WorldSnapshot } from '@zgt/shared-types'
import { ballSettled, createInitialSnapshot, createSimulation, createRng, INTERCEPT_RADIUS, nextSpeed, step, testScenario, validateScenario } from '@zgt/simulation-core'
import { describe, expect, it } from 'vitest'
import {
  cellAt,
  cellCenter,
  CONTROL_SCALE,
  controlAt,
  controlFixture,
  controlGrid,
  controlProbability,
  controlShare,
  lanePassSpeed,
  lanesFixture,
  laneStatus,
  matchMetrics,
  passCounts,
  passingLane,
  passingLanes,
  REACTION_TIME,
  recoveries,
  RISKY_MARGIN,
  RUN_SPEED,
  teamMetrics,
  timeToReach,
} from './index.ts'

const DT = 1 / 60
const snapshotOf = (s: Scenario): WorldSnapshot => {
  const r = validateScenario(s)
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return createInitialSnapshot(r.scenario)
}
const still = (id: string, team: 'home' | 'away', x: number, z: number, vx = 0, vz = 0): PlayerState => ({
  id,
  team,
  number: 2,
  role: 'outfield',
  position: { x, y: 0, z },
  velocity: { x: vx, y: 0, z: vz },
})

describe('tiempo de llegada', () => {
  it('reacción más carrera en línea recta; durante la reacción sigue su velocidad', () => {
    expect(timeToReach(still('a', 'home', 0, 0), { x: 8, z: 0 })).toBeCloseTo(REACTION_TIME + 8 / RUN_SPEED, 12)
    expect(timeToReach(still('a', 'home', 0, 0), { x: 8, z: 0 }, 2)).toBeCloseTo(REACTION_TIME + 6 / RUN_SPEED, 12)
    expect(timeToReach(still('a', 'home', 0, 0), { x: 0.2, z: 0 }, 1)).toBe(REACTION_TIME)
    // Corriendo hacia el punto llega antes que parado; alejándose, después.
    const toward = timeToReach(still('a', 'home', 0, 0, 5, 0), { x: 20, z: 0 })
    const away = timeToReach(still('a', 'home', 0, 0, -5, 0), { x: 20, z: 0 })
    expect(toward).toBeLessThan(timeToReach(still('a', 'home', 0, 0), { x: 20, z: 0 }))
    expect(away).toBeGreaterThan(timeToReach(still('a', 'home', 0, 0), { x: 20, z: 0 }))
  })
})

describe('líneas de pase (fixture sintético)', () => {
  const s = snapshotOf(lanesFixture)
  const lanes = passingLanes(s, DT)
  const lane = (to: string) => lanes.find((l) => l.to === to)!

  it('una línea por compañero del poseedor, en el orden del snapshot, desde el balón hasta cada uno', () => {
    expect(lanes.map((l) => l.to)).toEqual(['home-7', 'home-11', 'home-8'])
    expect(lanes.every((l) => l.from === 'home-9')).toBe(true)
    expect(lane('home-7')).toMatchObject({ start: { x: 0.7, z: 0 }, end: { x: 20, z: 0 } })
    expect(lane('home-7').distance).toBeCloseTo(19.3, 12)
  })

  it('sin rival cerca: abierta; con un rival en medio: cortada; con uno que llega justo: arriesgada', () => {
    expect(lane('home-7').status).toBe('open')
    expect(lane('home-7').margin).toBeGreaterThan(RISKY_MARGIN)
    expect(lane('home-11')).toMatchObject({ status: 'blocked', interceptor: 'away-4' })
    expect(lane('home-11').margin).toBeLessThan(0)
    expect(lane('home-8')).toMatchObject({ status: 'risky', interceptor: 'away-5' })
    expect(lane('home-8').margin).toBeGreaterThan(0)
    expect(lane('home-8').margin).toBeLessThanOrEqual(RISKY_MARGIN)
  })

  it('el balón tarda lo que dice la física del núcleo', () => {
    const l = lane('home-7')
    expect(l.speed).toBe(lanePassSpeed(l.distance))
    let v = l.speed
    let s = 0
    let ticks = 0
    while (s < l.distance) {
      v = nextSpeed(v, DT)
      s += v * DT
      ticks++
    }
    expect(l.ballTime).toBeCloseTo(ticks * DT, 12)
  })

  it('el margen es el del punto más comprometido del recorrido', () => {
    // Rival a 5 m del centro de una línea de 20 m: su mejor punto es el más cercano a él.
    const from = still('p', 'home', 0, 0)
    const to = still('r', 'home', 20, 0)
    const opp = still('o', 'away', 10, 5)
    const l = passingLane(from, { x: 0, z: 0 }, to, [opp], DT)
    expect(l.margin).toBeLessThan(timeToReach(opp, { x: 10, z: 0 }, INTERCEPT_RADIUS))
    // Más lejos de la línea, más margen.
    const farther = passingLane(from, { x: 0, z: 0 }, to, [still('o', 'away', 10, 12)], DT)
    expect(farther.margin).toBeGreaterThan(l.margin)
    // Sin rivales, margen infinito.
    expect(passingLane(from, { x: 0, z: 0 }, to, [], DT)).toMatchObject({ margin: Infinity, interceptor: null, status: 'open' })
  })

  it('un pase que no llega (se para antes) está cortado', () => {
    expect(laneStatus(5, null)).toBe('blocked')
    expect(laneStatus(0, 1)).toBe('blocked')
    expect(laneStatus(RISKY_MARGIN, 1)).toBe('risky')
    expect(laneStatus(RISKY_MARGIN + 0.01, 1)).toBe('open')
  })

  it('sin poseedor o con el balón muerto no hay líneas', () => {
    expect(passingLanes(snapshotOf(controlFixture), DT)).toEqual([])
    expect(passingLanes({ ...s, ball: { ...s.ball, inPlay: false } }, DT)).toEqual([])
  })

  it('velocidad de pase supuesta: 8 + 0,5·d entre 8 y 25 m/s', () => {
    expect(lanePassSpeed(0)).toBe(8)
    expect(lanePassSpeed(2)).toBe(9)
    expect(lanePassSpeed(20)).toBe(18)
    expect(lanePassSpeed(60)).toBe(25)
  })
})

describe('control del espacio (fixture sintético)', () => {
  const s = snapshotOf(controlFixture)
  const grid = controlGrid(s)

  it('la malla cubre el campo exacto con celdas iguales', () => {
    expect(grid.cols * grid.cellX).toBeCloseTo(105, 9)
    expect(grid.rows * grid.cellZ).toBeCloseTo(68, 9)
    expect(grid.home).toHaveLength(grid.cols * grid.rows)
    expect(cellCenter(grid, 0, 0)).toEqual({ x: -105 / 2 + grid.cellX / 2, z: -34 + grid.cellZ / 2 })
    expect(cellAt(grid, { x: -52.5, z: -34 })).toEqual({ col: 0, row: 0 })
    expect(cellAt(grid, { x: 999, z: 999 })).toEqual({ col: grid.cols - 1, row: grid.rows - 1 })
  })

  it('cada jugador controla su zona y la equidistante es 50 %', () => {
    expect(controlAt(grid, { x: -25, z: -15 })).toBeGreaterThan(0.99)
    expect(controlAt(grid, { x: 25, z: 15 })).toBeLessThan(0.01)
    // El punto más cercano al centro: equidistante de ambos jugadores.
    const center = cellCenter(grid, Math.floor(grid.cols / 2), Math.floor(grid.rows / 2))
    const dHome = Math.hypot(center.x + 25, center.z + 15)
    const dAway = Math.hypot(center.x - 25, center.z - 15)
    expect(controlAt(grid, center)).toBeCloseTo(controlProbability(REACTION_TIME + dHome / RUN_SPEED, REACTION_TIME + dAway / RUN_SPEED), 12)
  })

  it('por simetría central, el reparto total es exactamente 50/50 y cada celda complementa a su opuesta', () => {
    const share = controlShare(grid)
    expect(share.home).toBeCloseTo(0.5, 12)
    expect(share.away).toBeCloseTo(0.5, 12)
    for (let row = 0; row < grid.rows; row++) {
      for (let col = 0; col < grid.cols; col++) {
        const a = grid.home[row * grid.cols + col]!
        const b = grid.home[(grid.rows - 1 - row) * grid.cols + (grid.cols - 1 - col)]!
        expect(a + b).toBeCloseTo(1, 12)
      }
    }
  })

  it('logística: con CONTROL_SCALE de ventaja, ≈ 73 %; sin rivales, todo', () => {
    expect(controlProbability(1, 1 + CONTROL_SCALE)).toBeCloseTo(1 / (1 + Math.exp(-1)), 12)
    expect(controlProbability(1, Infinity)).toBe(1)
    expect(controlProbability(Infinity, 1)).toBe(0)
    expect(controlProbability(Infinity, Infinity)).toBe(0.5)
    const alone = { ...s, players: s.players.filter((p) => p.team === 'home') }
    expect(controlShare(controlGrid(alone)).home).toBe(1)
  })

  it('el reflejo del campo invierte el control: es un modelo sin sesgo de lado', () => {
    const mirrored = { ...s, players: s.players.map((p) => ({ ...p, team: p.team === 'home' ? ('away' as const) : ('home' as const) })) }
    const m = controlGrid(mirrored)
    grid.home.forEach((v, i) => expect(m.home[i]! + v).toBeCloseTo(1, 12))
  })
})

describe('métricas', () => {
  it('forma: anchura, profundidad y altura de la línea en el fixture de líneas', () => {
    const s = snapshotOf(lanesFixture)
    const home = teamMetrics(s, 'home', DT)
    // Jugadores de campo local: (0,0), (20,0), (0,20), (-15,-12).
    expect(home.width).toBe(32)
    expect(home.depth).toBe(35)
    expect(home.lineHeight).toBeCloseTo(52.5 - 15, 12)
    expect(home.lanes).toEqual({ open: 1, risky: 1, blocked: 1 })
    expect(home.pressure).toBeNull()
    const away = teamMetrics(s, 'away', DT)
    expect(away.lanes).toBeNull()
    // El visitante más cercano al 9 es el 4, a (0.5, 10).
    expect(away.pressure).toBeCloseTo(Math.hypot(0.5, 10), 12)
    expect(away.lineHeight).toBeCloseTo(52.5 - 0.5, 12)
  })

  it('con un solo jugador de campo no hay anchura ni profundidad', () => {
    const m = teamMetrics(snapshotOf(controlFixture), 'home', DT)
    expect(m.width).toBeNull()
    expect(m.depth).toBeNull()
    expect(m.control).toBeCloseTo(0.5, 12)
  })

  it('pases y recuperaciones sobre una secuencia de eventos sintética', () => {
    const s = snapshotOf(lanesFixture)
    const events: SimulationEvent[] = [
      { type: 'pass', tick: 1, from: 'home-9', to: 'home-7' },
      { type: 'reception', tick: 20, player: 'home-7' },
      { type: 'pass', tick: 30, from: 'home-7', to: 'home-11' },
      { type: 'interception', tick: 40, player: 'away-4' },
      { type: 'tackle', tick: 90, player: 'home-8', from: 'away-4' },
      { type: 'pass', tick: 100, from: 'home-8', to: null },
      { type: 'pass', tick: 120, from: 'away-5', to: 'away-4' },
      { type: 'reception', tick: 130, player: 'home-9' },
      { type: 'pass', tick: 140, from: 'home-9', to: 'home-7' },
      { type: 'out', tick: 150, line: 'touch' },
    ]
    const e = { ...s, events }
    // Local: 3 pases a compañero (el tiro no cuenta), 1 completado.
    expect(passCounts(e, 'home')).toEqual({ attempted: 3, completed: 1 })
    expect(passCounts(e, 'away')).toEqual({ attempted: 1, completed: 0 })
    // Local: el robo y el control del pase rival. Visitante: la interceptación.
    expect(recoveries(e, 'home')).toBe(2)
    expect(recoveries(e, 'away')).toBe(1)
  })

  it('en la jugada guionizada 3v2: los dos pases a compañero se completan', () => {
    const sim = createSimulation(testScenario)
    let s = sim.initial
    while (!(s.tick >= sim.endTick && ballSettled(sim, s))) s = step(sim, s)
    const m = matchMetrics(s, sim.timestep)
    expect(m.home.passes).toEqual({ attempted: 2, completed: 2 })
    expect(m.home.goals).toBe(1)
    expect(m.home.control + m.away.control).toBeCloseTo(1, 12)
  })

  it('escenarios aleatorios: valores finitos y dentro de rango', () => {
    const rng = createRng(9)
    const r = (a: number, b: number) => a + rng.next() * (b - a)
    for (let n = 0; n < 30; n++) {
      const players = Array.from({ length: 1 + Math.floor(r(0, 12)) }, (_, i) => still(`p${i}`, i % 2 ? 'away' : 'home', r(-52, 52), r(-34, 34), r(-8, 8), r(-8, 8)))
      const owner = players[0]!
      const s: WorldSnapshot = {
        ...snapshotOf(controlFixture),
        players,
        ball: { position: { x: owner.position.x + 0.7, y: 0.11, z: owner.position.z }, velocity: { x: 0, y: 0, z: 0 }, owner: owner.id, receiver: null, lastTouch: null, inPlay: true },
      }
      const grid = controlGrid(s)
      for (const v of grid.home) expect(v >= 0 && v <= 1).toBe(true)
      for (const l of passingLanes(s, DT)) expect(Number.isNaN(l.margin)).toBe(false)
      const m = matchMetrics(s, DT)
      expect(m.home.control + m.away.control).toBeCloseTo(1, 9)
    }
  })

  it('caché por snapshot: mismo objeto la segunda vez, mismo resultado sobre una copia', () => {
    const s = snapshotOf(lanesFixture)
    expect(controlGrid(s)).toBe(controlGrid(s))
    expect(passingLanes(s, DT)).toBe(passingLanes(s, DT))
    expect(controlGrid({ ...s })).toEqual(controlGrid(s))
    expect(passingLanes({ ...s }, DT)).toEqual(passingLanes(s, DT))
  })
})
