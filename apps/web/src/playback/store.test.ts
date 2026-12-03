import { createSimulation, testScenario } from '@zgt/simulation-core'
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

  it('muestra tiempo en segundos y el final del guion', () => {
    const store = make()
    store.dispatch({ type: 'setSpeed', speed: 4 })
    store.dispatch({ type: 'play' })
    for (let i = 0; i < 200; i++) store.frame(DT)
    expect(store.getView()).toMatchObject({ status: 'paused', tick: 360, finished: true, speed: 4 })
    expect(store.getView().seconds).toBeCloseTo(6)
    expect(store.getView().endSeconds).toBeCloseTo(6)
  })

  it('reset vuelve al tick 0 y el snapshot dibujado es el inicial', () => {
    const store = make()
    store.dispatch({ type: 'play' })
    for (let i = 0; i < 30; i++) store.frame(DT)
    store.dispatch({ type: 'reset' })
    store.frame(DT)
    expect(store.getView().tick).toBe(0)
    expect(store.renderSnapshot()).toEqual(createSimulation(testScenario).initial)
  })
})
