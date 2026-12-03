import type { WorldSnapshot } from '@zgt/shared-types'
import { describe, expect, it } from 'vitest'
import { testScenario } from './fixtures.ts'
import {
  advance,
  applyCommand,
  createPlayback,
  createRng,
  createSimulation,
  isFinished,
  MAX_SPEED,
  MAX_STEPS_PER_FRAME,
  MIN_SPEED,
  renderSnapshot,
  step,
  type Playback,
  type PlaybackCommand,
} from './index.ts'

const sim = createSimulation(testScenario)
const DT = 1 / 60
const fresh = () => createPlayback(sim)
const play = (p: Playback) => applyCommand(p, { type: 'play' })
const frames = (p: Playback, n: number, dt = DT) => {
  for (let i = 0; i < n; i++) p = advance(p, dt)
  return p
}
/** Snapshot que produce el núcleo tras n ticks, sin reproductor de por medio. */
const atTick = (n: number) => {
  let s: WorldSnapshot = sim.initial
  for (let i = 0; i < n; i++) s = step(sim, s)
  return s
}

describe('reproducción: pausa', () => {
  it('empieza en pausa en el tick 0 y en pausa el tiempo no avanza', () => {
    const p = fresh()
    expect(p.status).toBe('paused')
    expect(frames(p, 100).current.tick).toBe(0)
  })

  it('reproduce a 1 tick por cuadro de 1/60 s', () => {
    const p = frames(play(fresh()), 30)
    expect(p.current.tick).toBe(30)
    expect(p.current).toEqual(atTick(30))
  })

  it('pausar congela el tick y descarta el tiempo pendiente', () => {
    let p = advance(play(fresh()), DT * 2.5)
    expect(p.current.tick).toBe(2)
    p = applyCommand(p, { type: 'pause' })
    expect(p.accumulator).toBe(0)
    expect(frames(p, 50).current.tick).toBe(2)
    // Al reanudar, la fracción descartada no produce un tick extra.
    expect(advance(play(p), DT * 0.5).current.tick).toBe(2)
  })

  it('toggle alterna entre reproducir y pausar', () => {
    const p = applyCommand(fresh(), { type: 'toggle' })
    expect(p.status).toBe('playing')
    expect(applyCommand(p, { type: 'toggle' }).status).toBe('paused')
  })

  it('órdenes redundantes devuelven el mismo estado', () => {
    const p = fresh()
    expect(applyCommand(p, { type: 'pause' })).toBe(p)
    const q = play(p)
    expect(play(q)).toBe(q)
    expect(applyCommand(p, { type: 'setSpeed', speed: 1 })).toBe(p)
  })
})

describe('reproducción: step', () => {
  it('avanza exactamente un tick y queda en pausa', () => {
    const p = applyCommand(fresh(), { type: 'step' })
    expect(p.current.tick).toBe(1)
    expect(p.status).toBe('paused')
    expect(p.current).toEqual(atTick(1))
  })

  it('desde reproducción pausa y avanza un tick', () => {
    const p = applyCommand(frames(play(fresh()), 10), { type: 'step' })
    expect(p.status).toBe('paused')
    expect(p.current.tick).toBe(11)
  })

  it('n pasos equivalen a n ticks reproducidos', () => {
    let p = fresh()
    for (let i = 0; i < 45; i++) p = applyCommand(p, { type: 'step' })
    expect(p.current).toEqual(frames(play(fresh()), 45).current)
  })
})

describe('reproducción: reset', () => {
  it('vuelve al snapshot inicial, en pausa, conservando la velocidad', () => {
    let p = applyCommand(fresh(), { type: 'setSpeed', speed: 2 })
    p = frames(play(p), 90)
    expect(p.current.tick).toBe(180)
    p = applyCommand(p, { type: 'reset' })
    expect(p.current).toBe(sim.initial)
    expect(p.previous).toBe(sim.initial)
    expect(p.status).toBe('paused')
    expect(p.speed).toBe(2)
    expect(p.accumulator).toBe(0)
  })

  it('tras reset se reproduce exactamente lo mismo que la primera vez', () => {
    const first = frames(play(fresh()), 200)
    const again = frames(play(applyCommand(first, { type: 'reset' })), 200)
    expect(again.current).toEqual(first.current)
  })
})

