import type { EntityId, PlayerBase, PlayerState, TeamId, WorldSnapshot } from '@zgt/shared-types'
import type { Simulation } from '@zgt/simulation-core'
import { clamp01, dist, ground, inside, lerp, type P } from './geometry.ts'

/**
 * Inteligencia de equipo: forma, fases, transiciones y reparto de tareas. Un plan por equipo
 * y snapshot, calculado igual para todos sus agentes, de modo que nadie se pisa: hay un solo
 * presionador, cada rival lo marca como mucho uno y el resto guarda su puesto.
 */

/** Línea de un jugador en la formación. */
export type Line = 'goalkeeper' | 'defender' | 'midfielder' | 'forward'

/**
 * Fase de un equipo.
 * - `attack` / `defend`: tiene o no tiene el balón.
 * - `counter` / `counterpress`: transición tras ganar / perder el balón (TRANSITION_TICKS).
 * - `loose`: nadie lo tiene ni va dirigido a nadie. `dead`: gol o fuera.
 */
export type TeamPhase = 'attack' | 'counter' | 'defend' | 'counterpress' | 'loose' | 'dead'

/** Tarea de un agente sin balón en su equipo. */
export type Duty =
  | { readonly kind: 'press'; readonly target: EntityId | null }
  | { readonly kind: 'screen'; readonly target: EntityId }
  | { readonly kind: 'mark'; readonly target: EntityId }
  | { readonly kind: 'shape' }

export interface TeamPlan {
  readonly team: TeamId
  readonly phase: TeamPhase
  /** Puesto de cada agente de campo en la forma actual del bloque. */
  readonly slots: ReadonlyMap<EntityId, P>
  /** Línea de cada jugador de campo del equipo (agentes o no). */
  readonly lines: ReadonlyMap<EntityId, Line>
  /** Tarea de cada agente de campo; solo se reparten al defender (fuera de eso, `shape`). */
  readonly duties: ReadonlyMap<EntityId, Duty>
}

/** Duración de una transición tras un cambio de posesión: 3 s. */
export const TRANSITION_TICKS = 180
/** Un agente marca a un rival si este está a esta distancia de su puesto, m. */
export const MARK_ZONE = 18
/** En contrapresión ayudan a presionar los que están a esta distancia del balón, m. */
export const COUNTERPRESS_RADIUS = 25
/** En bloque medio solo se presiona en el último tercio rival si el presionador está así de cerca, m. */
export const HIGH_PRESS_TRIGGER = 8
/** Separación mínima de los puestos respecto de las líneas, m. */
const SLOT_MARGIN = 2
/** Fracción de la línea de pase en la que se coloca quien la corta, desde el balón. */
const SCREEN_FRACTION = 0.35

const dirOf = (team: TeamId) => (team === 'home' ? 1 : -1)

/** Hueco mínimo de profundidad entre dos líneas de la formación, m. */
export const LINE_GAP = 4

/**
 * Líneas de la formación a partir de las posiciones iniciales. Se ordenan los jugadores de
 * campo por profundidad (hacia la portería rival) y empieza una línea nueva en cada hueco de
 * LINE_GAP o más. Con una sola línea, todos son medios; con dos, defensas y delanteros; con
 * tres o más, la primera es la defensa, la última la delantera y el resto, medios.
 */
export function formationLines(players: readonly PlayerBase[]): Map<EntityId, Line> {
  const lines = new Map<EntityId, Line>()
  for (const team of ['home', 'away'] as const) {
    const own = players.filter((p) => p.team === team)
    for (const p of own) if (p.role === 'goalkeeper') lines.set(p.id, 'goalkeeper')
    const depth = (p: PlayerBase) => p.position.x * dirOf(team)
    const sorted = own.filter((p) => p.role !== 'goalkeeper').sort((a, b) => depth(a) - depth(b) || (a.id < b.id ? -1 : 1))
    const groups: PlayerBase[][] = []
    sorted.forEach((p, i) => {
      if (i === 0 || depth(p) - depth(sorted[i - 1]!) >= LINE_GAP) groups.push([])
      groups[groups.length - 1]!.push(p)
    })
    groups.forEach((group, g) => {
      const line: Line = groups.length === 1 ? 'midfielder' : g === 0 ? 'defender' : g === groups.length - 1 ? 'forward' : 'midfielder'
      for (const p of group) lines.set(p.id, line)
    })
  }
  return lines
}

const teamOf = (s: WorldSnapshot, id: EntityId | null) => (id === null ? null : (s.players.find((p) => p.id === id)?.team ?? null))

