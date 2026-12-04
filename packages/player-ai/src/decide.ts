import type { AgentAction, AgentState, EntityId, PlayerState } from '@zgt/shared-types'
import { GOAL_SIZE, ticksToCover, type AgentKick } from '@zgt/simulation-core'
import { add, clamp01, dist, ground, inside, lerp, norm, rotate, scale, segmentDistance, sub, type P } from './geometry.ts'
import { fastestTo, intercept, laneClearance, openness, type Perception, type Possession } from './perception.ts'

/** Los agentes deciden cada 6 ticks (10 Hz a 60 Hz) o antes si su acción deja de tener sentido. */
export const DECISION_INTERVAL_TICKS = 6
/** Ventaja de la acción vigente: evita cambiar de idea por diferencias mínimas. */
export const HYSTERESIS = 0.05
/** Más lejos que esto no se tira. */
export const MAX_SHOT_DISTANCE = 32
/** A esta distancia o menos el tiro es tan bueno como permita la línea de tiro. */
export const CLOSE_SHOT_DISTANCE = 12
export const SHOT_SPEED = 25
/** Distancia de pase más cómoda, m. */
export const IDEAL_PASS_DISTANCE = 15
const MIN_PASS_DISTANCE = 4
const MAX_PASS_DISTANCE = 40
/** Profundidad y anchura del área grande, m. */
const BOX_DEPTH = 16.5
const BOX_HALF_WIDTH = 20.16

/** Acciones que tienen sentido en cada situación: si la vigente no está, se decide de nuevo. */
const ALLOWED: Record<Possession, readonly AgentAction[]> = {
  self: ['hold', 'dribble', 'pass', 'shoot'],
  team: ['support', 'guard'],
  opponent: ['press', 'mark', 'cover', 'chase', 'guard'],
  loose: ['chase', 'support', 'cover', 'guard'],
  dead: ['idle'],
}

export interface Option {
  readonly action: AgentAction
  readonly targetPlayer: EntityId | null
  readonly targetPoint: P | null
  readonly utility: number
  readonly kick?: AgentKick
}

export const shouldDecide = (perception: Perception, memory: AgentState) =>
  memory.decidedAt < 0 ||
  perception.tick - memory.decidedAt >= DECISION_INTERVAL_TICKS ||
  !ALLOWED[perception.possession].includes(memory.action)

/**
 * Elige la opción de mayor utilidad. La acción vigente (con el mismo objetivo) tiene una
 * pequeña ventaja; a igual utilidad gana la primera de la lista, que siempre se genera en
 * el mismo orden. Así la elección es determinista.
 */
export function choose(options: readonly Option[], memory: AgentState): Option {
  let best = options[0]!
  let bestScore = -Infinity
  for (const o of options) {
    const score = o.utility + (o.action === memory.action && o.targetPlayer === memory.targetPlayer ? HYSTERESIS : 0)
    if (score > bestScore) {
      best = o
      bestScore = score
    }
  }
  return best
}

/** Todas las opciones del agente en esta situación, en orden fijo. */
export function options(p: Perception): Option[] {
  const keeper = p.self.role === 'goalkeeper'
  switch (p.possession) {
    case 'dead':
      return [{ action: 'idle', targetPlayer: null, targetPoint: null, utility: 0 }]
    case 'self':
      return onBall(p, keeper)
    case 'team':
      return keeper ? [guard(p)] : [support(p)]
    case 'opponent':
      return keeper ? [guard(p), ...keeperChase(p)] : defend(p)
    case 'loose':
      return keeper ? [guard(p), ...keeperChase(p)] : loose(p)
  }
}

// ── Con balón ────────────────────────────────────────────────────────────────

/** 0–1: lo bueno que sería un tiro desde `from` (distancia y ángulo, sin contar rivales). */
export function shotQuality(p: Perception, from: P): number {
  const d = dist(from, p.goal)
  if (d > MAX_SHOT_DISTANCE) return 0
  const range = d <= CLOSE_SHOT_DISTANCE ? 1 : clamp01((MAX_SHOT_DISTANCE - d) / (MAX_SHOT_DISTANCE - CLOSE_SHOT_DISTANCE))
  // Coseno del ángulo con la portería: desde la línea de fondo, muy cerrado.
  const facing = Math.abs(p.goal.x - from.x) / Math.max(d, 1e-9)
  return range * (0.4 + 0.6 * facing)
}

