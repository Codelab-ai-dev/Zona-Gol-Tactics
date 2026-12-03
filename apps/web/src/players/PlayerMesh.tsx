import type { PlayerState } from '@zgt/shared-types'
import { useEffect, useMemo, type Ref } from 'react'
import type { Group } from 'three'
import { badgeKey, BODY, playerAppearance } from './appearance.ts'
import { createBadgeTexture } from './badge.ts'

/** Tamaño del distintivo en pantalla (sizeAttenuation desactivado): ~5 % del alto de la vista. */
const BADGE_SCALE = 0.04
const HEAD_COLOR = '#cbd5e1'
const RING_Y = 0.02

/**
 * Jugador hecho con primitivas: piernas, torso, cabeza, anillo de suelo y un distintivo
 * con el dorsal que siempre mira a la cámara y se dibuja por encima del resto.
 * La posición inicial sale de `player`; durante la reproducción se actualiza por `ref`
 * en cada cuadro, sin volver a renderizar el componente.
 */
export function PlayerMesh({ player, ref }: { player: PlayerState; ref?: Ref<Group> }) {
  const a = playerAppearance(player)
  const key = badgeKey(a)
  // La textura solo se regenera si cambia lo que muestra (equipo, rol o dorsal).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const badge = useMemo(() => createBadgeTexture(a), [key])
  useEffect(() => () => badge.dispose(), [badge])

  const { x, y, z } = player.position
  const torsoLength = BODY.torsoTop - BODY.torsoBottom - 2 * BODY.torsoRadius
  return (
    <group ref={ref ?? null} position={[x, y, z]} name={player.id} userData={{ id: player.id, label: a.label }}>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[0, BODY.legLength / 2, (side * BODY.legSpacing) / 2]} castShadow>
          <cylinderGeometry args={[BODY.legRadius, BODY.legRadius, BODY.legLength, 10]} />
          <meshStandardMaterial color={a.shorts} />
        </mesh>
      ))}
      <mesh position={[0, (BODY.torsoBottom + BODY.torsoTop) / 2, 0]} castShadow>
        <capsuleGeometry args={[BODY.torsoRadius, torsoLength, 4, 12]} />
        <meshStandardMaterial color={a.shirt} />
      </mesh>
      <mesh position={[0, BODY.height - BODY.headRadius, 0]} castShadow>
        <sphereGeometry args={[BODY.headRadius, 16, 12]} />
        <meshStandardMaterial color={HEAD_COLOR} />
      </mesh>
      <mesh position-y={RING_Y} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[BODY.ringInner, BODY.ringOuter, 32]} />
        <meshBasicMaterial color={a.shirt} polygonOffset polygonOffsetFactor={-4} />
      </mesh>
      <sprite position-y={BODY.badgeHeight} scale={BADGE_SCALE} renderOrder={10}>
        <spriteMaterial map={badge} sizeAttenuation={false} depthTest={false} transparent />
      </sprite>
    </group>
  )
}
