/**
 * Balón rodando por el césped. Modelo deliberadamente simple y determinista:
 * deceleración constante por rodadura más arrastre del aire proporcional a v².
 *
 *   a = ROLLING_DECEL + DRAG · v²
 *
 * Valores aproximados para un balón talla 5 en césped seco: a 10 m/s recorre unos 30 m.
 * Se integra con el paso fijo de la simulación; nunca invierte el sentido.
 */

/** Radio de un balón talla 5 (68–70 cm de circunferencia). */
export const BALL_RADIUS = 0.11
/** Deceleración por rodadura, m/s². */
export const ROLLING_DECEL = 1
/**
 * Coeficiente de arrastre, 1/m: ½·ρ·Cd·A / m con ρ = 1,2 kg/m³, Cd ≈ 0,25,
 * A = 0,038 m² y m = 0,43 kg.
 */
export const DRAG = 0.0133
/** Por debajo de esta velocidad el balón se detiene del todo, m/s. */
export const STOP_SPEED = 0.05
/** Velocidades admitidas para un pase o tiro, m/s. */
export const MIN_PASS_SPEED = 3
export const MAX_PASS_SPEED = 35
/** El destinatario controla el balón cuando pasa a esta distancia (en el suelo), m. */
export const RECEIVE_RADIUS = 1
/** Distancia del balón delante de quien lo conduce, m. */
export const DRIBBLE_DISTANCE = 0.7

/** Rapidez tras un tick. Devuelve 0 si se detiene (nunca negativa ni NaN). */
export function nextSpeed(speed: number, dt: number): number {
  if (!(speed > STOP_SPEED)) return 0
  const next = speed - (ROLLING_DECEL + DRAG * speed * speed) * dt
  return next > STOP_SPEED ? next : 0
}

/**
 * Ticks que tarda el balón en recorrer `distance` saliendo a `speed`, con el mismo
 * integrador que la simulación (desplazamiento del tick = rapidez nueva · dt).
 * Devuelve null si se detiene antes.
 */
export function ticksToCover(distance: number, speed: number, dt: number): number | null {
  let travelled = 0
  let s = speed
  for (let tick = 1; ; tick++) {
    s = nextSpeed(s, dt)
    if (s === 0) return null
    travelled += s * dt
    if (travelled >= distance) return tick
  }
}

/** Distancia total que recorre el balón hasta pararse saliendo a `speed`. */
export function rollDistance(speed: number, dt: number): number {
  let travelled = 0
  for (let s = nextSpeed(speed, dt); s > 0; s = nextSpeed(s, dt)) travelled += s * dt
  return travelled
}
