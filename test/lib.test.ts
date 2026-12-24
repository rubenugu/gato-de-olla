import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { buildReview, classify, exercisesFrom, formatEval, gameAccuracy, materialSwing, parseGame, winPercent } from '../src/lib/analysis'
import { fromApi, fromPgn, isClosedMonth, openingFromUrl, splitPgn, type ApiGame } from '../src/lib/chesscom'
import { parseInfo } from '../src/lib/engine'
import { byClock, openingFamily, toCsv } from '../src/lib/patterns'
import { canWinOnTime, clkComment, formatClock, nextElo, parseControl, pickWeak } from '../src/lib/play'
import { formatSan } from '../src/lib/san'
import { grade, pickLesson, streak } from '../src/lib/srs'
import { bandOf, bandOrder, nextPuzzleElo } from '../src/lib/tactics'
import type { Eval, Exercise } from '../src/lib/types'

const PGN = `[Event "Live Chess"]
[White "rubenugu"]
[Black "rival"]
[Result "0-1"]
[TimeControl "180+2"]

1. f3 {[%clk 0:02:59.9]} 1... e5 {[%clk 0:03:01]} 2. g4 {[%clk 0:02:50]} 2... Qh4# {[%clk 0:03:00]} 0-1`

const api = (over: Partial<ApiGame> = {}): ApiGame => ({
  url: 'https://www.chess.com/game/live/1', pgn: PGN, end_time: 1, time_class: 'blitz', time_control: '180+2',
  rules: 'chess', eco: 'https://www.chess.com/openings/Barnes-Opening-Fools-Mate',
  white: { username: 'RubenUgu', rating: 700, result: 'checkmated' },
  black: { username: 'rival', rating: 710, result: 'win' }, ...over,
})
const ev = (cp: number, pv: string[] = []): Eval => ({ cp, mate: null, depth: 10, pv })

describe('chess.com', () => {
  it('detecta color, resultado y variantes', () => {
    const g = fromApi(api(), 'rubenugu')!
    expect([g.userColor, g.outcome, g.ending]).toEqual(['w', 'loss', 'jaque mate'])
    expect(fromApi(api(), 'RIVAL')!.outcome).toBe('win')
    expect(fromApi(api({ rules: 'chess960' }), 'rubenugu')).toBeNull()
  })
  it('lee el nombre de la apertura', () => {
    expect(openingFromUrl('https://www.chess.com/openings/Italian-Game-Two-Knights-Defense-4.Ng5')).toBe('Italian Game Two Knights Defense')
    expect(openingFromUrl(undefined)).toBe('Sin clasificar')
    expect(openingFamily('Sicilian Defense Najdorf Variation')).toBe('Sicilian Defense')
  })
  it('solo da por cerrado un mes pasado', () => {
    const now = new Date('2026-12-24T00:00:00Z')
    expect(isClosedMonth('x/games/2026/11', now)).toBe(true)
    expect(isClosedMonth('x/games/2026/12', now)).toBe(false)
  })
  it('separa varios PGN y reconoce al usuario', () => {
    expect(splitPgn(`${PGN}\n\n${PGN}`)).toHaveLength(2)
    expect(fromPgn(PGN, 'rubenugu', 'b').userColor).toBe('w')
  })
})

