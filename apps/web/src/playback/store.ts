import {
  advance,
  applyCommand,
  createPlayback,
  isFinished,
  renderSnapshot,
  type Playback,
  type PlaybackCommand,
  type PlaybackStatus,
  type Simulation,
} from '@zgt/simulation-core'
import { teamPhase, type TeamPhase } from '@zgt/player-ai'
import type { AgentState, Score, SimulationEvent, WorldSnapshot } from '@zgt/shared-types'

/** Lo que muestra el HUD; cambia como mucho una vez por tick. */
export interface PlaybackView {
  readonly status: PlaybackStatus
  readonly tick: number
  readonly seconds: number
  readonly speed: number
  readonly finished: boolean
  readonly score: Score
  /** Último evento de la simulación (pase, control, gol, fuera), o null. */
  readonly lastEvent: SimulationEvent | null
  /** Decisión vigente de cada agente (vacío si el escenario no tiene). */
  readonly agents: readonly AgentState[]
  /** Fase de cada equipo según la IA; null si el escenario no tiene agentes. */
  readonly phases: { readonly home: TeamPhase; readonly away: TeamPhase } | null
}

/**
 * Puente entre la UI y el núcleo. Las órdenes de la UI entran en una cola ordenada y se
 * aplican al inicio del siguiente cuadro, antes de avanzar el tiempo: siempre entre ticks.
 * El estado del núcleo nunca se modifica desde fuera; el renderizador solo lee snapshots.
 */
export class PlaybackStore {
  #playback: Playback
  #queue: PlaybackCommand[] = []
  #view: PlaybackView
  #listeners = new Set<() => void>()
  #loads = 0

  constructor(simulation: Simulation) {
    this.#playback = createPlayback(simulation)
    this.#view = toView(this.#playback)
  }

  /**
   * Sustituye la simulación (escenario editado o importado): vuelve al tick 0, en pausa,
   * conservando la velocidad. Descarta órdenes pendientes, que eran para la anterior.
   */
  load(simulation: Simulation) {
    const speed = this.#playback.speed
    this.#queue = []
    this.#playback = applyCommand(createPlayback(simulation), { type: 'setSpeed', speed })
    this.#loads++
    this.#view = toView(this.#playback)
    this.#listeners.forEach((l) => l())
  }

  dispatch = (command: PlaybackCommand) => {
    this.#queue.push(command)
  }

  /** Un cuadro: aplica las órdenes pendientes en orden y avanza el tiempo real transcurrido. */
  frame(realSeconds: number) {
    let p = this.#playback
    for (const command of this.#queue.splice(0)) p = applyCommand(p, command)
    p = advance(p, realSeconds)
    if (p === this.#playback) return
    this.#playback = p
    const view = toView(p)
    if (!sameView(view, this.#view)) {
      this.#view = view
      this.#listeners.forEach((l) => l())
    }
  }

  /** Cambia cada vez que se carga otra simulación (útil como `key` de React). */
  simulationKey = () => this.#loads

  /** Snapshot inicial de la simulación cargada: qué entidades existen. */
  initialSnapshot = (): WorldSnapshot => this.#playback.simulation.initial

  /** Snapshot del tick actual (sin interpolar): el que se analiza. */
  currentSnapshot = (): WorldSnapshot => this.#playback.current

  /** Paso fijo de la simulación cargada, s. */
  timestep = (): number => this.#playback.simulation.timestep

  /** Snapshot a dibujar en este cuadro (interpolado entre ticks mientras se reproduce). */
  renderSnapshot(): WorldSnapshot {
    return renderSnapshot(this.#playback)
  }

  getView = (): PlaybackView => this.#view

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
}

function toView(p: Playback): PlaybackView {
  const { agents, events, score, tick } = p.current
  return {
    status: p.status,
    tick,
    seconds: tick * p.simulation.timestep,
    speed: p.speed,
    finished: isFinished(p),
    score,
    lastEvent: events[events.length - 1] ?? null,
    agents,
    phases: agents.length ? { home: teamPhase(p.current, 'home'), away: teamPhase(p.current, 'away') } : null,
  }
}

// Marcador, eventos y agentes solo cambian en un tick nuevo o con reset (que también cambia el tick).
const sameView = (a: PlaybackView, b: PlaybackView) => a.status === b.status && a.tick === b.tick && a.speed === b.speed