function shoot(p: Perception): Option | null {
  const from = ground(p.ball.position)
  const quality = shotQuality(p, from)
  if (quality === 0) return null
  // Se apunta al palo con la línea más despejada (o al centro), algo detrás de la línea.
  const post = GOAL_SIZE.width / 2 - 1
  let best: { target: P; clear: number } | null = null
  const keeper = p.opponents.filter((o) => o.role === 'goalkeeper')
  const field = p.opponents.filter((o) => o.role !== 'goalkeeper')
  for (const z of [0, -post, post]) {
    const target = { x: p.goal.x + p.dir, z }
    // El portero siempre está cerca de la línea de tiro: cuenta lo lejos que queda de ella, en su escala.
    const keeperGap = keeper.length ? clamp01(Math.min(...keeper.map((k) => segmentDistance(from, target, k.position))) / 2.5) : 1
    const clear = Math.min(laneClearance(from, target, field), 0.4 + 0.6 * keeperGap)
    if (!best || clear > best.clear) best = { target, clear }
  }
  return {
    action: 'shoot',
    targetPlayer: null,
    targetPoint: best!.target,
    utility: quality * (0.3 + 0.7 * best!.clear),
    kick: { target: best!.target, speed: SHOT_SPEED, to: null },
  }
}

/** Velocidad de un pase según su distancia: más fuerte cuanto más lejos. */
export const passSpeed = (distance: number) => Math.min(25, Math.max(8, 8 + 0.5 * distance))

/** Patada a un compañero, adelantada a donde estará cuando llegue el balón si sigue corriendo igual. */
function passTo(p: Perception, mate: PlayerState): AgentKick {
  const from = ground(p.ball.position)
  const d = dist(from, mate.position)
  const speed = passSpeed(d)
  const ticks = ticksToCover(d, speed, p.dt)
  const time = (ticks ?? Math.ceil(d / speed / p.dt)) * p.dt
  const target = inside(add(ground(mate.position), scale(ground(mate.velocity), time)), p.snapshot.pitch)
  return { target, speed, to: mate.id }
}

function pass(p: Perception, mate: PlayerState, keeper: boolean): Option | null {
  const from = ground(p.ball.position)
  const d = dist(from, mate.position)
  if (d < MIN_PASS_DISTANCE || d > MAX_PASS_DISTANCE) return null
  const lane = laneClearance(from, mate.position, p.opponents)
  const open = openness(mate.position, p.opponents)
  const progress = clamp01(((mate.position.x - from.x) * p.dir + 10) / 30)
  const fit = 1 - clamp01(Math.abs(d - IDEAL_PASS_DISTANCE) / 25)
  const chance = shotQuality(p, mate.position)
  const value = 0.3 * lane + 0.2 * open + 0.2 * progress + 0.1 * fit + 0.2 * chance
  // Bajo presión, soltar el balón vale más; un portero siempre prefiere sacarlo jugado.
  const urgency = keeper ? 1 : 0.65 + 0.35 * p.pressure
  return { action: 'pass', targetPlayer: mate.id, targetPoint: null, utility: value * lane ** 0.5 * urgency, kick: passTo(p, mate) }
}

/** Direcciones de conducción probadas: hacia la portería y abriéndose a ambos lados. */
const DRIBBLE_ANGLES = [0, -30, 30, -60, 60]
const DRIBBLE_LOOKAHEAD = 8

function dribble(p: Perception): Option {
  const me = ground(p.self.position)
  const toGoal = norm(sub(p.goal, me))
  let best: { point: P; score: number } | null = null
  for (const angle of DRIBBLE_ANGLES) {
    const point = inside(add(me, scale(rotate(toGoal, angle), DRIBBLE_LOOKAHEAD)), p.snapshot.pitch, 2)
    const space = 0.6 * laneClearance(me, point, p.opponents) + 0.4 * openness(point, p.opponents)
    const progress = clamp01(((point.x - me.x) * p.dir) / DRIBBLE_LOOKAHEAD)
    const score = 0.75 * space + 0.25 * progress
    if (!best || score > best.score) best = { point, score }
  }
  return { action: 'dribble', targetPlayer: null, targetPoint: best!.point, utility: 0.15 + 0.5 * best!.score * (1 - 0.6 * p.pressure) }
}