describe('reproducción: velocidad y fin del guion', () => {
  it('la velocidad multiplica los ticks por segundo real', () => {
    expect(frames(play(applyCommand(fresh(), { type: 'setSpeed', speed: 2 })), 30).current.tick).toBe(60)
    expect(frames(play(applyCommand(fresh(), { type: 'setSpeed', speed: 0.5 })), 30).current.tick).toBe(15)
  })

  it('ajusta velocidades fuera de rango e ignora las no numéricas', () => {
    expect(applyCommand(fresh(), { type: 'setSpeed', speed: 100 }).speed).toBe(MAX_SPEED)
    expect(applyCommand(fresh(), { type: 'setSpeed', speed: -1 }).speed).toBe(MIN_SPEED)
    expect(applyCommand(fresh(), { type: 'setSpeed', speed: Number.NaN }).speed).toBe(1)
  })

  it('ignora tiempos de cuadro no válidos', () => {
    const p = play(fresh())
    for (const dt of [0, -1, Number.NaN, Number.NEGATIVE_INFINITY]) expect(advance(p, dt)).toBe(p)
  })

  it('limita la recuperación tras un cuadro muy largo', () => {
    const p = advance(play(applyCommand(fresh(), { type: 'setSpeed', speed: MAX_SPEED })), 10)
    expect(p.current.tick).toBe(MAX_STEPS_PER_FRAME)
    expect(p.accumulator).toBe(0)
  })

  it('se detiene cuando acaba el guion y el balón queda quieto; reproducir de nuevo empieza desde el principio', () => {
    let p = frames(play(fresh()), 1000)
    // El último pase (tiro) sale en endTick; la reproducción sigue hasta que el balón entra.
    expect(p.current.tick).toBeGreaterThan(sim.endTick)
    expect(p.current.ball.inPlay).toBe(false)
    expect(p.current.score).toEqual({ home: 1, away: 0 })
    expect(p.status).toBe('paused')
    expect(isFinished(p)).toBe(true)
    p = advance(play(p), DT)
    expect(p.current.tick).toBe(1)
  })
})

describe('renderSnapshot', () => {
  it('en pausa muestra el tick actual', () => {
    const p = applyCommand(fresh(), { type: 'step' })
    expect(renderSnapshot(p)).toBe(p.current)
  })

  it('reproduciendo interpola entre el tick anterior y el actual', () => {
    const p = advance(play(fresh()), DT * 3.5)
    expect(p.current.tick).toBe(3)
    const x = (s: WorldSnapshot) => s.players.find((q) => q.id === 'home-9')!.position.x
    expect(x(renderSnapshot(p))).toBeCloseTo((x(p.previous) + x(p.current)) / 2)
  })
})

describe('replay determinista (mismo runtime)', () => {
  type Input = { frame: number } | PlaybackCommand

  /** Secuencia de entradas generada con semilla: cuadros irregulares y órdenes intercaladas. */
  function inputs(seed: number, count: number): Input[] {
    const rng = createRng(seed)
    const commands: PlaybackCommand[] = [
      { type: 'pause' },
      { type: 'play' },
      { type: 'step' },
      { type: 'setSpeed', speed: 0.5 },
      { type: 'setSpeed', speed: 3 },
      { type: 'reset' },
    ]
    const list: Input[] = [{ type: 'play' }]
    for (let i = 0; i < count; i++) {
      const r = rng.next()
      if (r < 0.05) list.push(commands[Math.floor(rng.next() * commands.length)]!)
      else if (r < 0.1) list.push({ type: 'play' })
      else list.push({ frame: 0.004 + rng.next() * 0.05 })
    }
    return list
  }

  /** Reproduce las entradas y devuelve todos los snapshots que se mostrarían. */
  function runInputs(list: Input[]) {
    let p = createPlayback(createSimulation(testScenario))
    const shown: WorldSnapshot[] = []
    const ticks: number[] = []
    for (const input of list) {
      p = 'frame' in input ? advance(p, input.frame) : applyCommand(p, input)
      shown.push(renderSnapshot(p))
      ticks.push(p.current.tick)
    }
    return { final: p.current, shown, ticks }
  }

  it('las mismas entradas producen exactamente los mismos snapshots', () => {
    const list = inputs(1234, 3000)
    const a = runInputs(list)
    const b = runInputs(list)
    expect(b.shown).toEqual(a.shown)
    expect(b.final).toEqual(a.final)
    // La secuencia sí ejercita la reproducción: avanza, retrocede (reset) y se mueve.
    expect(Math.max(...a.ticks)).toBeGreaterThan(100)
    expect(a.ticks.some((t, i) => i > 0 && t < a.ticks[i - 1]!)).toBe(true)
  })

  it('el estado en un tick no depende de la velocidad ni de la duración de los cuadros', () => {
    const at144 = frames(play(fresh()), 300, 1 / 144)
    const at30 = frames(play(applyCommand(fresh(), { type: 'setSpeed', speed: 0.5 })), 999, 1 / 30)
    const target = Math.min(at144.current.tick, at30.current.tick)
    expect(target).toBeGreaterThan(0)
    const stepTo = (p: Playback) => {
      let q = applyCommand(p, { type: 'reset' })
      while (q.current.tick < target) q = applyCommand(q, { type: 'step' })
      return q.current
    }
    expect(stepTo(at144)).toEqual(atTick(target))
    expect(stepTo(at30)).toEqual(atTick(target))
    expect(frames(play(fresh()), target).current).toEqual(atTick(target))
  })
})
