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