function onBall(p: Perception, keeper: boolean): Option[] {
  const out: Option[] = []
  if (!keeper) {
    const shot = shoot(p)
    if (shot) out.push(shot)
  }
  for (const mate of p.teammates) {
    const o = pass(p, mate, keeper)
    if (o) out.push(o)
  }
  if (keeper) {
    // Despeje: lejos de la portería, hacia la banda con más espacio.
    const target = inside({ x: p.ownGoal.x + p.dir * 45, z: 0 }, p.snapshot.pitch)
    const side = [-1, 1]
      .map((s) => ({ x: target.x, z: s * 20 }))
      .reduce((a, b) => (openness(b, p.opponents) > openness(a, p.opponents) ? b : a))
    out.push({ action: 'pass', targetPlayer: null, targetPoint: side, utility: 0.2, kick: { target: side, speed: 25, to: null } })
  } else {
    out.push(dribble(p))
  }
  out.push({ action: 'hold', targetPlayer: null, targetPoint: null, utility: 0.1 })
  return out
}

// ── Mi equipo tiene el balón ─────────────────────────────────────────────────

const SUPPORT_ANGLES = [-70, -40, -15, 15, 40, 70]
const SUPPORT_RADII = [10, 18]

/** Mejor punto para ofrecerse: línea de pase limpia, espacio, avance y no amontonarse. */
export function supportPoint(p: Perception): P {
  const me = ground(p.self.position)
  const carrier = p.focus ? ground(p.focus.position) : ground(p.ball.position)
  const ahead = { x: p.dir, z: 0 }
  const candidates: P[] = [me]
  for (const r of SUPPORT_RADII) for (const a of SUPPORT_ANGLES) candidates.push(inside(add(carrier, scale(rotate(ahead, a), r)), p.snapshot.pitch, 3))
  let best = me
  let bestScore = -Infinity
  for (const c of candidates) {
    const crowded = p.teammates.some((t) => t.id !== p.focus?.id && dist(t.position, c) < 7)
    const score =
      0.35 * laneClearance(carrier, c, p.opponents) +
      0.3 * openness(c, p.opponents) +
      0.2 * clamp01(((c.x - carrier.x) * p.dir + 5) / 20) +
      0.15 * (1 - clamp01(dist(me, c) / 25)) -
      (crowded ? 0.3 : 0)
    if (score > bestScore) {
      best = c
      bestScore = score
    }
  }
  return best
}

const support = (p: Perception): Option => ({ action: 'support', targetPlayer: p.focus?.id ?? null, targetPoint: supportPoint(p), utility: 0.5 })

// ── El rival tiene el balón ──────────────────────────────────────────────────

/** El jugador de campo de mi equipo (agente) más cercano al balón: el que presiona. */
function presser(p: Perception): PlayerState | null {
  let best: PlayerState | null = null
  for (const a of p.teamAgents) {
    if (a.role === 'goalkeeper') continue
    if (!best || dist(a.position, p.ball.position) < dist(best.position, p.ball.position)) best = a
  }
  return best
}

/**
 * Reparto de marcas: entre los agentes de campo que no presionan y los rivales sin balón,
 * se emparejan primero los más cercanos (voraz, con desempates por orden). Devuelve el
 * rival que me toca marcar, si alguno.
 */
export function markAssignment(p: Perception, exclude: EntityId | null): PlayerState | null {
  const markers = p.teamAgents.filter((a) => a.role !== 'goalkeeper' && a.id !== exclude)
  const targets = p.opponents.filter((o) => o.id !== p.focus?.id && o.role !== 'goalkeeper')
  const pairs: { m: number; t: number; d: number }[] = []
  markers.forEach((m, mi) => targets.forEach((t, ti) => pairs.push({ m: mi, t: ti, d: dist(m.position, t.position) })))
  pairs.sort((a, b) => a.d - b.d || a.m - b.m || a.t - b.t)
  const usedM = new Set<number>()
  const usedT = new Set<number>()
  for (const { m, t } of pairs) {
    if (usedM.has(m) || usedT.has(t)) continue
    usedM.add(m)
    usedT.add(t)
    if (markers[m]!.id === p.self.id) return targets[t]!
  }
  return null
}

