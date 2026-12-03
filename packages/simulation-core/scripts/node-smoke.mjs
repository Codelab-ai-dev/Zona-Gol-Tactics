// Comprueba que el núcleo compilado corre en Node puro, sin navegador ni bundler.
import { createInitialSnapshot, step, testScenario, validateScenario } from '@zgt/simulation-core'

const result = validateScenario(testScenario)
if (!result.ok) {
  console.error('escenario inválido:', result.errors)
  process.exit(1)
}

let snapshot = createInitialSnapshot(result.scenario)
for (let i = 0; i < 600; i++) snapshot = step(snapshot)

if (snapshot.tick !== 600 || snapshot.players.length !== 6) {
  console.error('resultado inesperado', snapshot)
  process.exit(1)
}
console.log(`simulation-core OK en Node ${process.version}: ${snapshot.tick} ticks, ${snapshot.players.length} jugadores`)
