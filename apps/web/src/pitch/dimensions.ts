/**
 * Medidas reglamentarias de las Reglas de Juego de la IFAB (Regla 1), en metros.
 * Las distancias de las áreas se miden hasta el borde exterior de cada línea:
 * las líneas forman parte de la zona que delimitan.
 */
export const MARKINGS = Object.freeze({
  lineWidth: 0.12,
  centerCircleRadius: 9.15,
  spotRadius: 0.11,
  penaltyArea: Object.freeze({ depth: 16.5, width: 40.32 }),
  goalArea: Object.freeze({ depth: 5.5, width: 18.32 }),
  penaltyMarkDistance: 11,
  cornerArcRadius: 1,
})

export const GOAL = Object.freeze({
  /** Distancia interior entre postes. */
  width: 7.32,
  /** Altura desde el césped hasta el borde inferior del larguero. */
  height: 2.44,
  postDiameter: 0.12,
  /** Fondo de la red; no es reglamentario, solo visual. */
  depth: 2,
})
