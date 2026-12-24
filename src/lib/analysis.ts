import { Chess, type Move } from 'chess.js'
import type { Engine } from './engine'
import type {
  Analysis, Color, DepthPreset, EngineKind, Eval, Exercise, Game, Motif, MoveClass, MoveReview, Phase,
} from './types'

export const DEPTHS: Record<DepthPreset, { depth: number; movetime: number; label: string }> = {
  rapido: { depth: 12, movetime: 1500, label: 'Rápido' },
  normal: { depth: 16, movetime: 5000, label: 'Normal' },
  profundo: { depth: 20, movetime: 20000, label: 'Profundo' },
}

export const CLASS_INFO: Record<MoveClass, { label: string; plural: string; mark: string }> = {
  mejor: { label: 'Mejor jugada', plural: 'Mejores', mark: '★' },
  excelente: { label: 'Excelente', plural: 'Excelentes', mark: '!' },
  buena: { label: 'Buena', plural: 'Buenas', mark: '✓' },
  imprecision: { label: 'Imprecisión', plural: 'Imprecisiones', mark: '?!' },
  error: { label: 'Error', plural: 'Errores', mark: '?' },
  grave: { label: 'Error grave', plural: 'Graves', mark: '??' },
}

export const MOTIF_LABEL: Record<Motif, string> = {
  'mate-permitido': 'Permitiste un mate',
  'mate-perdido': 'No viste un mate',
  material: 'Perdiste material',
  tactica: 'No viste una táctica',
  posicional: 'Error posicional',
}

export const PHASE_LABEL: Record<Phase, string> = { apertura: 'Apertura', medio: 'Medio juego', final: 'Final' }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Probabilidad de ganar de las blancas, 0-100. Curva publicada por Lichess. */
export function winPercent(e: Pick<Eval, 'cp' | 'mate'>): number {
  if (e.mate !== null) return e.mate > 0 ? 100 : 0
  return 100 / (1 + Math.exp(-0.00368208 * clamp(e.cp ?? 0, -1500, 1500)))
}

export function classify(drop: number, isBest: boolean): MoveClass {
  if (isBest) return 'mejor'
  if (drop < 2) return 'excelente'
  if (drop < 5) return 'buena'
  if (drop < 10) return 'imprecision'
  if (drop < 15) return 'error'
  return 'grave'
}

export const isMistake = (cls: MoveClass) => cls === 'error' || cls === 'grave'

