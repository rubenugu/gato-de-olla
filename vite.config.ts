import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Rutas relativas: funciona en https://usuario.github.io/cualquier-repo/
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 900 },
  test: { include: ['test/**/*.test.ts'] },
})
