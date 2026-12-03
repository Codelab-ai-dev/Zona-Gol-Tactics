import type { Scenario, ScenarioPlayer, ScriptedPass, WorldSnapshot } from '@zgt/shared-types'
import { describe, expect, it } from 'vitest'
import { testScenario } from './fixtures.ts'
import {
  advance,
  applyCommand,
  BALL_RADIUS,
  ballSettled,
  createPlayback,
  createRng,
  createSimulation,
  DRIBBLE_DISTANCE,
  GOAL_SIZE,
  interpolateSnapshots,
  MAX_PASS_SPEED,
  nextSpeed,
  RECEIVE_RADIUS,
  rollDistance,
  step,
  STOP_SPEED,
  ticksToCover,
  validateScenario,
} from './index.ts'

const DT = 1 / 60
const zero = { x: 0, y: 0, z: 0 }

function player(id: string, team: 'home' | 'away', number: number, x: number, z: number, path?: ScenarioPlayer['path']): ScenarioPlayer {
  return { id, team, number, role: 'outfield', position: { x, y: 0, z }, ...(path ? { path } : {}) }
}

/** Escenario mínimo: un jugador de cada equipo lejos de la acción y el balón suelto. */
function scenario(opts: {
  ball?: { x: number; z: number; vx?: number; vz?: number; owner?: string }
  players?: ScenarioPlayer[]
  passes?: ScriptedPass[]
}): Scenario {
  const b = opts.ball ?? { x: 0, z: 0 }
  const s: Scenario = {
    ...testScenario,
    players: opts.players ?? [player('h', 'home', 2, -40, 30), player('a', 'away', 3, -40, -30)],
    ball: {
      position: { x: b.x, y: BALL_RADIUS, z: b.z },
      velocity: { x: b.vx ?? 0, y: 0, z: b.vz ?? 0 },
      ...(b.owner ? { owner: b.owner } : {}),
    },
    ...(opts.passes ? { passes: opts.passes } : { passes: [] }),
  }
  const v = validateScenario(s)
  if (!v.ok) throw new Error(`escenario de prueba inválido: ${v.errors.join('; ')}`)
  return s
}

/** Simula hasta que el balón se asienta (o el máximo) y devuelve todos los snapshots. */
function run(s: Scenario, maxTicks = 3000): WorldSnapshot[] {
  const sim = createSimulation(s)
  const out = [sim.initial]
  let cur = sim.initial
  while (cur.tick < maxTicks) {
    cur = step(sim, cur)
    out.push(cur)
    if (cur.tick >= sim.endTick && ballSettled(sim, cur)) break
  }
  return out
}
const last = <T>(xs: T[]) => xs[xs.length - 1]!
const at = (s: WorldSnapshot, id: string) => s.players.find((p) => p.id === id)!.position

describe('rozamiento', () => {
  it('la rapidez baja en cada tick, nunca es negativa y acaba en 0 exacto', () => {
    let s = MAX_PASS_SPEED
    let ticks = 0
    while (s > 0) {
      const next = nextSpeed(s, DT)
      expect(next).toBeLessThan(s)
      expect(next).toBeGreaterThanOrEqual(0)
      s = next
      ticks++
    }
    expect(s).toBe(0)
    expect(ticks).toBeLessThan(40 * 60)
    expect(nextSpeed(STOP_SPEED, DT)).toBe(0)
    expect(nextSpeed(0, DT)).toBe(0)
    expect(nextSpeed(Number.NaN, DT)).toBe(0)
  })

  it('un pase raso a 10 m/s recorre unos 30 m; más rápido, más lejos', () => {
    expect(rollDistance(10, DT)).toBeGreaterThan(25)
    expect(rollDistance(10, DT)).toBeLessThan(35)
    expect(rollDistance(20, DT)).toBeGreaterThan(rollDistance(10, DT))
  })

  it('ticksToCover coincide con el alcance: null si el balón no llega', () => {
    const reach = rollDistance(8, DT)
    expect(ticksToCover(reach - 0.5, 8, DT)).not.toBeNull()
    expect(ticksToCover(reach + 0.5, 8, DT)).toBeNull()
    expect(ticksToCover(0, 8, DT)).toBe(1)
  })
})

