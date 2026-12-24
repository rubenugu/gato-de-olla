import type { Color } from './types'

export interface Puzzle { id: string; fen: string; moves: string[]; rating: number; themes: string[] }
type Raw = [id: string, fen: string, moves: string, rating: number, themes: string]

const MIN = 400
const MAX = 2300
const STEP = 100

/** Nombres de los temas de Lichess que ayudan a entender la idea; el resto no se muestra. */
const THEMES: Record<string, string> = {
  fork: 'ataque doble', pin: 'clavada', skewer: 'enfilada', discoveredAttack: 'ataque a la descubierta', doubleCheck: 'jaque doble',
  hangingPiece: 'pieza sin defensa', trappedPiece: 'pieza atrapada', backRankMate: 'mate en la última fila', smotheredMate: 'mate ahogado',
  sacrifice: 'sacrificio', deflection: 'desviación', attraction: 'atracción', interference: 'interferencia', intermezzo: 'jugada intermedia',
  clearance: 'despeje', capturingDefender: 'capturar al defensor', xRayAttack: 'rayos X', quietMove: 'jugada tranquila', zugzwang: 'zugzwang',
  defensiveMove: 'defensa', promotion: 'coronación', advancedPawn: 'peón avanzado', exposedKing: 'rey expuesto',
  mateIn1: 'mate en 1', mateIn2: 'mate en 2', mateIn3: 'mate en 3', mateIn4: 'mate en 4',
}
export const themeNames = (p: Puzzle) => p.themes.flatMap((t) => THEMES[t] ?? []).slice(0, 3)

export const bandOf = (elo: number) => Math.max(MIN, Math.min(MAX, Math.floor(elo / STEP) * STEP))
/** Niveles por probar, del más cercano al más lejano. */
export function bandOrder(elo: number): number[] {
  const all = Array.from({ length: (MAX - MIN) / STEP + 1 }, (_, i) => MIN + i * STEP)
  return all.sort((a, b) => Math.abs(a + STEP / 2 - elo) - Math.abs(b + STEP / 2 - elo))
}

const cache = new Map<number, Promise<Puzzle[]>>()
function loadBand(band: number): Promise<Puzzle[]> {
  let pending = cache.get(band)
  if (!pending) {
    pending = fetch(`./tactica/${band}.json`).then(async (r) => {
      if (!r.ok) throw new Error('No se pudieron abrir los problemas. Revisa tu conexión.')
      return ((await r.json()) as Raw[]).map(([id, fen, moves, rating, themes]) => ({ id, fen, moves: moves.split(' '), rating, themes: themes.split(' ') }))
    })
    pending.catch(() => cache.delete(band))
    cache.set(band, pending)
  }
  return pending
}

/** Un problema de tu nivel que no hayas intentado. */
export async function pickPuzzle(elo: number, done: { has(id: string): boolean }): Promise<Puzzle | null> {
  for (const band of bandOrder(elo)) {
    const fresh = (await loadBand(band)).filter((p) => !done.has(p.id))
    if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)]
  }
  return null
}

/** El rival hace la primera jugada, así que resuelve el color contrario al turno del FEN. */
export const solverOf = (p: Puzzle): Color => (p.fen.split(' ')[1] === 'w' ? 'b' : 'w')

export function nextPuzzleElo(elo: number, rating: number, ok: boolean): number {
  const expected = 1 / (1 + 10 ** ((rating - elo) / 400))
  return Math.round(Math.max(MIN, Math.min(MAX + STEP, elo + 32 * ((ok ? 1 : 0) - expected))))
}
