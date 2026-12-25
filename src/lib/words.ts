import { Chess } from 'chess.js'
import { uciToMove } from './analysis'
import type { Game, MoveReview } from './types'

const TIME_CLASS: Record<string, string> = {
  rapid: 'Rápida', blitz: 'Blitz', bullet: 'Bala', daily: 'Diaria', local: 'Contra Canela', pgn: 'PGN',
}
export const timeClassLabel = (c: string) => TIME_CLASS[c] ?? c
export const OUTCOME = { win: 'Ganaste', loss: 'Perdiste', draw: 'Tablas' }

export const rivalOf = (g: Game) => (g.userColor === 'w' ? g.black : g.white)
export const meOf = (g: Game) => (g.userColor === 'w' ? g.white : g.black)
export const shortDate = (s: number) =>
  new Date(s * 1000).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

const PIECE = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' }

/** La jugada con palabras, sin notación: «tomar el alfil con tu peón y dar jaque». */
export function inWords(fen: string, uci: string, mine = true): string {
  const chess = new Chess(fen)
  const m = chess.move(uciToMove(uci))
  const [own, other] = mine ? ['tu', ''] : ['su', 'tu']
  const captured = m.captured && `${other || (/[rq]/.test(m.captured) ? 'la' : 'el')} ${PIECE[m.captured]}`
  const parts = [
    m.isKingsideCastle() || m.isQueensideCastle() ? 'hacer el enroque'
      : captured ? `tomar ${captured} con ${own} ${PIECE[m.piece]}`
      : `${m.piece === 'p' ? 'avanzar' : 'mover'} ${own} ${PIECE[m.piece]}`,
  ]
  if (m.promotion) parts.push(`convertirlo en ${PIECE[m.promotion]}`)
  if (chess.isCheckmate()) parts.push('dar jaque mate')
  else if (chess.inCheck()) parts.push('dar jaque')
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0]
}

/** Cómo cambió la partida: 0 perdiendo, 1 pareja, 2 ganando. */
const side = (win: number) => (win >= 65 ? 2 : win > 35 ? 1 : 0)
const BEFORE = ['Ibas perdiendo', 'La partida iba pareja', 'Ibas ganando']
const AFTER = ['ahora vas perdiendo', 'ahora va pareja', 'ahora vas ganando']
const SAME = ['Ahora es más difícil remontar.', 'La partida sigue pareja, pero perdiste terreno.', 'Sigues ganando, pero con menos ventaja.']

/** Comentario sencillo de una jugada. Solo las tuyas se corrigen; las del rival se cuentan. */
export function explain(m: MoveReview, isUser: boolean): string {
  if (!isUser) return m.san.endsWith('#') ? 'Tu rival te dio jaque mate.' : `Tu rival decidió ${inWords(m.before, m.uci, false)}.`
  if (m.san.endsWith('#')) return '¡Jaque mate!'
  if (m.cls === 'mejor') return '¡Muy bien! Era lo mejor que podías hacer.'
  if (m.cls === 'excelente') return 'Muy buena jugada.'
  const best = m.bestUci ? inWords(m.before, m.bestUci) : ''
  if (m.cls === 'buena') return `Buena jugada.${best && ` Un poco mejor era ${best}.`}`
  const better = best && ` Era mejor ${best}.`
  if (m.cls === 'imprecision') return `No está mal, pero había algo mejor.${better}`
  const why = {
    'mate-permitido': 'Con esto tu rival puede llegar al jaque mate.', 'mate-perdido': 'Podías llegar al jaque mate y se te pasó.',
    material: 'Con esto tu rival te gana piezas.', tactica: 'Podías ganar piezas y se te pasó.',
    posicional: 'No pierdes piezas, pero le ayudas a tu rival.',
  }
  const [a, b] = [side(m.winBefore), side(m.winAfter)]
  return `${why[m.motif ?? 'posicional']}${better} ${a === b ? SAME[a] : `${BEFORE[a]} y ${AFTER[b]}.`}`
}