/** Equipo que tiene el balón o al que va dirigido; null si está suelto o muerto. */
export function possessionTeam(s: WorldSnapshot): TeamId | null {
  if (!s.ball.inPlay) return null
  return teamOf(s, s.ball.owner) ?? teamOf(s, s.ball.receiver)
}

/**
 * Último cambio de posesión dentro de la ventana de transición: un robo, o un control
 * (recepción o interceptación) de un balón que había pateado el otro equipo. Solo cuenta la
 * última vez que alguien se hizo con el balón: si fue un compañero, no hay transición.
 */
export function lastTurnover(s: WorldSnapshot): { tick: number; winner: TeamId } | null {
  const { events } = s
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!
    if (s.tick - e.tick >= TRANSITION_TICKS) return null
    if (e.type === 'tackle') return { tick: e.tick, winner: teamOf(s, e.player)! }
    if (e.type === 'reception' || e.type === 'interception') {
      const winner = teamOf(s, e.player)!
      for (let j = i - 1; j >= 0; j--) {
        const k = events[j]!
        if (k.type !== 'pass') continue
        const from = teamOf(s, k.from)
        return from !== null && from !== winner ? { tick: e.tick, winner } : null
      }
      return null
    }
  }
  return null
}

export function teamPhase(s: WorldSnapshot, team: TeamId): TeamPhase {
  if (!s.ball.inPlay) return 'dead'
  const holder = possessionTeam(s)
  if (holder === null) return 'loose'
  const turnover = lastTurnover(s)
  if (holder === team) return turnover?.winner === team ? 'counter' : 'attack'
  return turnover && turnover.winner !== team ? 'counterpress' : 'defend'
}

/** Cuánto se adelanta cada línea en un contraataque, m. */
const COUNTER_PUSH: Record<Line, number> = { goalkeeper: 0, defender: 3, midfielder: 7, forward: 12 }

/**
 * Forma del bloque: los puestos iniciales, escalados y desplazados según la fase y el balón.
 * Sin balón el bloque se estrecha, se acorta, se coloca por detrás del balón y bascula hacia
 * su lado; con balón se abre y se adelanta. Escalar respecto del centro conserva el orden
 * de las líneas y de los carriles.
 */
export function shapeSlots(
  anchors: readonly PlayerBase[],
  lines: ReadonlyMap<EntityId, Line>,
  team: TeamId,
  phase: TeamPhase,
  ball: P,
  pitch: { length: number; width: number },
): Map<EntityId, P> {
  const slots = new Map<EntityId, P>()
  if (anchors.length === 0) return slots
  const dir = dirOf(team)
  const c = {
    x: anchors.reduce((s, a) => s + a.position.x, 0) / anchors.length,
    z: anchors.reduce((s, a) => s + a.position.z, 0) / anchors.length,
  }
  const shape = (() => {
    switch (phase) {
      case 'attack':
      case 'counter':
        return { sx: 1.1, sz: 1.15, x: c.x + (ball.x - c.x) * 0.5 + dir * 6, z: ball.z * 0.2 }
      case 'defend':
      case 'counterpress':
        return { sx: 0.7, sz: 0.75, x: c.x + (ball.x - c.x) * 0.5 - dir * 4, z: ball.z * 0.35 }
      case 'loose':
        return { sx: 0.9, sz: 0.95, x: c.x + (ball.x - c.x) * 0.5, z: ball.z * 0.25 }
      case 'dead':
        return { sx: 1, sz: 1, x: c.x, z: c.z }
    }
  })()
  for (const a of anchors) {
    const push = phase === 'counter' ? dir * COUNTER_PUSH[lines.get(a.id) ?? 'midfielder'] : 0
    const raw = { x: shape.x + (a.position.x - c.x) * shape.sx + push, z: shape.z + (a.position.z - c.z) * shape.sz }
    slots.set(a.id, inside(raw, pitch, SLOT_MARGIN))
  }
  return slots
}

/** Lo peligroso que es un rival sin balón: cuanto más cerca de nuestra portería, más. */
const threat = (opp: PlayerState, ownGoalX: number, length: number) => 1 - clamp01(Math.abs(opp.position.x - ownGoalX) / length)

/** Punto en el que se corta la línea de pase del balón hacia `target`. */
export const screenPoint = (ball: P, target: P): P => lerp(ball, target, SCREEN_FRACTION)

