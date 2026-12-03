/** Paso fijo inicial: 60 ticks por segundo. */
export const DEFAULT_TIMESTEP = 1 / 60

export function ticksToSeconds(ticks: number, timestep = DEFAULT_TIMESTEP): number {
  return ticks * timestep
}

/** Redondea al tick más cercano; el núcleo solo trabaja con ticks enteros. */
export function secondsToTicks(seconds: number, timestep = DEFAULT_TIMESTEP): number {
  return Math.round(seconds / timestep)
}
