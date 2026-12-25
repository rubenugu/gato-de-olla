import { expect, it } from 'vitest'
import { ideaOf, payoff } from '../src/lib/idea'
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
