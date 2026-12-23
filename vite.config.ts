import { defineConfig } from 'vitest/config'
import { offline } from './tools/offline.ts'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative base, so the build works at a GitHub Pages sub-path without configuration.
  base: './',
  plugins: [react(), offline()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
})
