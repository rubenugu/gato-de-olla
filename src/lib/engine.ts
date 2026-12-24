import type { Color, EngineKind, Eval } from './types'

const FILES: Record<EngineKind, string> = {
  lite: 'stockfish-19-lite-single',
  full: 'stockfish-19-single',
}
/** Tamaño aproximado, solo para la barra de descarga. */
const SIZES: Record<EngineKind, number> = { lite: 1_845_971, full: 99_169_054 }
const CACHE = 'gato-motores-19.0.2'

export interface Line extends Eval {
  multipv: number
}
export interface SearchOptions {
  depth?: number
  movetime?: number
  multipv?: number
  /** Limita la fuerza con UCI_Elo (1320 a 3190). */
  elo?: number
  signal?: AbortSignal
  onInfo?: (lines: Line[]) => void
}
export interface SearchResult {
  lines: Line[]
  best: string | null
}
export type LoadProgress = (fraction: number) => void

/** Convierte una línea "info" de UCI a una evaluación vista desde las blancas. */
export function parseInfo(text: string, turn: Color): Line | null {
  if (!text.startsWith('info ') || /\b(lowerbound|upperbound)\b/.test(text)) return null
  const score = text.match(/ score (cp|mate) (-?\d+)/)
  const pv = text.match(/ pv (.+)$/)
  if (!score || !pv) return null
  const sign = turn === 'w' ? 1 : -1
  const value = Number(score[2]) * sign
  return {
    depth: Number(text.match(/ depth (\d+)/)?.[1] ?? 0),
    multipv: Number(text.match(/ multipv (\d+)/)?.[1] ?? 1),
    cp: score[1] === 'cp' ? value : null,
    mate: score[1] === 'mate' ? value : null,
    pv: pv[1].trim().split(/\s+/),
  }
}

const wasmUrls = new Map<EngineKind, Promise<string>>()

async function download(kind: EngineKind, onProgress?: LoadProgress): Promise<string> {
  const url = new URL(`engine/${FILES[kind]}.wasm`, document.baseURI).href
  const cache = await caches.open(CACHE).catch(() => null)
  const hit = await cache?.match(url)
  if (hit) return URL.createObjectURL(await hit.blob())

  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error('No se pudo descargar el motor. Revisa tu conexión y vuelve a intentar.')
  const reader = res.body.getReader()
  const chunks: BlobPart[] = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value as unknown as BlobPart)
    received += value.length
    onProgress?.(Math.min(1, received / SIZES[kind]))
  }
  const blob = new Blob(chunks, { type: 'application/wasm' })
  // Si el dispositivo no tiene espacio, el motor funciona igual sin guardarse.
  await cache?.put(url, new Response(blob, { headers: { 'Content-Type': 'application/wasm' } })).catch(() => {})
  return URL.createObjectURL(blob)
}

function wasmUrl(kind: EngineKind, onProgress?: LoadProgress): Promise<string> {
  let pending = wasmUrls.get(kind)
  if (!pending) {
    pending = download(kind, onProgress)
    pending.catch(() => wasmUrls.delete(kind))
    wasmUrls.set(kind, pending)
  }
  return pending
}

export class Engine {
  private listener: ((line: string) => void) | null = null
  private fail: ((e: Error) => void) | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private limited = false
  private multipv = 1
  dead = false

  private constructor(private worker: Worker, readonly kind: EngineKind) {
    worker.onmessage = (e: MessageEvent) => {
      if (typeof e.data === 'string') for (const l of e.data.split('\n')) this.listener?.(l.trim())
    }
    worker.onerror = () => {
      this.dead = true
      this.fail?.(new Error('El motor se detuvo. Si usas la versión completa, prueba con la ligera en Ajustes.'))
    }
  }

  static async create(kind: EngineKind, onProgress?: LoadProgress): Promise<Engine> {
    const wasm = await wasmUrl(kind, onProgress)
    const script = new URL(`engine/${FILES[kind]}.js`, document.baseURI).href
    const engine = new Engine(new Worker(`${script}#${encodeURIComponent(wasm)}`), kind)
    await engine.until('uci', (l) => l === 'uciok')
    engine.send('setoption name Hash value 32')
    await engine.until('isready', (l) => l === 'readyok')
    return engine
  }

