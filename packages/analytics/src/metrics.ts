import type { EntityId, TeamId, WorldSnapshot } from '@zgt/shared-types'
import { controlGrid, controlShare } from './control.ts'
import { passingLanes, type PassingLane } from './lanes.ts'

/** Métricas de un equipo en un snapshot. Definiciones en docs/metrics.md. */
export interface TeamMetrics {
  /** Fracción del campo que controla (0–1). */
  readonly control: number
  /** Separación lateral (Z) y en profundidad (X) entre sus jugadores de campo más alejados, m; null con menos de dos. */
  readonly width: number | null
  readonly depth: number | null
  /** Distancia de su línea de fondo al jugador de campo más retrasado, m; null sin jugadores de campo. */
  readonly lineHeight: number | null
  /** Si el rival tiene el balón: distancia de su jugador más cercano al poseedor, m; si no, null. */
  readonly pressure: number | null
  /** Si tiene el balón: líneas de pase del poseedor por estado; si no, null. */
  readonly lanes: { readonly open: number; readonly risky: number; readonly blocked: number } | null
  /** Pases a un compañero intentados y completados desde el inicio. */
  readonly passes: { readonly attempted: number; readonly completed: number }
  /** Balones ganados al rival: robos e interceptaciones de pases rivales. */
  readonly recoveries: number
  readonly goals: number
}

export interface MatchMetrics {
  readonly home: TeamMetrics
  readonly away: TeamMetrics
}

const span = (values: number[]) => (values.length < 2 ? null : Math.max(...values) - Math.min(...values))

/** Pases intentados y completados: un pase a un compañero se completa si el siguiente control es de su equipo. */
export function passCounts(snapshot: WorldSnapshot, team: TeamId) {
  const teamOf = (id: EntityId | null) => snapshot.players.find((p) => p.id === id)?.team ?? null
  const { events } = snapshot
  let attempted = 0
  let completed = 0
  events.forEach((e, i) => {
    if (e.type !== 'pass' || e.to === null || teamOf(e.from) !== team) return
    attempted++
    // El pase termina en el siguiente control (o en un gol, fuera u otro pase sin control).
    for (let j = i + 1; j < events.length; j++) {
      const next = events[j]!
      if (next.type === 'reception' || next.type === 'interception') {
        if (teamOf(next.player) === team) completed++
        return
      }
      if (next.type !== 'tackle') return
    }
  })
  return { attempted, completed }
}

/** Robos e interceptaciones de pases del rival ganados por `team`. */
export function recoveries(snapshot: WorldSnapshot, team: TeamId): number {
  const teamOf = (id: EntityId | null) => snapshot.players.find((p) => p.id === id)?.team ?? null
  const { events } = snapshot
  let count = 0
  events.forEach((e, i) => {
    if (e.type === 'tackle' && teamOf(e.player) === team) count++
    if ((e.type === 'interception' || e.type === 'reception') && teamOf(e.player) === team) {
      // Solo cuenta si el último pase fue del rival.
      for (let j = i - 1; j >= 0; j--) {
        const k = events[j]!
        if (k.type !== 'pass') continue
        const from = teamOf(k.from)
        if (from !== null && from !== team) count++
        return
      }
    }
  })
  return count
}

function laneCounts(lanes: readonly PassingLane[]) {
  return {
    open: lanes.filter((l) => l.status === 'open').length,
    risky: lanes.filter((l) => l.status === 'risky').length,
    blocked: lanes.filter((l) => l.status === 'blocked').length,
  }
}

export function teamMetrics(snapshot: WorldSnapshot, team: TeamId, timestep: number): TeamMetrics {
  const own = snapshot.players.filter((p) => p.team === team)
  const outfield = own.filter((p) => p.role !== 'goalkeeper')
  const ownGoalX = ((team === 'home' ? -1 : 1) * snapshot.pitch.length) / 2
  const { ball } = snapshot
  const owner = ball.inPlay ? snapshot.players.find((p) => p.id === ball.owner) : undefined
  const share = controlShare(controlGrid(snapshot))
  return {
    control: team === 'home' ? share.home : share.away,
    width: span(outfield.map((p) => p.position.z)),
    depth: span(outfield.map((p) => p.position.x)),
    lineHeight: outfield.length ? Math.min(...outfield.map((p) => Math.abs(p.position.x - ownGoalX))) : null,
    pressure:
      owner && owner.team !== team && own.length
        ? Math.min(...own.map((p) => Math.hypot(p.position.x - owner.position.x, p.position.z - owner.position.z)))
        : null,
    lanes: owner && owner.team === team ? laneCounts(passingLanes(snapshot, timestep)) : null,
    passes: passCounts(snapshot, team),
    recoveries: recoveries(snapshot, team),
    goals: snapshot.score[team],
  }
}

export function matchMetrics(snapshot: WorldSnapshot, timestep: number): MatchMetrics {
  return { home: teamMetrics(snapshot, 'home', timestep), away: teamMetrics(snapshot, 'away', timestep) }
}
