import { Line } from '@react-three/drei'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import type { EntityId, Scenario } from '@zgt/shared-types'
import { useCallback, useEffect, useRef } from 'react'
import { BallMesh } from '../players/BallMesh.tsx'
import { playerAppearance } from '../players/appearance.ts'
import { PlayerMesh } from '../players/PlayerMesh.tsx'
import { moveBall, movePlayerStart, setKeyframe } from './operations.ts'

type Drag = { kind: 'player'; id: EntityId } | { kind: 'ball' } | { kind: 'keyframe'; id: EntityId; index: number }

/** `checkpoint` es true en el primer cambio de cada arrastre: todo el gesto se deshace de una vez. */
export type DragEdit = (update: (s: Scenario) => Scenario, checkpoint: boolean) => void

interface Props {
  scenario: Scenario
  selected: EntityId | null
  onSelect: (id: EntityId) => void
  edit: DragEdit
}

const PATH_Y = 0.05
const HANDLE_RADIUS = 0.45

/**
 * Escena en modo edición: muestra el estado inicial del escenario (no la reproducción) con
 * las rutas de todos los jugadores y asas para arrastrar. Arrastrar desactiva la cámara.
 */
export function EditLayer({ scenario, selected, onSelect, edit }: Props) {
  const drag = useRef<{ target: Drag; moved: boolean } | null>(null)
  // Controles de cámara y canvas se leen al usarlos (en manejadores), no durante el render.
  const get = useThree((s) => s.get)

  /** Activa o desactiva la cámara orbital y ajusta el cursor. */
  const setDragging = useCallback(
    (dragging: boolean) => {
      const { controls, gl } = get()
      if (controls) (controls as unknown as { enabled: boolean }).enabled = !dragging
      gl.domElement.style.cursor = dragging ? 'grabbing' : ''
    },
    [get],
  )

  const endDrag = useCallback(() => {
    if (!drag.current) return
    drag.current = null
    setDragging(false)
  }, [setDragging])

  // Soltar fuera del campo (o fuera del canvas) también termina el arrastre.
  useEffect(() => {
    window.addEventListener('pointerup', endDrag)
    return () => window.removeEventListener('pointerup', endDrag)
  }, [endDrag])

  const beginDrag = (e: ThreeEvent<PointerEvent>, target: Drag) => {
    if (e.button !== 0) return
    e.stopPropagation()
    drag.current = { target, moved: false }
    setDragging(true)
    if (target.kind !== 'ball') onSelect(target.id)
  }

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    const d = drag.current
    if (!d) return
    const { x, z } = e.point
    const t = d.target
    const update =
      t.kind === 'player'
        ? (s: Scenario) => movePlayerStart(s, t.id, x, z)
        : t.kind === 'ball'
          ? (s: Scenario) => moveBall(s, x, z)
          : (s: Scenario) => setKeyframe(s, t.id, t.index, { x, z })
    edit(update, !d.moved)
    d.moved = true
  }

  const hover = (cursor: string) => {
    if (!drag.current) get().gl.domElement.style.cursor = cursor
  }

  return (
    <group>
      {/* Plano invisible que recibe el movimiento del puntero durante el arrastre. */}
      <mesh rotation-x={-Math.PI / 2} position-y={0} onPointerMove={onMove} onPointerUp={endDrag}>
        <planeGeometry args={[400, 400]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {scenario.players.map((p) => {
        const a = playerAppearance(p)
        const isSelected = p.id === selected
        const points: [number, number, number][] = [
          [p.position.x, PATH_Y, p.position.z],
          ...(p.path ?? []).map((k): [number, number, number] => [k.x, PATH_Y, k.z]),
        ]
        return (
          <group key={p.id}>
            <group onPointerDown={(e) => beginDrag(e, { kind: 'player', id: p.id })} onPointerOver={() => hover('grab')} onPointerOut={() => hover('')}>
              <PlayerMesh player={p} />
            </group>
            {points.length > 1 ? (
              <Line points={points} color={a.shirt} lineWidth={isSelected ? 3 : 1.5} dashed={!isSelected} dashSize={1} gapSize={0.6} transparent opacity={isSelected ? 1 : 0.7} />
            ) : null}
            {isSelected
              ? (p.path ?? []).map((k, i) => (
                  <mesh
                    key={i}
                    position={[k.x, HANDLE_RADIUS * 0.6, k.z]}
                    onPointerDown={(e) => beginDrag(e, { kind: 'keyframe', id: p.id, index: i })}
                    onPointerOver={() => hover('grab')}
                    onPointerOut={() => hover('')}
                  >
                    <sphereGeometry args={[HANDLE_RADIUS, 16, 12]} />
                    <meshStandardMaterial color={a.shirt} emissive={a.shirt} emissiveIntensity={0.25} />
                  </mesh>
                ))
              : null}
            {isSelected ? (
              <mesh position={[p.position.x, 0.03, p.position.z]} rotation-x={-Math.PI / 2}>
                <ringGeometry args={[0.8, 1, 40]} />
                <meshBasicMaterial color="#f8fafc" />
              </mesh>
            ) : null}
          </group>
        )
      })}

      <group onPointerDown={(e) => beginDrag(e, { kind: 'ball' })} onPointerOver={() => hover('grab')} onPointerOut={() => hover('')}>
        <BallMesh ball={{ position: scenario.ball.position, velocity: scenario.ball.velocity, owner: null, receiver: null, inPlay: true }} />
        {/* Zona de agarre mayor que el balón (11 cm), invisible. */}
        <mesh position={[scenario.ball.position.x, 0.4, scenario.ball.position.z]}>
          <sphereGeometry args={[0.6, 12, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>

      {(scenario.passes ?? []).map((pass, i) =>
        pass.target ? (
          <mesh key={i} position={[pass.target.x, 0.04, pass.target.z]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.5, 0.7, 4, 1, Math.PI / 4]} />
            <meshBasicMaterial color="#fbbf24" />
          </mesh>
        ) : null,
      )}
    </group>
  )
}
