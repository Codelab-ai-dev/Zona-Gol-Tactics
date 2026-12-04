import { Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { controlGrid, passingLanes } from '@zgt/analytics'
import { useEffect, useMemo, useState } from 'react'
import { DataTexture, LinearFilter, RGBAFormat } from 'three'
import type { PlaybackStore } from '../playback/store.ts'
import { controlPixels, LANE_STYLES } from './overlay.ts'

export interface Layers {
  readonly control: boolean
  readonly lanes: boolean
}

const CONTROL_Y = 0.015
const LANE_Y = 0.08

/** Capas de análisis sobre el campo, del tick actual. Solo lectura: no tocan la simulación. */
export function AnalyticsOverlays({ store, layers }: { store: PlaybackStore; layers: Layers }) {
  // Sin capas no se monta nada: la escena no paga nada por el análisis.
  return layers.control || layers.lanes ? <ActiveOverlays store={store} layers={layers} /> : null
}

function ActiveOverlays({ store, layers }: { store: PlaybackStore; layers: Layers }) {
  // El snapshot se lee en el bucle de render y solo se vuelve a pintar cuando cambia de tick.
  // No se usa useSyncExternalStore: el almacén avisa dentro de useFrame y una actualización
  // síncrona del árbol de R3F en cada tick hunde los cuadros por segundo.
  const [snapshot, setSnapshot] = useState(store.currentSnapshot)
  useFrame(() => {
    const current = store.currentSnapshot()
    if (current !== snapshot) setSnapshot(current)
  })
  return (
    <group name="analytics">
      {layers.control ? <ControlLayer snapshot={snapshot} /> : null}
      {layers.lanes ? <LaneLayer snapshot={snapshot} timestep={store.timestep()} /> : null}
    </group>
  )
}

function ControlLayer({ snapshot }: { snapshot: ReturnType<PlaybackStore['currentSnapshot']> }) {
  const grid = controlGrid(snapshot)
  // Una textura por malla (una por tick como mucho): pequeña (≈1.200 píxeles); la anterior se libera.
  const texture = useMemo(() => {
    const t = new DataTexture(controlPixels(grid), grid.cols, grid.rows, RGBAFormat)
    t.magFilter = LinearFilter
    t.minFilter = LinearFilter
    t.needsUpdate = true
    return t
  }, [grid])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh name="control-space" rotation-x={-Math.PI / 2} position-y={CONTROL_Y} renderOrder={1}>
      <planeGeometry args={[grid.length, grid.width]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

function LaneLayer({ snapshot, timestep }: { snapshot: ReturnType<PlaybackStore['currentSnapshot']>; timestep: number }) {
  return (
    <group name="passing-lanes">
      {passingLanes(snapshot, timestep).map((lane) => {
        const style = LANE_STYLES[lane.status]
        return (
          <Line
            key={lane.to}
            points={[
              [lane.start.x, LANE_Y, lane.start.z],
              [lane.end.x, LANE_Y, lane.end.z],
            ]}
            color={style.color}
            lineWidth={style.width}
            dashed={style.dashed}
            dashSize={style.dashSize}
            gapSize={style.gapSize}
            renderOrder={2}
          />
        )
      })}
    </group>
  )
}