function assignDuties(
  s: WorldSnapshot,
  team: TeamId,
  phase: TeamPhase,
  agents: readonly PlayerState[],
  slots: ReadonlyMap<EntityId, P>,
): Map<EntityId, Duty> {
  const duties = new Map<EntityId, Duty>()
  for (const a of agents) duties.set(a.id, { kind: 'shape' })
  if (phase !== 'defend' && phase !== 'counterpress') return duties

  const ball = ground(s.ball.position)
  const carrier = s.players.find((p) => p.id === (s.ball.owner ?? s.ball.receiver)) ?? null
  const dir = dirOf(team)
  const ownGoalX = (-dir * s.pitch.length) / 2
  const byBall = [...agents].sort((a, b) => dist(a.position, ball) - dist(b.position, ball))
  const free = new Set(agents.map((a) => a.id))

  // Presión: el más cercano. En bloque medio, no se sale a por el balón en el último tercio
  // rival salvo que esté muy cerca; en contrapresión siempre, y un segundo corta un pase.
  const first = byBall[0]
  const ballDepth = (ball.x - ownGoalX) * dir
  const highUp = ballDepth > (2 * s.pitch.length) / 3
  if (first && (phase === 'counterpress' || !highUp || dist(first.position, ball) <= HIGH_PRESS_TRIGGER)) {
    duties.set(first.id, { kind: 'press', target: carrier?.id ?? null })
    free.delete(first.id)
  }

  const opponents = s.players.filter((p) => p.team !== team && p.role !== 'goalkeeper' && p.id !== carrier?.id)
  const taken = new Set<EntityId>()
  if (phase === 'counterpress') {
    const second = byBall.find((a) => free.has(a.id) && dist(a.position, ball) <= COUNTERPRESS_RADIUS)
    // Se corta la línea hacia el rival más peligroso (a igualdad, el primero en la lista).
    const target = opponents.reduce<PlayerState | null>((best, o) => (!best || threat(o, ownGoalX, s.pitch.length) > threat(best, ownGoalX, s.pitch.length) ? o : best), null)
    if (second && target) {
      duties.set(second.id, { kind: 'screen', target: target.id })
      free.delete(second.id)
      taken.add(target.id)
    }
  }

  // Marcas zonales: cada rival dentro de la zona de un puesto libre, al más cercano a ese
  // puesto (voraz, con desempates por orden). Quien no marca guarda su puesto.
  const markers = agents.filter((a) => free.has(a.id))
  const targets = opponents.filter((o) => !taken.has(o.id))
  const pairs: { m: number; t: number; d: number }[] = []
  markers.forEach((m, mi) =>
    targets.forEach((t, ti) => {
      const d = dist(slots.get(m.id)!, t.position)
      if (d <= MARK_ZONE) pairs.push({ m: mi, t: ti, d })
    }),
  )
  pairs.sort((a, b) => a.d - b.d || a.m - b.m || a.t - b.t)
  const usedM = new Set<number>()
  const usedT = new Set<number>()
  for (const { m, t } of pairs) {
    if (usedM.has(m) || usedT.has(t)) continue
    usedM.add(m)
    usedT.add(t)
    duties.set(markers[m]!.id, { kind: 'mark', target: targets[t]!.id })
  }
  return duties
}

// El plan es una función pura de (simulación, snapshot, equipo); se guarda para no repetirlo
// para cada agente y cada tick. La caché no cambia ningún resultado.
const cache = new WeakMap<Simulation, WeakMap<WorldSnapshot, Partial<Record<TeamId, TeamPlan>>>>()
const linesCache = new WeakMap<Simulation, Map<EntityId, Line>>()

/** Líneas de la formación de una simulación (según las posiciones iniciales). */
export function simulationLines(sim: Simulation): Map<EntityId, Line> {
  let lines = linesCache.get(sim)
  if (!lines) {
    lines = formationLines(sim.initial.players)
    linesCache.set(sim, lines)
  }
  return lines
}

export function teamPlan(sim: Simulation, s: WorldSnapshot, team: TeamId): TeamPlan {
  let bySnapshot = cache.get(sim)
  if (!bySnapshot) {
    bySnapshot = new WeakMap()
    cache.set(sim, bySnapshot)
  }
  let entry = bySnapshot.get(s)
  if (!entry) {
    entry = {}
    bySnapshot.set(s, entry)
  }
  const cached = entry[team]
  if (cached) return cached

  const lines = simulationLines(sim)
  const phase = teamPhase(s, team)
  const isOutfieldAgent = (p: PlayerBase) => p.team === team && p.role !== 'goalkeeper' && sim.agentIds.includes(p.id)
  const anchors = sim.initial.players.filter(isOutfieldAgent)
  const agents = s.players.filter(isOutfieldAgent)
  const slots = shapeSlots(anchors, lines, team, phase, ground(s.ball.position), s.pitch)
  const plan: TeamPlan = { team, phase, slots, lines, duties: assignDuties(s, team, phase, agents, slots) }
  entry[team] = plan
  return plan
}
