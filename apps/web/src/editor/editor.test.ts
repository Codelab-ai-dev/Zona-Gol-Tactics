import type { Scenario } from '@zgt/shared-types'
import { testScenario, validateScenario } from '@zgt/simulation-core'
import { describe, expect, it } from 'vitest'
import { describeError, errorsAt } from './describeError.ts'
import { createHistory, historyReducer, MAX_HISTORY } from './history.ts'
import {
  addKeyframe,
  addPass,
  moveBall,
  movePlayerStart,
  removeKeyframe,
  removePass,
  setBallOwner,
  setController,
  setKeyframe,
  setPass,
} from './operations.ts'

const s = testScenario
const player = (sc: Scenario, id: string) => sc.players.find((p) => p.id === id)!
const valid = (sc: Scenario) => validateScenario(sc).ok

describe('operaciones del editor', () => {
  it('mover a un jugador redondea a 0,1 m y no toca el original', () => {
    const next = movePlayerStart(s, 'home-7', 18.04, -11.96)
    expect(player(next, 'home-7').position).toEqual({ x: 18, y: 0, z: -12 })
    expect(movePlayerStart(s, 'home-7', 25.37, -3.21).players.find((p) => p.id === 'home-7')!.position).toMatchObject({ x: 25.4, z: -3.2 })
    expect(player(s, 'home-7').position).toEqual({ x: 18, y: 0, z: -12 })
  })

  it('mover al dueño del balón arrastra el balón con él', () => {
    const next = movePlayerStart(s, 'home-9', 10, 5)
    expect(next.ball.position).toMatchObject({ x: 10.7, z: 5 })
    expect(movePlayerStart(s, 'home-7', 0, 0).ball).toBe(s.ball)
  })

  it('las posiciones se mantienen dentro del campo (más el margen de los guiones)', () => {
    expect(player(movePlayerStart(s, 'home-7', 500, -500), 'home-7').position).toMatchObject({ x: 57.5, z: -39 })
    expect(moveBall(s, 500, 0).ball.position.x).toBe(52.5)
  })

  it('añadir, editar y quitar puntos de ruta', () => {
    let next = addKeyframe(s, 'home-9')
    const path = player(next, 'home-9').path!
    expect(path).toHaveLength(3)
    expect(path[2]).toEqual({ time: 7, x: 36, z: -3 })
    next = setKeyframe(next, 'home-9', 2, { x: 40.06, time: 6.04 })
    expect(player(next, 'home-9').path![2]).toEqual({ time: 6, x: 40.1, z: -3 })
    expect(valid(next)).toBe(true)
    next = removeKeyframe(removeKeyframe(removeKeyframe(next, 'home-9', 0), 'home-9', 0), 'home-9', 0)
    expect(player(next, 'home-9').path).toBeUndefined()
    expect('path' in player(next, 'home-9')).toBe(false)
  })

  it('un jugador sin ruta empieza la suya desde su posición', () => {
    const still = removeKeyframe(removeKeyframe(s, 'away-1', 0), 'away-1', 0)
    expect(player(addKeyframe(still, 'away-1'), 'away-1').path).toEqual([{ time: 2, x: 51, z: 0 }])
  })

  it('dar el balón y dejarlo suelto', () => {
    const loose = setBallOwner(s, null)
    expect('owner' in loose.ball).toBe(false)
    const given = setBallOwner(loose, 'home-7')
    expect(given.ball).toMatchObject({ owner: 'home-7', position: { x: 18.7, z: -12 } })
    expect(valid(given)).toBe(true)
  })

  it('añadir, editar y quitar pases', () => {
    let next = addPass(s)
    expect(next.passes).toHaveLength(4)
    // Después del tiro (pase al vacío), propone un compañero del último que tuvo un destino.
    expect(next.passes![3]).toMatchObject({ time: 8.3, speed: 15 })
    next = setPass(next, 3, { destination: { target: { x: 30.04, z: 99 } }, speed: 12.34 })
    expect(next.passes![3]).toEqual({ time: 8.3, speed: 12.3, target: { x: 30, z: 39 } })
    next = setPass(next, 3, { destination: { to: 'home-9' } })
    expect(next.passes![3]).toEqual({ time: 8.3, speed: 12.3, to: 'home-9' })
    expect(valid(next)).toBe(true)
    for (let i = 0; i < 4; i++) next = removePass(next, 0)
    expect('passes' in next).toBe(false)
  })

  it('pasar a IA quita la ruta; volver al guion lo deja quieto; ambos son válidos', () => {
    const ai = setController(s, 'home-7', 'agent')
    expect(player(ai, 'home-7')).toMatchObject({ controller: 'agent' })
    expect(player(ai, 'home-7').path).toBeUndefined()
    expect(valid(ai)).toBe(true)
    const back = setController(ai, 'home-7', 'script')
    expect('controller' in player(back, 'home-7')).toBe(false)
    expect(player(back, 'home-7').path).toBeUndefined()
    expect(valid(back)).toBe(true)
    // Elegir el control que ya tiene no cambia nada.
    expect(setController(s, 'home-7', 'script')).toEqual(s)
  })

  it('ids inexistentes o índices fuera de rango no cambian nada', () => {
    expect(movePlayerStart(s, 'nadie', 0, 0)).toBe(s)
    expect(setKeyframe(s, 'home-9', 9, { x: 0 })).toBe(s)
    expect(removePass(s, 9)).toBe(s)
    expect(setBallOwner(s, 'nadie')).toBe(s)
  })
})

