import react from '@vitejs/plugin-react'
import { defaultClientConditions, defaultServerConditions } from 'vite'
import { defineConfig } from 'vitest/config'

// La condición "source" hace que Vite y Vitest usen el TypeScript de los paquetes del
// workspace directamente, sin compilarlos antes; Node usa su dist/.
export default defineConfig({
  plugins: [react()],
  resolve: { conditions: ['source', ...defaultClientConditions] },
  ssr: { resolve: { conditions: ['source', ...defaultServerConditions] } },
  // Las pruebas E2E (e2e/*.spec.ts) son de Playwright, no de Vitest.
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'] },
})
