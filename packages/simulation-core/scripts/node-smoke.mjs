// Comprueba que el núcleo compilado corre en Node puro, sin navegador ni bundler:
// valida el escenario, reproduce el guion completo con el reproductor y repite tras reset.
import { readFileSync } from 'node:fs'
import { advance, applyCommand, createPlayback, createSimulation, testScenario, validateScenario } from '@zgt/simulation-core'

const fail = (...args) => {
  console.error(...args)
  process.exit(1)
}

// El núcleo no depende del renderizador ni de la UI: solo de los tipos compartidos.
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const deps = Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })
if (deps.join() !== '@zgt/shared-types') fail('dependencias inesperadas en simulation-core:', deps)

const result = validateScenario(testScenario)
if (!result.ok) fail('escenario inválido:', result.errors)

const sim = createSimulation(result.scenario)
const playThrough = (p) => {
  p = applyCommand(p, { type: 'play' })
  for (let i = 0; i < 1000 && p.status === 'playing'; i++) p = advance(p, 1 / 60)
  return p
}

const first = playThrough(createPlayback(sim))
const second = playThrough(applyCommand(first, { type: 'reset' }))
const nine = first.current.players.find((p) => p.id === 'home-9')

if (first.status !== 'paused' || first.current.tick < sim.endTick) fail('el guion no terminó', first.current.tick)
if (nine.position.x !== 36 || nine.position.z !== -3) fail('posición final inesperada', nine.position)
if (first.current.score.home !== 1 || first.current.ball.inPlay) fail('la jugada debía terminar en gol', first.current.score)
if (JSON.stringify(second.current) !== JSON.stringify(first.current)) fail('reset no reproduce lo mismo')

console.log(`simulation-core OK en Node ${process.version}: jugada reproducida dos veces hasta el gol (tick ${first.current.tick}), ${first.current.events.length} eventos`)