describe('describeError', () => {
  it('traduce rutas técnicas a nombres de la escena', () => {
    expect(describeError('players[0].path[1].time: debe ser mayor que 2 s', s)).toBe('Local 9 · punto 2 · tiempo: debe ser mayor que 2 s')
    expect(describeError('passes[2].speed: entre 3 y 35 m/s', s)).toBe('pase 3 · velocidad: entre 3 y 35 m/s')
    expect(describeError('ball.owner: debe ser el id de un jugador', s)).toBe('balón · dueño: debe ser el id de un jugador')
    expect(describeError('sin ruta', s)).toBe('sin ruta')
  })

  it('errorsAt filtra por campo exacto', () => {
    const errors = ['players[0].path[1].time: a', 'players[0].path[1]: b', 'players[0].path[10]: c']
    expect(errorsAt(errors, 'players[0].path[1]', 'players[0].path[1].time')).toEqual(errors.slice(0, 2))
  })
})

describe('historial', () => {
  const inc = (checkpoint = true) => ({ type: 'apply' as const, update: (n: number) => n + 1, checkpoint })

  it('deshacer y rehacer', () => {
    let h = createHistory(0)
    h = historyReducer(historyReducer(h, inc()), inc())
    expect(h.present).toBe(2)
    h = historyReducer(h, { type: 'undo' })
    expect(h.present).toBe(1)
    h = historyReducer(h, { type: 'redo' })
    expect(h.present).toBe(2)
    expect(historyReducer(h, { type: 'redo' })).toBe(h)
  })

  it('un arrastre es un solo paso: solo el primer cambio crea punto de control', () => {
    let h = historyReducer(createHistory(0), inc(true))
    for (let i = 0; i < 10; i++) h = historyReducer(h, inc(false))
    expect(h.present).toBe(11)
    expect(historyReducer(h, { type: 'undo' }).present).toBe(0)
  })

  it('un cambio nuevo descarta lo rehacible y el historial tiene tope', () => {
    let h = historyReducer(historyReducer(createHistory(0), inc()), { type: 'undo' })
    h = historyReducer(h, inc())
    expect(h.future).toEqual([])
    for (let i = 0; i < MAX_HISTORY + 20; i++) h = historyReducer(h, inc())
    expect(h.past).toHaveLength(MAX_HISTORY)
  })

  it('un cambio que no cambia nada no crea paso', () => {
    const h = createHistory(0)
    expect(historyReducer(h, { type: 'apply', update: (n) => n, checkpoint: true })).toBe(h)
  })
})
