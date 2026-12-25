import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

/** Escribe sw.js con la lista de archivos para abrir la app sin internet. */
function offline(): Plugin {
  // El motor de 95 MB se guarda aparte y solo si lo eliges; las otras fuentes no se usan en español.
  const skip = /stockfish-19-single|Copying|devanagari|vietnamese|cyrillic|icono-|sw\.js|\.map$/
  return {
    name: 'offline', apply: 'build',
    closeBundle() {
      const files = (readdirSync('dist', { recursive: true }) as string[])
        .map((f) => f.replaceAll('\\', '/')).filter((f) => statSync(join('dist', f)).isFile() && !skip.test(f)).sort()
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(readFileSync(join('dist', f)))
      const list = ['./', ...files.filter((f) => f !== 'index.html')]
      writeFileSync('dist/sw.js', readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', () => JSON.stringify(list)))
    },
  }
}

export default defineConfig({
  // Rutas relativas: funciona en https://usuario.github.io/cualquier-repo/
  base: './',
  plugins: [react(), offline()],
  build: { chunkSizeWarningLimit: 900 },
  test: { include: ['test/**/*.test.ts'] },
})