/** Punto de cobertura: entre el balón y mi portería, más cerca de la portería. */
export const coverPoint = (p: Perception): P => lerp(p.ownGoal, ground(p.ball.position), 0.4)

/** Si soy el agente de mi equipo que antes llega a un balón suelto o en vuelo. */
function chaseOption(p: Perception, utility: number): Option | null {
  const fastest = fastestTo(p.teamAgents.filter((a) => a.role !== 'goalkeeper' || a.id === p.self.id), p.ball, p.dt)
  if (fastest?.player.id !== p.self.id) return null
  return { action: 'chase', targetPlayer: null, targetPoint: fastest.at.point, utility }
}

function defend(p: Perception): Option[] {
  const out: Option[] = []
  if (p.ball.owner === null) {
    // Pase rival en vuelo: si llego antes que el destinatario, a por él.
    const mine = intercept(p.self, p.ball, p.dt)
    const theirs = p.focus ? intercept(p.focus, p.ball, p.dt) : null
    const chase = chaseOption(p, theirs && mine.time < theirs.time ? 0.9 : 0)
    if (chase && chase.utility > 0) out.push(chase)
  }
  const press = presser(p)
  if (press?.id === p.self.id) out.push({ action: 'press', targetPlayer: p.focus?.id ?? null, targetPoint: null, utility: 0.8 })
  const marked = markAssignment(p, press?.id ?? null)
  if (marked) out.push({ action: 'mark', targetPlayer: marked.id, targetPoint: null, utility: 0.6 })
  out.push({ action: 'cover', targetPlayer: null, targetPoint: coverPoint(p), utility: 0.4 })
  return out
}

// ── Balón suelto ─────────────────────────────────────────────────────────────

function loose(p: Perception): Option[] {
  if (p.incoming) return [{ action: 'chase', targetPlayer: null, targetPoint: intercept(p.self, p.ball, p.dt).point, utility: 1 }]
  const out: Option[] = []
  const chase = chaseOption(p, 0.9)
  if (chase) out.push(chase)
  // Si el rival llega antes, a cubrir; si no, a ofrecerse para cuando lo tengamos.
  const ours = fastestTo(p.teamAgents, p.ball, p.dt)
  const theirs = fastestTo(p.opponents, p.ball, p.dt)
  const weFirst = ours !== null && (theirs === null || ours.at.time <= theirs.at.time)
  out.push(weFirst ? support(p) : { action: 'cover', targetPlayer: null, targetPoint: coverPoint(p), utility: 0.4 })
  return out
}

// ── Portero ──────────────────────────────────────────────────────────────────

/** Sobre la línea portería–balón, adelantado según la distancia y sin salir del área pequeña. */
export function guardPoint(p: Perception): P {
  const ball = ground(p.ball.position)
  const d = dist(p.ownGoal, ball)
  const out = Math.min(5, 1 + 0.12 * d)
  const point = add(p.ownGoal, scale(norm(sub(ball, p.ownGoal)), out))
  const depth = Math.abs(point.x - p.ownGoal.x)
  return { x: p.ownGoal.x + p.dir * Math.min(5.5, Math.max(0.5, depth)), z:Math.min(GOAL_SIZE.width / 2, Math.max(-GOAL_SIZE.width / 2, point.z)) }
}

const guard = (p: Perception): Option => ({ action: 'guard', targetPlayer: null, targetPoint: guardPoint(p), utility: 0.5 })

/** El portero sale a por un balón suelto que va a quedar en su área si llega antes que nadie. */
function keeperChase(p: Perception): Option[] {
  if (p.ball.owner !== null) return []
  const mine = intercept(p.self, p.ball, p.dt)
  const inBox = Math.abs(mine.point.x - p.ownGoal.x) <= BOX_DEPTH && Math.abs(mine.point.z) <= BOX_HALF_WIDTH
  const rival = fastestTo(p.opponents, p.ball, p.dt)
  if (!inBox || (rival && rival.at.time <= mine.time)) return []
  return [{ action: 'chase', targetPlayer: null, targetPoint: mine.point, utility: 0.95 }]
}
