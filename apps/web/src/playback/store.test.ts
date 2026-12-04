import { playerAgent } from '@zgt/player-ai'
import { createSimulation, teamScenario, testScenario } from '@zgt/simulation-core'
import { describe, expect, it, vi } from 'vitest'
import { PlaybackStore } from './store.ts'

const DT = 1 / 60
const make = () => new PlaybackStore(createSimulation(testScenario))

describe('PlaybackStore', () => {
  it('las órdenes esperan al siguiente cuadro y se aplican en orden', () => {
    const store = make()
    store.dispatch({ type: 'play' })
    expect(store.getView().status).toBe('paused')
    store.dispatch({ type: 'pause' })
    store.dispatch({ type: 'step' })
    store.dispatch({ type: 'step' })
    store.frame(DT)
    // play → pause → dos pasos: queda en pausa en el tick 2, sin avanzar por el tiempo del cuadro.
    expect(store.getView()).toMatchObject({ status: 'paused', tick: 2 })
  })

  it('avisa a los suscriptores solo cuando cambia lo que muestra el HUD', () => {
    const store = make()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    store.frame(DT)
    expect(listener).not.toHaveBeenCalled()
    store.dispatch({ type: 'play' })
    store.frame(DT / 2)
    expect(listener).toHaveBeenCalledTimes(1)
    store.frame(DT / 4)
    expect(listener).toHaveBeenCalledTimes(1)
    store.frame(DT)
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
    store.frame(DT)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('getView es estable entre cuadros sin cambios (requisito de useSyncExternalStore)', () => {
    const store = make()
    const view = store.getView()
    store.frame(DT)
    expect(store.getView()).toBe(view)
  })

  it('reproduce la jugada hasta el gol: tiempo, marcador y último evento', () => {
    const store = make()
    store.dispatch({ type: 'setSpeed', speed: 4 })
    store.dispatch({ type: 'play' })
    for (let i = 0; i < 300; i++) store.frame(DT)
    const view = store.getView()
    expect(view).toMatchObject({ status: 'paused', finished: true, speed: 4, score: { home: 1, away: 0 } })
    expect(view.lastEvent).toMatchObject({ type: 'goal', team: 'home' })
    expect(view.seconds).toBeCloseTo(view.tick / 60)
  })

  it('reset vuelve al tick 0 y el snapshot dibujado es el inicial', () => {
    const store = make()
    store.dispatch({ type: 'play' })
    for (let i = 0; i < 30; i++) store.frame(DT)
    store.dispatch({ type: 'reset' })
    store.frame(DT)
    expect(store.getView()).toMatchObject({ tick: 0, score: { home: 0, away: 0 }, lastEvent: null })
    expect(store.renderSnapshot()).toEqual(createSimulation(testScenario).initial)
  })

  it('load cambia de simulación: tick 0, en pausa, misma velocidad y sin órdenes viejas', () => {
    const store = make()
    const listener = vi.fn()
    store.subscribe(listener)
    store.dispatch({ type: 'setSpeed', speed: 2 })
    store.dispatch({ type: 'play' })
    for (let i = 0; i < 10; i++) store.frame(DT)
    store.dispatch({ type: 'play' })
    const other = createSimulation({ ...testScenario, name: 'otra' })
    store.load(other)
    expect(listener).toHaveBeenCalled()
    store.frame(DT)
    expect(store.getView()).toMatchObject({ tick: 0, status: 'paused', speed: 2 })
    expect(store.renderSnapshot()).toBe(other.initial)
  })

  it('con agentes, la vista incluye la fase de cada equipo; sin agentes, no', () => {
    expect(make().getView().phases).toBeNull()
    const store = new PlaybackStore(createSimulation(teamScenario, { agents: playerAgent }))
    expect(store.getView().phases).toEqual({ home: 'attack', away: 'defend' })
  })
})