  private send(cmd: string) {
    this.worker.postMessage(cmd)
  }

  private until(cmd: string, done: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.fail = reject
      this.listener = (line) => {
        if (done(line)) {
          this.listener = null
          resolve()
        }
      }
      this.send(cmd)
    })
  }

  /** Las búsquedas se atienden una por una, en orden de llegada. */
  search(fen: string, options: SearchOptions = {}): Promise<SearchResult> {
    const run = this.queue.then(() => this.run(fen, options))
    this.queue = run.catch(() => {})
    return run
  }

  private run(fen: string, o: SearchOptions): Promise<SearchResult> {
    if (o.signal?.aborted) return Promise.reject(new DOMException('Cancelado', 'AbortError'))
    if (this.dead) return Promise.reject(new Error('El motor se detuvo. Recarga la página.'))
    const turn = fen.split(' ')[1] as Color
    const multipv = o.multipv ?? 1
    if (multipv !== this.multipv) {
      this.send(`setoption name MultiPV value ${multipv}`)
      this.multipv = multipv
    }
    if (o.elo !== undefined) {
      this.send('setoption name UCI_LimitStrength value true')
      this.send(`setoption name UCI_Elo value ${Math.max(1320, Math.min(3190, Math.round(o.elo)))}`)
      this.limited = true
    } else if (this.limited) {
      this.send('setoption name UCI_LimitStrength value false')
      this.limited = false
    }
    return new Promise((resolve, reject) => {
      const lines: Line[] = []
      const stop = () => this.send('stop')
      this.fail = reject
      this.listener = (text) => {
        const info = parseInfo(text, turn)
        if (info) {
          lines[info.multipv - 1] = info
          o.onInfo?.(lines.filter(Boolean))
        } else if (text.startsWith('bestmove')) {
          this.listener = null
          o.signal?.removeEventListener('abort', stop)
          if (o.signal?.aborted) return reject(new DOMException('Cancelado', 'AbortError'))
          const best = text.split(/\s+/)[1]
          resolve({ lines: lines.filter(Boolean), best: best && best !== '(none)' ? best : null })
        }
      }
      o.signal?.addEventListener('abort', stop)
      this.send(`position fen ${fen}`)
      const limits = [
        o.depth ? `depth ${o.depth}` : '',
        o.movetime ? `movetime ${o.movetime}` : '',
      ].filter(Boolean).join(' ')
      this.send(`go ${limits || 'depth 14'}`)
    })
  }

  terminate() {
    this.dead = true
    this.worker.terminate()
    this.fail?.(new DOMException('Cancelado', 'AbortError'))
  }
}

/** Administra un motor interactivo y un grupo de motores para analizar en paralelo. */
class EngineManager {
  private live: Promise<Engine> | null = null
  private liveKind: EngineKind | null = null
  private pool: Promise<Engine[]> | null = null
  private poolKind: EngineKind | null = null
  onProgress: ((kind: EngineKind, fraction: number) => void) | null = null

  private create(kind: EngineKind) {
    return Engine.create(kind, (f) => this.onProgress?.(kind, f))
  }

  async getLive(kind: EngineKind): Promise<Engine> {
    if (this.live && this.liveKind === kind) {
      const engine = await this.live
      if (!engine.dead) return engine
    } else {
      const old = this.live
      old?.then((e) => e.terminate()).catch(() => {})
    }
    this.liveKind = kind
    const next = this.create(kind)
    this.live = next
    next.catch(() => {
      if (this.live === next) this.live = null
    })
    return next
  }

  /** La versión completa ocupa mucha memoria: usa un solo motor compartido. */
  async getPool(kind: EngineKind): Promise<Engine[]> {
    if (kind === 'full') return [await this.getLive('full')]
    if (this.pool && this.poolKind === kind) {
      const engines = await this.pool
      if (engines.every((e) => !e.dead)) return engines
    }
    const cores = navigator.hardwareConcurrency || 2
    const size = Math.max(1, Math.min(4, cores - 1))
    this.poolKind = kind
    const next = Promise.all(Array.from({ length: size }, () => this.create(kind)))
    this.pool = next
    next.catch(() => {
      if (this.pool === next) this.pool = null
    })
    return next
  }
}

export const engines = new EngineManager()
