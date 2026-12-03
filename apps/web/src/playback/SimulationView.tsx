import { useFrame } from '@react-three/fiber'
import type { WorldSnapshot } from '@zgt/shared-types'
import { useRef } from 'react'
import type { Group, Mesh } from 'three'
import { BallMesh } from '../players/BallMesh.tsx'
import { PlayerMesh } from '../players/PlayerMesh.tsx'
import type { PlaybackStore } from './store.ts'

interface Props {
  store: PlaybackStore
  /** Snapshot inicial: fija qué entidades existen (la simulación no añade ni quita ninguna). */
  initial: WorldSnapshot
}

/**
 * Entidades animadas. En cada cuadro avanza la reproducción con el tiempo real del cuadro y
 * coloca jugadores y balón según el snapshot interpolado, sin pasar por React.
 */
export function SimulationView({ store, initial }: Props) {
  const players = useRef(new Map<string, Group>())
  const ball = useRef<Mesh>(null)

  useFrame((_, delta) => {
    store.frame(delta)
    const s = store.renderSnapshot()
    for (const p of s.players) players.current.get(p.id)?.position.set(p.position.x, p.position.y, p.position.z)
    ball.current?.position.set(s.ball.position.x, s.ball.position.y, s.ball.position.z)
  })

  return (
    <>
      {initial.players.map((p) => (
        <PlayerMesh
          key={p.id}
          player={p}
          ref={(g) => {
            if (g) players.current.set(p.id, g)
            else players.current.delete(p.id)
          }}
        />
      ))}
      <BallMesh ball={initial.ball} ref={ball} />
    </>
  )
}
