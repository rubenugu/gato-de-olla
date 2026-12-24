// Copia los motores de Stockfish desde node_modules a public/engine.
// Así el archivo grande (~95 MB) nunca se sube al repositorio.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'node_modules', 'stockfish')
const target = join(root, 'public', 'engine')
mkdirSync(target, { recursive: true })

const files = [
  'bin/stockfish-19-lite-single.js',
  'bin/stockfish-19-lite-single.wasm',
  'bin/stockfish-19-single.js',
  'bin/stockfish-19-single.wasm',
  'Copying.txt',
]

for (const file of files) {
  const from = join(source, file)
  const to = join(target, file.replace('bin/', ''))
  if (existsSync(to) && statSync(to).size === statSync(from).size) continue
  copyFileSync(from, to)
  console.log(`motor: ${file}`)
}