export function formatEval(e?: Pick<Eval, 'cp' | 'mate'>): string {
  if (!e) return '…'
  if (e.mate !== null) return e.mate === 0 ? '#' : `M${Math.abs(e.mate)}`
  const v = (e.cp ?? 0) / 100
  return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`
}

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export function material(fen: string, color: Color): number {
  let total = 0
  for (const ch of fen.split(' ')[0]) {
    const v = VALUES[ch.toLowerCase()]
    if (v === undefined) continue
    total += (ch === ch.toUpperCase()) === (color === 'w') ? v : -v
  }
  return total
}

export function phaseOf(fen: string, ply: number): Phase {
  const pieces = (fen.split(' ')[0].match(/[nbrq]/gi) ?? []).length
  if (pieces <= 6) return 'final'
  return ply < 20 ? 'apertura' : 'medio'
}

export function uciToMove(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }
}

/** Aplica jugadas UCI y devuelve su notación; se detiene si alguna es ilegal. */
export function playLine(fen: string, ucis: string[], max = 8): { sans: string[]; fen: string } {
  const chess = new Chess(fen)
  const sans: string[] = []
  for (const uci of ucis.slice(0, max)) {
    try {
      sans.push(chess.move(uciToMove(uci)).san)
    } catch {
      break
    }
  }
  return { sans, fen: chess.fen() }
}

/** Cambio de material para `color` tras seguir una línea, sin cortar a media captura. */
export function materialSwing(fen: string, ucis: string[], color: Color): number {
  const chess = new Chess(fen)
  const start = material(fen, color)
  for (let i = 0; i < Math.min(ucis.length, 10); i++) {
    let move: Move
    try {
      move = chess.move(uciToMove(ucis[i]))
    } catch {
      break
    }
    const quiet = !move.captured && !move.promotion && !chess.inCheck()
    if (i >= 4 && quiet) break
  }
  return material(chess.fen(), color) - start
}

function findMotif(m: { before: string; uci: string; color: Color }, prev: Eval, next: Eval): Motif {
  const sign = m.color === 'w' ? 1 : -1
  const mateBefore = prev.mate !== null ? prev.mate * sign : 0
  const mateAfter = next.mate !== null ? next.mate * sign : 0
  if (mateAfter < 0 && mateBefore >= 0) return 'mate-permitido'
  if (mateBefore > 0 && mateAfter <= 0) return 'mate-perdido'
  const played = materialSwing(m.before, [m.uci, ...next.pv], m.color)
  const best = materialSwing(m.before, prev.pv, m.color)
  if (played <= -2 && best > played) return 'material'
  if (best >= 2 && best > played) return 'tactica'
  return 'posicional'
}

export interface ParsedGame {
  moves: Move[]
  /** Reloj restante después de cada jugada. */
  clocks: (number | undefined)[]
  startFen: string
}

export function parseClock(comment?: string): number | undefined {
  const m = comment?.match(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/)
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : undefined
}

export function parseGame(pgn: string): ParsedGame {
  const chess = new Chess()
  chess.loadPgn(pgn)
  const moves = chess.history({ verbose: true })
  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]))
  return {
    moves,
    clocks: moves.map((m) => parseClock(comments.get(m.after))),
    startFen: moves[0]?.before ?? chess.fen(),
  }
}

function terminalEval(fen: string): Eval | null {
  const chess = new Chess(fen)
  if (chess.isCheckmate()) {
    // mate 0 no tiene signo, así que se guarda como ±1 a favor de quien dio mate.
    return { cp: null, mate: chess.turn() === 'w' ? -1 : 1, depth: 99, pv: [] }
  }
  if (chess.isStalemate() || chess.isInsufficientMaterial()) return { cp: 0, mate: null, depth: 99, pv: [] }
  return null
}

function timing(timeControl: string): { base: number; inc: number } | null {
  const m = timeControl.match(/^(\d+)(?:\+(\d+))?$/)
  return m ? { base: Number(m[1]), inc: Number(m[2] ?? 0) } : null
}

/** Construye la revisión a partir de las evaluaciones. Función pura, fácil de probar. */
export function buildReview(parsed: ParsedGame, evals: Eval[], timeControl = '-'): MoveReview[] {
  const tc = timing(timeControl)
  return parsed.moves.map((m, i) => {
    const prev = evals[i]
    const next = evals[i + 1]
    const pov = (e: Eval) => (m.color === 'w' ? winPercent(e) : 100 - winPercent(e))
    const winBefore = pov(prev)
    const winAfter = pov(next)
    const uci = m.from + m.to + (m.promotion ?? '')
    const bestUci = prev.pv[0]
    const isBest = uci === bestUci || m.san.endsWith('#')
    const drop = isBest ? 0 : Math.max(0, winBefore - winAfter)
    const cls = classify(drop, isBest)
    const line = playLine(m.before, prev.pv, 6).sans
    const clock = parsed.clocks[i]
    let spent: number | undefined
    if (tc && clock !== undefined) {
      const earlier = i >= 2 ? parsed.clocks[i - 2] : tc.base
      if (earlier !== undefined) spent = Math.max(0, earlier + tc.inc - clock)
    }
    return {
      ply: i + 1, san: m.san, uci, color: m.color, before: m.before, after: m.after,
      winBefore, winAfter, drop, cls, phase: phaseOf(m.before, i),
      motif: isMistake(cls) ? findMotif({ before: m.before, uci, color: m.color }, prev, next) : undefined,
      bestUci, bestSan: line[0], bestLine: line, clock, spent,
    }
  })
}

const moveAccuracy = (drop: number) => clamp(103.1668 * Math.exp(-0.04354 * drop) - 3.1669, 0, 100)

/** Precisión de un jugador: promedio entre la media ponderada por volatilidad y la armónica. */
export function gameAccuracy(moves: MoveReview[], evals: Eval[], color: Color): number {
  const wins = evals.map(winPercent)
  const size = clamp(Math.floor(moves.length / 10), 2, 8)
  let weighted = 0, weights = 0, inverse = 0, count = 0
  moves.forEach((m, i) => {
    if (m.color !== color) return
    const slice = wins.slice(Math.max(0, i + 1 - size), i + 2)
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length
    const sd = Math.sqrt(slice.reduce((a, b) => a + (b - mean) ** 2, 0) / slice.length)
    const weight = clamp(sd, 0.5, 12)
    const acc = moveAccuracy(m.drop)
    weighted += acc * weight
    weights += weight
    inverse += 1 / Math.max(acc, 1)
    count++
  })
  if (!count) return 0
  return (weighted / weights + count / inverse) / 2
}

export async function analyzeGame(
  game: Game,
  pool: Engine[],
  preset: DepthPreset,
  engine: EngineKind,
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void,
): Promise<Analysis> {
  const parsed = parseGame(game.pgn)
  if (!parsed.moves.length) throw new Error('La partida no tiene jugadas.')
  const fens = [parsed.startFen, ...parsed.moves.map((m) => m.after)]
  const evals = new Array<Eval>(fens.length)
  const { depth, movetime } = DEPTHS[preset]
  let cursor = 0, done = 0
  const work = async (e: Engine) => {
    while (cursor < fens.length) {
      const i = cursor++
      const terminal = terminalEval(fens[i])
      if (terminal) evals[i] = terminal
      else {
        const r = await e.search(fens[i], { depth, movetime, signal })
        const line = r.lines[0]
        if (!line) throw new Error('El motor no devolvió una evaluación. Intenta de nuevo.')
        evals[i] = { cp: line.cp, mate: line.mate, depth: line.depth, pv: line.pv.slice(0, 12) }
      }
      onProgress(++done, fens.length)
    }
  }
  await Promise.all(pool.map(work))
  const moves = buildReview(parsed, evals, game.timeControl)
  return {
    gameId: game.id, engine, depth, createdAt: Date.now(), evals, moves,
    accuracy: { w: gameAccuracy(moves, evals, 'w'), b: gameAccuracy(moves, evals, 'b') },
  }
}

/** Tus errores en posiciones que todavía se podían jugar se vuelven ejercicios. */
export function exercisesFrom(game: Game, analysis: Analysis): Exercise[] {
  return analysis.moves
    .filter((m) => m.color === game.userColor && isMistake(m.cls) && m.winBefore >= 25 && m.bestUci && m.bestSan)
    .map((m) => ({
      id: `${game.id}#${m.ply}`, gameId: game.id, ply: m.ply, fen: m.before, color: m.color,
      bestUci: m.bestUci!, bestSan: m.bestSan!, bestLine: m.bestLine,
      playedSan: m.san, playedUci: m.uci, winBefore: m.winBefore,
      motif: m.motif ?? 'posicional', phase: m.phase,
      box: 0, due: 0, attempts: 0, correct: 0,
    }))
}
