import { Chess } from 'chess.js'
import { isMistake, uciToMove, winPercent } from './analysis'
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
export function payoff(fen: string, line: string[], color: Color, user: boolean, settled = false): Payoff | null {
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
  if (!settled && steps.at(-1)?.mine && steps.at(-1)?.loud && steps.length > 1) steps.pop()
  // Solo cuentan las posiciones en calma, no la mitad de un cambio.
  const calm = steps.flatMap((s, i) => (steps[i + 1]?.loud ? [] : [{ ...s, i }]))
  let best: Payoff | null = null
  calm.forEach((s, k) => {
    const kept = Math.min(...calm.slice(k).map((x) => x.gain))
    const at = steps.slice(0, s.i + 1).findLastIndex((x) => x.mine && x.loud)
    if (at < 0 || at > 6 || kept < 1 || kept <= (best?.gain ?? 0)) return
    // Los cambios parejos se cancelan: solo se nombra lo que de verdad se ganó.
    const lost = [...s.gave]
    const won = s.took.filter((p) => {
      const same = lost.findIndex((q) => VALUE[q.toLowerCase()] === VALUE[p.toLowerCase()])
      if (same >= 0) lost.splice(same, 1)
      return same < 0
    })
    if (won.length) best = { at, mate: false, gain: kept, what: pieces(won, !user) + (lost.length ? ` a cambio de ${pieces(lost, user)}`.replace(' de el ', ' del ') : '') }
  })
  return best
}

/** Por qué `uci` no resuelve el problema, sin contar la solución. `after` falta si la partida ya terminó. */
export function whyNot(fen: string, uci: string, solution: string[], after?: Eval): string {
  const chess = new Chess(fen)
  const me = chess.turn()
  const rival = me === 'w' ? 'b' : 'w'
  chess.move(uciToMove(uci))
  if (chess.isStalemate()) return 'Así tu rival se queda sin jugadas y es empate.'
  if (chess.isDraw()) return 'Así la partida termina en empate.'
  if (!after) return ''
  const mate = (after.mate ?? 0) * (me === 'w' ? 1 : -1)
  if (mate < 0) return 'Con esto tu rival puede darte jaque mate.'
  if (mate > 0) return payoff(fen, solution, me, true, true)?.mate ? 'Así también llegas al jaque mate, pero hay uno más rápido.' : 'Así también ganas, pero hay algo mejor.'
  const played = [uci, ...after.pv]
  const bad = payoff(fen, played, rival, false)
  if (bad && bad.gain > (payoff(fen, solution, rival, false, true)?.gain ?? 0)) return `Con esto tu rival gana ${bad.what}.`
  const good = payoff(fen, played, me, true)
  if (good) return `Así ganas ${good.what}, pero hay algo mejor.`
  const win = me === 'w' ? winPercent(after) : 100 - winPercent(after)
  if (win >= 65) return 'Sigues ganando, pero hay algo más fuerte.'
  const end = win > 35 ? 'no consigues ventaja' : 'te quedas en desventaja'
  return after.pv[0] ? `Tu rival puede ${inWords(chess.fen(), after.pv[0], false)} y ${end}.` : `Así ${end}.`
}

/** Jugadas del mate que tenías y dejaste pasar; 0 si no había o sigue igual de cerca. */
export function missedMate(m: MoveReview, before: Eval, after: Eval): number {
  const sign = m.color === 'w' ? 1 : -1
  const had = (before.mate ?? 0) * sign
  const left = (after.mate ?? 0) * sign
  if (had <= 0 || m.uci === m.bestUci || m.san.endsWith('#')) return 0
  // Un mate lejano solo importa si perderlo fue un error; uno corto, también si se alargó.
  return (left > 0 ? had <= 3 && left > had - 1 : had <= 5 || isMistake(m.cls)) ? had : 0
}

/** `text` corrige la jugada, `harm` dice qué le regala al rival y `why` qué consigue la mejor. */
export interface Idea { text: string; harm: string; why: string; line: string[]; done: string }

/** El porqué de un error tuyo y las jugadas que lo demuestran. */
export function ideaOf(m: MoveReview, before: Eval, after: Eval): Idea | null {
  const mate = missedMate(m, before, after)
  if (!m.bestUci || !(mate || m.cls === 'imprecision' || isMistake(m.cls))) return null
  const rival = m.color === 'w' ? 'b' : 'w'
  const played = [m.uci, ...after.pv]
  let good = payoff(m.before, before.pv, m.color, true)
  let bad = payoff(m.before, played, rival, false)
  // Solo explica el error lo que cambia entre tu jugada y la mejor.
  if (good && good.gain <= (payoff(m.before, played, m.color, true)?.gain ?? 0)) good = null
  const anyway = payoff(m.before, before.pv, rival, false)
  if (bad && bad.gain <= (anyway?.gain ?? 0)) bad = null
  const missed = mate > 0 || !!good?.mate
  const allowed = bad?.mate || m.motif === 'mate-permitido'

  const best = inWords(m.before, m.bestUci)
  const turns = (good?.at ?? 0) / 2
  const moves = mate || turns + 1
  const when = turns === 1 ? 'a la siguiente jugada' : `en ${turns} jugadas más`
  const harm = allowed ? 'Con esto tu rival puede darte jaque mate.' : bad ? `Con esto tu rival gana ${bad.what}.` : ''
  const chance = missed ? (moves === 1 ? `Pudiste ${best}.` : `Pudiste dar jaque mate en ${moves} jugadas. Empezaba por ${best}.`)
    : good?.at === 0 ? `Podías ${best} y salir ganando.`
    : good ? `Podías ${best}, y ${when} ganar ${good.what}.` : `Era mejor ${best}.`
  const line = before.pv.slice(0, good ? good.at + 1 : missed ? 5 : 3)
  return {
    text: missed ? `${chance} ${harm}`.trim() : harm || good ? `${harm} ${chance}`.trim() : explain(m, true),
    harm,
    why: missed ? (moves === 1 ? '' : `Así das jaque mate en ${moves} jugadas.`)
      : good ? (good.at ? `Así, ${when} ganas ${good.what}.` : `Así ganas ${good.what}.`)
      : allowed ? 'Así evitas el jaque mate.' : bad ? (anyway ? 'Así pierdes menos.' : `Así no pierdes ${bad.what}.`) : '',
    // Siempre termina con una jugada tuya.
    line: line.length % 2 ? line : line.slice(0, -1),
    done: good?.mate ? '¡Jaque mate! Por eso era la mejor jugada.'
      : missed ? 'Así ibas directo al jaque mate.'
      : good ? `¡Ganaste ${good.what}! Por eso era la mejor jugada.`
      : allowed ? 'Así evitabas el jaque mate.'
      : bad ? (anyway ? 'Así perdías menos.' : `Así no perdías ${bad.what}.`)
      : m.winBefore >= 65 ? 'Así seguías ganando.' : m.winBefore > 35 ? 'Así la partida seguía pareja.' : 'Así te defendías mejor.',
  }
}
