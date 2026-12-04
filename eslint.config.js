import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/.turbo/**'] },
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: { globals: globals.browser },
  },
  {
    // El núcleo de simulación debe ser determinista: nada de reloj ni azar global.
    files: ['packages/simulation-core/src/**/*.ts', 'packages/player-ai/src/**/*.ts', 'packages/analytics/src/**/*.ts'],
    ignores: ['packages/*/src/**/*.test.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Usa el RNG con semilla (createRng).' },
        { object: 'Date', property: 'now', message: 'El core no usa reloj de pared; usa ticks.' },
        { object: 'performance', property: 'now', message: 'El core no usa reloj de pared; usa ticks.' },
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'requestAnimationFrame'],
    },
  },
  {
    files: ['packages/simulation-core/src/**/*.ts'],
    ignores: ['packages/simulation-core/src/**/*.test.ts'],
    rules: {
      // Sin renderizador, UI ni APIs de Node: solo módulos propios y los tipos compartidos.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!\\./|@zgt/shared-types$)',
              message: 'simulation-core solo importa módulos propios y @zgt/shared-types.',
            },
          ],
        },
      ],
    },
  },
  {
    // La IA de jugadores y la analítica son tan puras como el núcleo: funciones de snapshots,
    // sin reloj ni azar global. La analítica no depende de la IA: mide el juego, sea quien sea quien juegue.
    files: ['packages/player-ai/src/**/*.ts', 'packages/analytics/src/**/*.ts'],
    ignores: ['packages/*/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(?!\\./|@zgt/shared-types$|@zgt/simulation-core$)',
              message: 'player-ai y analytics solo importan módulos propios, @zgt/shared-types y @zgt/simulation-core.',
            },
          ],
        },
      ],
    },
  },
)