describe('pase y parada', () => {
  it('un pase a un punto sale en la dirección pedida y se detiene donde marca el rozamiento', () => {
    const shots = run(scenario({ passes: [{ time: 0.5, target: { x: 30, z: 0 }, speed: 8 }] }))
    const end = last(shots)
    expect(end.ball.velocity).toEqual(zero)
    expect(end.ball.position.z).toBe(0)
    expect(end.ball.position.x).toBeCloseTo(rollDistance(8, DT), 6)
    expect(end.events).toEqual([{ type: 'pass', tick: 30, from: null, to: null }])
  })

  it('una vez parado, el balón no se mueve más', () => {
    const sim = createSimulation(scenario({ ball: { x: 0, z: 0, vx: 3, vz: 4 } }))
    let s = sim.initial
    while (!ballSettled(sim, s)) s = step(sim, s)
    const stopped = s
    for (let i = 0; i < 120; i++) s = step(sim, s)
    expect(s.ball).toBe(stopped.ball)
  })

  it('un balón suelto con velocidad inicial rueda en esa dirección', () => {
    const end = last(run(scenario({ ball: { x: 0, z: 0, vx: 0, vz: 6 } })))
    expect(end.ball.position.x).toBe(0)
    expect(end.ball.position.z).toBeCloseTo(rollDistance(6, DT), 6)
  })

  it('el destinatario quieto controla el pase', () => {
    const snaps = run(
      scenario({
        players: [player('h', 'home', 2, 15, 5), player('a', 'away', 3, -40, -30)],
        passes: [{ time: 0.1, to: 'h', speed: 12 }],
      }),
    )
    const end = last(snaps)
    expect(end.ball.owner).toBe('h')
    expect(end.events.map((e) => e.type)).toEqual(['pass', 'reception'])
    const reception = snaps.find((s) => s.ball.owner === 'h')!
    const d = Math.hypot(reception.ball.position.x - 15, reception.ball.position.z - 5)
    expect(d).toBeLessThanOrEqual(RECEIVE_RADIUS + 1e-9)
  })

  it('el pase se adelanta: el receptor en carrera lo controla en movimiento', () => {
    const runner = player('h', 'home', 2, 10, -15, [{ time: 4, x: 10, z: 20 }]) // ~8,75 m/s
    const snaps = run(scenario({ players: [runner, player('a', 'away', 3, -40, -30)], passes: [{ time: 0.5, to: 'h', speed: 18 }] }))
    const reception = snaps.find((s) => s.events.some((e) => e.type === 'reception'))
    expect(reception).toBeDefined()
    // Lo recibe mientras corre, no después de pararse ni en el punto donde estaba al patear.
    expect(reception!.tick).toBeLessThan(240)
    expect(at(reception!, 'h').z).toBeGreaterThan(-15 + 8.75 * 0.5 + 1)
  })

  it('un pase flojo se queda corto: el balón para y nadie lo controla', () => {
    const end = last(
      run(
        scenario({
          players: [player('h', 'home', 2, 40, 0), player('a', 'away', 3, -40, -30)],
          passes: [{ time: 0.1, to: 'h', speed: 5 }],
        }),
      ),
    )
    expect(end.ball.owner).toBeNull()
    expect(end.ball.receiver).toBe('h')
    expect(end.ball.velocity).toEqual(zero)
    expect(end.ball.position.x).toBeLessThan(40 - RECEIVE_RADIUS)
  })

  it('el destinatario que llega después recoge el balón parado', () => {
    // El pase flojo para hacia x ≈ 11; el receptor llega después y pasa por encima.
    const late = player('h', 'home', 2, 40, 0, [{ time: 3, x: 40, z: 0 }, { time: 8, x: 5, z: 0 }])
    const end = last(run(scenario({ players: [late, player('a', 'away', 3, -40, -30)], passes: [{ time: 0.1, to: 'h', speed: 5 }] })))
    expect(end.ball.owner).toBe('h')
    expect(end.events.map((e) => e.type)).toEqual(['pass', 'reception'])
  })

  it('pasarse a sí mismo no hace nada', () => {
    const s = scenario({
      players: [player('h', 'home', 2, 0, -0.5), player('a', 'away', 3, -40, -30)],
      ball: { x: 0, z: 0, owner: 'h' },
      passes: [{ time: 0.5, to: 'h', speed: 10 }],
    })
    const end = last(run(s, 120))
    expect(end.events).toEqual([])
    expect(end.ball.owner).toBe('h')
  })
})