describe('análisis', () => {
  it('lee el reloj y calcula el tiempo usado con incremento', () => {
    const p = parseGame(PGN)
    expect(p.clocks).toEqual([179.9, 181, 170, 180])
    const evals = [ev(30, ['e2e4']), ev(-50, ['e7e5']), ev(-60, ['e2e4']), { cp: null, mate: -1, depth: 9, pv: ['d8h4'] }, { cp: null, mate: -1, depth: 99, pv: [] }]
    const r = buildReview(p, evals, '180+2')
    expect(r[0].spent).toBeCloseTo(2.1)
    expect(r[2].spent).toBeCloseTo(11.9)
    expect([r[2].cls, r[2].motif]).toEqual(['grave', 'mate-permitido'])
    expect([r[3].cls, r[3].drop]).toEqual(['mejor', 0])
    const game = fromApi(api(), 'rubenugu')!
    const analysis = { gameId: game.id, engine: 'lite' as const, depth: 10, createdAt: 0, evals, moves: r, accuracy: { w: gameAccuracy(r, evals, 'w'), b: gameAccuracy(r, evals, 'b') } }
    expect(analysis.accuracy.b).toBeGreaterThan(analysis.accuracy.w)
    expect(exercisesFrom(game, analysis).map((e) => e.playedSan)).toEqual(['g4'])
    expect(toCsv([{ game, analysis }]).split('\n')).toHaveLength(3)
    expect(byClock([{ game, analysis }])[0].moves).toBe(2)
  })
  it('interpreta evaluaciones negras con signo correcto', () => {
    expect(parseInfo('info depth 9 multipv 1 score cp 40 nodes 1 pv e7e5 g1f3', 'b')).toMatchObject({ cp: -40, pv: ['e7e5', 'g1f3'] })
    expect(parseInfo('info depth 9 score mate -2 pv e7e5', 'b')).toMatchObject({ mate: 2 })
    expect(parseInfo('info depth 9 score cp 40 lowerbound pv e7e5', 'w')).toBeNull()
  })
  it('usa una escala simétrica', () => {
    expect(winPercent(ev(0))).toBe(50)
    expect(winPercent(ev(200)) + winPercent(ev(-200))).toBeCloseTo(100)
    expect([classify(1, false), classify(7, false), classify(12, false), classify(40, false)]).toEqual(['excelente', 'imprecision', 'error', 'grave'])
    expect([formatEval(ev(-130)), formatEval({ cp: null, mate: -3 })]).toEqual(['−1.3', 'M3'])
  })
  it('mide el material de una línea', () => {
    expect(materialSwing('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1', ['d1d5'], 'w')).toBe(9)
  })
})

describe('hábitos y juego', () => {
  const ex = { id: 'a', due: 0, box: 2, attempts: 0, correct: 0, winBefore: 50 } as Exercise
  it('espacia los aciertos y reinicia los fallos', () => {
    expect(grade(ex, true, 0)).toMatchObject({ box: 3, due: 7 * 86_400_000 })
    expect(grade(ex, false, 0)).toMatchObject({ box: 0, due: 0 })
    expect(pickLesson([ex, { ...ex, id: 'b', due: 9e15 }])).toHaveLength(1)
  })
  it('mantiene la racha de ayer', () => {
    const p = { beans: 20, byDay: { '2026-12-22': 10, '2026-12-23': 10 } }
    expect(streak(p, new Date(2026, 11, 24))).toBe(2)
    expect(streak(p, new Date(2026, 11, 26))).toBe(0)
  })
  it('el rival débil siempre juega legal', () => {
    const c = new Chess()
    const legal = c.moves({ verbose: true }).map((m) => m.from + m.to)
    const lines = [{ ...ev(30, ['e2e4']), multipv: 1 }, { ...ev(-90, ['f2f3']), multipv: 2 }]
    for (let i = 0; i < 200; i++) expect(legal).toContain(pickWeak(lines, legal, 400, 'w'))
    expect([nextElo(400, 'loss'), nextElo(800, 'win')]).toEqual([400, 850])
  })
  it('lleva el reloj en el formato de chess.com', () => {
    expect(parseControl('180+2')).toEqual({ base: 180_000, inc: 2000 })
    expect([formatClock(61_000), formatClock(9_840), formatClock(-5)]).toEqual(['1:01', '0:09.8', '0:00.0'])
    expect(parseGame(`1. e4 {${clkComment(179_900)}} *`).clocks).toEqual([179.9])
    expect(canWinOnTime('4k3/8/8/8/8/8/8/4KB2 w - - 0 1', 'w')).toBe(false)
    expect(canWinOnTime('4k3/7p/8/8/8/8/8/4K3 w - - 0 1', 'b')).toBe(true)
  })
  it('ajusta el nivel de táctica', () => {
    expect([bandOf(100), bandOf(849), bandOf(9999)]).toEqual([400, 800, 2300])
    expect(bandOrder(850).slice(0, 1)).toEqual([800])
    expect(nextPuzzleElo(800, 800, true)).toBe(816)
    expect(nextPuzzleElo(400, 400, false)).toBe(400)
  })
  it('traduce la notación', () => {
    expect(['Nxf3+', 'e8=Q#', 'O-O', 'Rad1'].map((s) => formatSan(s, 'es'))).toEqual(['Cxf3+', 'e8=D#', 'O-O', 'Tad1'])
  })
})
