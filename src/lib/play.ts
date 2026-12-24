import { Chess } from 'chess.js'
import type { Engine, Line } from './engine'
import { winPercent } from './analysis'
import type { Color } from './types'

export const MIN_ELO = 400
export const MAX_ELO = 3190
/** Debajo de este nivel Stockfish no calibra su Elo, así que se imita. */
export const ENGINE_FLOOR = 1320

/** Elige entre varias jugadas: mientras menor el Elo, más seguido escoge una peor. */
export function pickWeak(lines: Line[], legal: string[], elo: number, turn: Color, random = Math.random): string {
  const weakness = Math.max(0, Math.min(1, (ENGINE_FLOOR - elo) / (ENGINE_FLOOR - MIN_ELO)))
  if (random() < 0.03 + 0.25 * weakness ** 1.5) return legal[Math.floor(random() * legal.length)]
  const wins = lines.map((l) => (turn === 'w' ? winPercent(l) : 100 - winPercent(l)))
  const top = Math.max(...wins)
  const temperature = 4 + 16 * weakness
  const weights = wins.map((w) => Math.exp((w - top) / temperature))
  let roll = random() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < lines.length; i++) {
    roll -= weights[i]
    if (roll <= 0) return lines[i].pv[0]
  }
  return lines[0].pv[0]
}

export async function engineMove(engine: Engine, fen: string, elo: number, signal: AbortSignal): Promise<string | null> {
  if (elo >= ENGINE_FLOOR) {
    return (await engine.search(fen, { movetime: elo > 2400 ? 1200 : 500, elo, signal })).best
  }
  const legal = new Chess(fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? ''))
  const { lines, best } = await engine.search(fen, { depth: 8, movetime: 600, multipv: 8, signal })
  return lines.length ? pickWeak(lines, legal, elo, fen.split(' ')[1] as Color) : best
}

/** Ajusta el nivel después de cada partida: sube si ganas, baja si pierdes. */
export function nextElo(elo: number, outcome: 'win' | 'loss' | 'draw'): number {
  const step = outcome === 'win' ? 50 : outcome === 'loss' ? -50 : 0
  return Math.max(MIN_ELO, Math.min(MAX_ELO, elo + step))
}

// ==================== Reloj ====================

export const CLOCKS: [string, string][] = [
  ['', 'Sin reloj'], ['180+2', '3 min + 2 s'], ['300', '5 min'], ['600', '10 min'], ['900+10', '15 min + 10 s'],
]
/** Tiempo inicial e incremento en milisegundos. */
export function parseControl(tc: string): { base: number; inc: number } {
  const [base, inc] = tc.split('+').map(Number)
  return { base: base * 1000, inc: (inc || 0) * 1000 }
}
export function formatClock(ms: number): string {
  const s = Math.max(0, ms) / 1000
  // Con menos de 20 segundos importan las décimas.
  if (s < 20) return `0:${s.toFixed(1).padStart(4, '0')}`
  const t = Math.ceil(s)
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}
/** Formato que usa chess.com en el PGN; así el análisis mide tu uso del tiempo. */
export function clkComment(ms: number): string {
  const s = Math.max(0, ms) / 1000
  return `[%clk ${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}]`
}
/** Con rey solo, o rey y una pieza menor, no se gana por tiempo. */
export function canWinOnTime(fen: string, color: Color): boolean {
  const mine = [...fen.split(' ')[0]].filter((c) => /[a-z]/i.test(c) && (c === c.toUpperCase()) === (color === 'w')).map((c) => c.toLowerCase())
  return mine.some((c) => 'pqr'.includes(c)) || mine.filter((c) => 'nb'.includes(c)).length > 1
}
/** Canela gasta tiempo como una persona: más con mucho reloj, casi nada en apuros. */
export const thinkTime = (left: number, random = Math.random) => Math.min(6000, 400 + (left / 30) * random())