describe('conducción', () => {
  it('el balón va delante de su dueño mientras corre y a la vista de su ritmo', () => {
    const dribbler = player('h', 'home', 2, -10, 0, [{ time: 4, x: 20, z: 0 }])
    const s = scenario({ players: [dribbler, player('a', 'away', 3, -40, -30)], ball: { x: -9.3, z: 0, owner: 'h' } })
    const snaps = run(s)
    for (const s of snaps.slice(1, 240)) {
      const p = at(s, 'h')
      expect(s.ball.owner).toBe('h')
      expect(s.ball.position.x - p.x).toBeCloseTo(DRIBBLE_DISTANCE, 6)
      expect(s.ball.velocity.x).toBeCloseTo(7.5, 6)
    }
    // Cuando el dueño se para, el balón también.
    expect(step(createSimulation(s), last(snaps)).ball.velocity).toEqual(zero)
  })
})

describe('gol y fuera', () => {
  const shot = (target: { x: number; z: number }, ball = { x: 40, z: 0 }) =>
    last(run(scenario({ ball, passes: [{ time: 0.1, target, speed: 20 }] })))

  it('un tiro entre los postes hacia +X es gol del local; hacia -X, del visitante', () => {
    const home = shot({ x: 55, z: 1 })
    expect(home.score).toEqual({ home: 1, away: 0 })
    expect(home.events.at(-1)).toMatchObject({ type: 'goal', team: 'home' })
    const away = shot({ x: -55, z: -1 }, { x: -40, z: 0 })
    expect(away.score).toEqual({ home: 0, away: 1 })
  })

  it('el balón queda muerto sobre la línea, en el punto exacto del cruce', () => {
    const end = shot({ x: 55, z: 2.5 })
    expect(end.ball.inPlay).toBe(false)
    expect(end.ball.velocity).toEqual(zero)
    expect(end.ball.position.x).toBeCloseTo(52.5 + BALL_RADIUS, 9)
    // Recta de (40, 0) a (55, 2,5): en x = 52,61, z = 2,5 · 12,61 / 15.
    expect(end.ball.position.z).toBeCloseTo((2.5 * (52.5 + BALL_RADIUS - 40)) / 15, 9)
  })

  it('pegado al poste cuenta solo si el balón entero pasa entre los postes', () => {
    const edge = GOAL_SIZE.width / 2 - BALL_RADIUS
    // Apuntamos para que cruce la línea justo dentro y justo fuera del límite.
    const aim = (zAtLine: number) => ({ x: 55, z: (zAtLine * 15) / (52.5 + BALL_RADIUS - 40) })
    expect(shot(aim(edge - 0.01)).events.at(-1)?.type).toBe('goal')
    expect(shot(aim(edge + 0.01)).events.at(-1)).toMatchObject({ type: 'out', line: 'goal' })
  })

  it('fuera de banda y fuera de fondo', () => {
    expect(shot({ x: 55, z: 20 }).events.at(-1)).toMatchObject({ type: 'out', line: 'goal' })
    expect(shot({ x: 40, z: 39 }).events.at(-1)).toMatchObject({ type: 'out', line: 'touch' })
    expect(shot({ x: 40, z: 39 }).ball.position.z).toBeCloseTo(34 + BALL_RADIUS, 9)
  })

  it('con el balón muerto se ignoran los pases siguientes', () => {
    const end = last(
      run(
        scenario({
          ball: { x: 40, z: 0 },
          passes: [
            { time: 0.1, target: { x: 55, z: 0 }, speed: 20 },
            { time: 3, target: { x: 0, z: 0 }, speed: 20 },
          ],
        }),
      ),
    )
    expect(end.events.map((e) => e.type)).toEqual(['pass', 'goal'])
    expect(end.score.home).toBe(1)
  })

  it('el balón que conduce un jugador también cuenta al cruzar la línea', () => {
    const runner = player('h', 'home', 2, 45, 0, [{ time: 2, x: 54, z: 0 }])
    const end = last(run(scenario({ players: [runner, player('a', 'away', 3, -40, -30)], ball: { x: 45.7, z: 0, owner: 'h' } })))
    expect(end.events.at(-1)).toMatchObject({ type: 'goal', team: 'home' })
  })
})

