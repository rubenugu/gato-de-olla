import { expect, it } from 'vitest'
import { ideaOf, missedMate, payoff, whyNot } from '../src/lib/idea'
import type { Eval, MoveReview } from '../src/lib/types'

const ev = (pv: string): Eval => ({ cp: 0, mate: null, depth: 16, pv: pv.split(' ') })
const START = '4k2r/RP6/8/8/4n1K1/1r5n/8/RN6 w k - 0 1'
const move = { before: START, san: 'b8=Q+', uci: 'b7b8q', bestUci: 'a7a8', color: 'w', cls: 'grave', motif: 'tactica', winBefore: 50, winAfter: 20 } as MoveReview

it('dice qué se ganaba y lleva hasta esa jugada', () => {
  const idea = ideaOf(move, ev('a7a8 e8e7 a8h8 b3b7 h8h3'), ev('b3b8 g4f3'))!
  expect(idea.text).toMatch(/^Podías mover tu torre y dar jaque, y .* ganar la torre/)
  expect(idea.line.slice(0, 3)).toEqual(['a7a8', 'e8e7', 'a8h8'])
  expect(idea.line.length % 2).toBe(1)
})

it('cancela cambios parejos y no cuenta capturas que se recuperan', () => {
  // Alfil por caballo defendido: nadie gana nada.
  expect(payoff('4k3/1p6/2n5/8/B7/8/8/4K3 w - - 0 1', ['a4c6', 'b7c6', 'e1e2'], 'w', true)).toBeNull()
  // La torre cae sin que la recuperen.
  expect(payoff('4k3/8/8/8/8/8/r7/R3K3 w - - 0 1', ['a1a2', 'e8e7'], 'w', true)).toMatchObject({ at: 0, what: 'la torre' })
  // Contada desde tu lado.
  expect(payoff('4k3/8/8/8/8/8/r7/R3K3 b - - 0 1', ['a2a1', 'e1e2'], 'b', false)).toMatchObject({ at: 0, what: 'tu torre' })
})

it('sin piezas ni mate de por medio usa la explicación general', () => {
  const quiet = { ...move, before: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', uci: 'e1d1', bestUci: 'e2e4', motif: 'posicional' } as MoveReview
  const idea = ideaOf(quiet, ev('e2e4 e8e7 e4e5'), ev('e8e7'))!
  expect(idea.text).toContain('No pierdes piezas')
  expect(idea.line).toHaveLength(3)
})

it('avisa del mate que se pasó, aunque la jugada fuera buena', () => {
  const m = { before: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', uci: 'g1f3', san: 'Nf3', bestUci: 'd1h5', color: 'w', cls: 'excelente' } as MoveReview
  const mate = { ...ev('d1h5 b8c6 f1c4 g8f6 h5f7'), mate: 3 }
  const idea = ideaOf(m, mate, ev('b8c6'))!
  expect(idea.text).toBe('Pudiste dar jaque mate en 3 jugadas. Empezaba por mover tu dama.')
  expect(idea.line).toHaveLength(5)
  expect(idea.done).toContain('¡Jaque mate!')
  // Sigue igual de cerca, o era un mate lejano que no cambió la partida: no hay aviso.
  expect(missedMate(m, mate, { ...ev('b8c6'), mate: 2 })).toBe(0)
  expect(missedMate(m, { ...mate, mate: 9 }, ev('b8c6'))).toBe(0)
  expect(missedMate(m, { ...mate, mate: -3 }, ev('b8c6'))).toBe(0)
  expect(ideaOf({ ...m, before: '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', uci: 'e1e2', bestUci: 'a1a8' }, { ...ev('a1a8'), mate: 1 }, ev('g7g6'))!.text).toBe('Pudiste mover tu torre y dar jaque mate.')
})

it('no promete salvar una pieza que también se pierde con la mejor jugada', () => {
  const f = 'r1b1kbnr/pppp1ppp/8/4N1q1/2BnP3/8/PPPP1PPP/RNBQK2R w KQkq - 1 5'
  const m = { before: f, uci: 'a2a3', san: 'a3', bestUci: 'c4f7', color: 'w', cls: 'grave' } as MoveReview
  const idea = ideaOf(m, ev('c4f7 e8d8 e1g1 g5e5 c2c3 d4e6'), ev('g5e5 d2d3 g8f6 b1c3'))!
  expect(idea.harm).toBe('Con esto tu rival gana tu caballo.')
  expect(idea.why).toBe('Así pierdes menos.')
  expect(payoff(f, ['c4f7', 'e8d8', 'e1g1', 'g5e5', 'c2c3', 'd4e6'], 'b', false)?.what).toBe('tu caballo a cambio del peón')
})

it('un cambio de damas a media línea no esconde lo que se ganó', () => {
  const f = 'r1b1kbnr/pppp1ppp/8/4N1q1/2BnP3/P7/1PPP1PPP/RNBQK2R b KQkq - 0 5'
  const line = 'g5e5 d2d3 g8f6 c2c3 d4e6 e1g1 e5h5 d1h5 f6h5 f2f4 c7c6'.split(' ')
  expect(payoff(f, line, 'b', false)).toMatchObject({ at: 0, gain: 3, what: 'tu caballo' })
  // Torre por alfil: se nombra lo que costó.
  expect(payoff('4k3/3r4/8/8/B7/8/8/4K3 w - - 0 1', ['a4d7', 'e8d7', 'e1e2'], 'w', true)).toMatchObject({ at: 0, gain: 2, what: 'la torre a cambio de tu alfil' })
})

it('en táctica dice por qué falló la jugada', () => {
  const at = (pv: string, cp = 0, mate: number | null = null): Eval => ({ cp: mate === null ? cp : null, mate, depth: 14, pv: pv.split(' ') })
  // La dama se deja tomar por la torre.
  const q = '3rk3/8/8/8/8/8/3Q4/4K3 w - - 0 1'
  expect(whyNot(q, 'd2d7', ['d2d8'], at('d8d7 e1e2 d7d6', -500))).toBe('Con esto tu rival gana tu dama.')
  expect(whyNot(q, 'd2e2', ['d2d8'], at('e8f8 e2f2 f8g8', 0))).toBe('Tu rival puede mover su rey y no consigues ventaja.')
  expect(whyNot(q, 'd2e2', ['d2d8'], at('e8f8', 0, -3))).toContain('puede darte jaque mate')
  // Con las negras, el signo se invierte.
  expect(whyNot('4k3/3q4/8/8/8/8/8/3RK3 b - - 0 1', 'd7e7', ['d7d1'], at('e1f1', 0, -4))).toBe('Así también ganas, pero hay algo mejor.')
  const m = '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1'
  expect(whyNot(m, 'g1g2', ['g1g7'], at('h8h7', 0, 1))).toContain('uno más rápido')
  expect(whyNot(m, 'g1g6', ['g1g7'])).toContain('es empate')
})
