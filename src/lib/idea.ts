import { Chess } from 'chess.js'
import { uciToMove } from './analysis'
import type { Color, Eval, MoveReview } from './types'
import { explain, inWords } from './words'

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }
const NAME: Record<string, [string, string, string]> = {
  p: ['el', 'peón', 'peones'], n: ['el', 'caballo', 'caballos'], b: ['el', 'alfil', 'alfiles'], r: ['la', 'torre', 'torres'], q: ['la', 'dama', 'damas'],
}
const NUMBER = ['', '', 'dos', 'tres', 'cuatro']

/** «la torre y dos peones», o «tu torre y dos peones tuyos». */
function pieces(list: string[], yours: boolean): string {
  return ['Q', 'q', 'r', 'b', 'n', 'p'].flatMap((p) => {
    const n = list.filter((x) => x === p).length
    if (!n) return []
    if (p === 'Q') return ['una dama nueva']
    const [the, one, many] = NAME[p]
    return [n === 1 ? `${yours ? 'tu' : the} ${one}` : `${NUMBER[n] ?? n} ${many}${yours ? (the === 'la' ? ' tuyas' : ' tuyos') : ''}`]
  }).join(' y ')
}

interface Payoff { at: number; mate: boolean; gain: number; what: string }

/** Primera jugada de `color` en la línea que da mate o deja una ventaja de piezas que ya no se pierde. */
export function payoff(fen: string, line: string[], color: Color, user: boolean): Payoff | null {
  const chess = new Chess(fen)
  const steps: { mine: boolean; loud: boolean; gain: number; took: string[]; gave: string[] }[] = []
  let gain = 0, took: string[] = [], gave: string[] = []
  for (const uci of line) {
    const mine = chess.turn() === color
    let move
    try {
      move = chess.move(uciToMove(uci))
    } catch {
      break
    }
    const won = [...(move.captured ? [move.captured] : []), ...(move.promotion ? ['Q'] : [])]
    gain += (mine ? 1 : -1) * ((VALUE[move.captured ?? ''] ?? 0) + (move.promotion ? VALUE[move.promotion] - 1 : 0))
    if (mine) took = [...took, ...won]
    else gave = [...gave, ...won]
    steps.push({ mine, loud: won.length > 0, gain, took, gave })
    if (chess.isCheckmate()) return mine ? { at: steps.length - 1, mate: true, gain: 99, what: '' } : null
  }
  // Una captura al final de la línea no cuenta: falta ver si la recuperan.
  if (steps.at(-1)?.mine && steps.at(-1)?.loud && steps.length > 1) steps.pop()
  let best: Payoff | null = null
  steps.slice(0, 7).forEach((s, at) => {
    const kept = Math.min(...steps.slice(at).map((x) => x.gain))
    if (!s.mine || kept < 1 || kept <= (best?.gain ?? 0)) return
    // Los cambios parejos se cancelan: solo se nombra lo que de verdad se ganó.
    const lost = [...s.gave]
    const won = s.took.filter((p) => {
      const same = lost.findIndex((q) => VALUE[q.toLowerCase()] === VALUE[p.toLowerCase()])
      if (same >= 0) lost.splice(same, 1)
      return same < 0
    })
    if (won.length) best = { at, mate: false, gain: kept, what: pieces(won, !user) + (lost.length ? ` a cambio de ${pieces(lost, user)}` : '') }
  })
  return best
}

export interface Idea { text: string; line: string[]; done: string }

/** El porqué de un error tuyo y las jugadas que lo demuestran. */
export function ideaOf(m: MoveReview, before: Eval, after: Eval): Idea | null {
  if (!m.bestUci || !['imprecision', 'error', 'grave'].includes(m.cls)) return null
  const rival = m.color === 'w' ? 'b' : 'w'
  const played = [m.uci, ...after.pv]
  let good = payoff(m.before, before.pv, m.color, true)
  let bad = payoff(m.before, played, rival, false)
  // Solo explica el error lo que cambia entre tu jugada y la mejor.
  if (good && good.gain <= (payoff(m.before, played, m.color, true)?.gain ?? 0)) good = null
  if (bad && bad.gain <= (payoff(m.before, before.pv, rival, false)?.gain ?? 0)) bad = null
  const missed = good?.mate || m.motif === 'mate-perdido'
  const allowed = bad?.mate || m.motif === 'mate-permitido'

  const best = inWords(m.before, m.bestUci)
  const turns = (good?.at ?? 0) / 2
  const when = turns === 1 ? 'a la siguiente jugada' : `en ${turns} jugadas más`
  const harm = allowed ? 'Con esto tu rival puede darte jaque mate.' : bad ? `Con esto tu rival gana ${bad.what}.` : ''
  const chance = good?.at === 0 ? `Podías ${best}${good.mate ? '' : ' y salir ganando'}.`
    : good?.mate ? `Podías ${best}, y ${when} dar jaque mate.`
    : missed ? `Podías ${best}, y así llegar al jaque mate.`
    : good ? `Podías ${best}, y ${when} ganar ${good.what}.` : `Era mejor ${best}.`
  const line = before.pv.slice(0, good ? good.at + 1 : missed ? 5 : 3)
  return {
    text: harm || good || missed ? `${harm} ${chance}`.trim() : explain(m, true),
    // Siempre termina con una jugada tuya.
    line: line.length % 2 ? line : line.slice(0, -1),
    done: good?.mate ? '¡Jaque mate! Por eso era la mejor jugada.'
      : missed ? 'Así ibas directo al jaque mate.'
      : good ? `¡Ganaste ${good.what}! Por eso era la mejor jugada.`
      : allowed ? 'Así evitabas el jaque mate.'
      : bad ? `Así no perdías ${bad.what}.`
      : m.winBefore >= 65 ? 'Así seguías ganando.' : m.winBefore > 35 ? 'Así la partida seguía pareja.' : 'Así te defendías mejor.',
  }
}