describe('sin NaN', () => {
  const finite = (s: WorldSnapshot) =>
    [s.ball.position, s.ball.velocity, ...s.players.map((p) => p.position)].every(
      (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z),
    ) && Number.isFinite(s.score.home + s.score.away)

  it('300 escenarios aleatorios válidos (con casos degenerados) solo producen números finitos', () => {
    const rng = createRng(2026)
    const r = (min: number, max: number) => min + rng.next() * (max - min)
    let simulated = 0
    for (let n = 0; n < 300; n++) {
      const players = Array.from({ length: 1 + Math.floor(r(0, 6)) }, (_, i) => {
        const x = r(-52, 52)
        const z = r(-33, 33)
        const path = rng.next() < 0.6 ? [{ time: r(0.1, 3), x: x + r(-8, 8), z: z + r(-8, 8) }] : undefined
        return player(`p${i}`, i % 2 ? 'away' : 'home', i + 1, x, z, path)
      })
      const owned = rng.next() < 0.4
      // Casos degenerados: balón encima de un jugador, pases a quien ya está sobre el balón,
      // objetivos en la posición del balón, velocidades extremas.
      const ballAt = rng.next() < 0.3 ? players[0]!.position : { x: r(-52, 52), z: r(-33, 33) }
      const passes: ScriptedPass[] = []
      let t = 0
      for (let k = 0; k < Math.floor(r(0, 5)); k++) {
        t += r(0.05, 2)
        const speed = rng.next() < 0.2 ? (rng.next() < 0.5 ? 3 : MAX_PASS_SPEED) : r(3, MAX_PASS_SPEED)
        passes.push(
          rng.next() < 0.5
            ? { time: t, speed, to: players[Math.floor(r(0, players.length))]!.id }
            : { time: t, speed, target: rng.next() < 0.2 ? { x: ballAt.x, z: ballAt.z } : { x: r(-57, 57), z: r(-39, 39) } },
        )
      }
      const s: Scenario = {
        ...testScenario,
        players,
        ball: { position: { x: ballAt.x, y: BALL_RADIUS, z: ballAt.z }, velocity: owned ? zero : { x: r(-10, 10), y: 0, z: r(-10, 10) }, ...(owned ? { owner: players[0]!.id } : {}) },
        passes,
      }
      if (!validateScenario(s).ok) continue
      simulated++
      const snaps = run(s, 2400)
      for (let i = 0; i < snaps.length; i++) {
        expect(finite(snaps[i]!), `escenario ${n}, tick ${i}`).toBe(true)
        if (i > 0) expect(finite(interpolateSnapshots(snaps[i - 1]!, snaps[i]!, 0.37))).toBe(true)
      }
      // Siempre termina: el rozamiento detiene el balón.
      expect(ballSettled(createSimulation(s), last(snaps))).toBe(true)
    }
    expect(simulated).toBeGreaterThan(200)
  })
})

describe('reset', () => {
  it('tras el gol, reset devuelve exactamente el estado inicial y la jugada se repite igual', () => {
    const sim = createSimulation(testScenario)
    const playThrough = (p: ReturnType<typeof createPlayback>) => {
      p = applyCommand(p, { type: 'play' })
      for (let i = 0; i < 2000 && p.status === 'playing'; i++) p = advance(p, DT)
      return p
    }
    const first = playThrough(createPlayback(sim))
    expect(first.current.score).toEqual({ home: 1, away: 0 })
    const reset = applyCommand(first, { type: 'reset' })
    expect(reset.current).toBe(sim.initial)
    expect(reset.current).toEqual(createSimulation(testScenario).initial)
    expect(reset.current.ball).toMatchObject({ owner: 'home-9', receiver: null, inPlay: true })
    expect(reset.current.score).toEqual({ home: 0, away: 0 })
    expect(reset.current.events).toEqual([])
    const second = playThrough(reset)
    expect(second.current).toEqual(first.current)
  })

  it('la jugada de prueba: 9 → 7 → 11 → gol', () => {
    const end = last(run(testScenario))
    expect(end.events.map((e) => (e.type === 'reception' ? `control ${e.player}` : e.type))).toEqual([
      'pass',
      'control home-7',
      'pass',
      'control home-11',
      'pass',
      'goal',
    ])
  })
})

describe('validación de balón y pases', () => {
  const errorsOf = (patch: Record<string, unknown>) => {
    const r = validateScenario({ ...testScenario, ...patch })
    return r.ok ? [] : r.errors
  }
  const pass = (p: Record<string, unknown>) => ({ passes: [{ time: 1, speed: 10, to: 'home-7', ...p }] })

  it('acepta el escenario de prueba y la ausencia de pases', () => {
    expect(errorsOf({})).toEqual([])
    expect(errorsOf({ passes: undefined })).toEqual([])
  })

  it('el dueño del balón debe existir', () => {
    expect(errorsOf({ ball: { ...testScenario.ball, owner: 'nadie' } })).toEqual(['ball.owner: debe ser el id de un jugador'])
  })

  it('el balón empieza dentro del campo y a una velocidad posible', () => {
    expect(errorsOf({ ball: { position: { x: 53, y: 0.11, z: 0 }, velocity: zero } })).toEqual(['ball.position: debe empezar dentro del campo'])
    expect(errorsOf({ ball: { position: zero, velocity: { x: 40, y: 0, z: 0 } } })).toEqual(['ball.velocity: máximo 35 m/s'])
  })

  it('cada pase tiene destino: un jugador o un punto, no ambos ni ninguno', () => {
    const both = 'passes[0]: indica "to" (jugador) o "target" (punto), uno de los dos'
    expect(errorsOf(pass({ target: { x: 0, z: 0 } }))).toEqual([both])
    expect(errorsOf(pass({ to: undefined }))).toEqual([both])
    expect(errorsOf(pass({ to: 'nadie' }))).toEqual(['passes[0].to: debe ser el id de un jugador'])
    expect(errorsOf(pass({ to: undefined, target: { x: 'a', z: 0 } }))).toEqual(['passes[0].target: se esperaba {x, z} con números finitos'])
    expect(errorsOf(pass({ to: undefined, target: { x: 0, z: 40 } }))).toEqual(['passes[0].target: fuera de la cancha (margen máximo 5 m)'])
  })

  it('velocidad entre 3 y 35 m/s', () => {
    expect(errorsOf(pass({ speed: 2 }))).toEqual(['passes[0].speed: entre 3 y 35 m/s'])
    expect(errorsOf(pass({ speed: 36 }))).toEqual(['passes[0].speed: entre 3 y 35 m/s'])
    expect(errorsOf(pass({ speed: Number.NaN }))).toEqual(['passes[0].speed: entre 3 y 35 m/s'])
  })

  it('tiempos crecientes, separados al menos un tick y dentro del máximo', () => {
    const two = (t1: number, t2: number) => ({
      passes: [
        { time: t1, speed: 10, to: 'home-7' },
        { time: t2, speed: 10, to: 'home-11' },
      ],
    })
    expect(errorsOf(two(0, 1))).toEqual(['passes[0].time: número mayor que 0 s requerido'])
    expect(errorsOf(two(2, 1))).toEqual(['passes[1].time: número mayor que 2 s requerido'])
    expect(errorsOf(two(1, 1.001))).toEqual(['passes[1].time: demasiado cerca del pase anterior (menos de un paso de simulación)'])
    expect(errorsOf(pass({ time: 601 }))).toEqual(['passes[0].time: máximo 600 s'])
    expect(errorsOf({ passes: 'muchos' })).toEqual(['passes: lista requerida'])
  })
})
