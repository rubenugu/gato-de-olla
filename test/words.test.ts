import { expect, it } from 'vitest'
import type { MoveReview } from '../src/lib/types'
import { explain, inWords } from '../src/lib/words'

it('cuenta las jugadas con palabras', () => {
  expect(inWords('4k3/8/8/6p1/5B2/8/8/4K3 b - - 0 1', 'g5f4')).toBe('tomar el alfil con tu peón')
  expect(inWords('4k3/8/8/6p1/5B2/8/8/4K3 b - - 0 1', 'g5f4', false)).toBe('tomar tu alfil con su peón')
  expect(inWords('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8q')).toBe('avanzar tu peón, convertirlo en dama y dar jaque')
  expect(inWords('4k3/8/8/8/8/8/8/4K2R w K - 0 1', 'e1g1')).toBe('hacer el enroque')
  expect(inWords('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8')).toBe('mover tu torre y dar jaque mate')
})

it('corrige solo tus jugadas y no usa notación', () => {
  const m = { before: '4k3/8/8/6p1/5B2/8/8/4K3 b - - 0 1', uci: 'e8d7', san: 'Kd7', bestUci: 'g5f4', bestSan: 'gxf4', cls: 'grave', motif: 'tactica', winBefore: 65, winAfter: 8 } as MoveReview
  expect(explain(m, true)).toBe('Podías ganar piezas y se te pasó. Era mejor tomar el alfil con tu peón. Ibas ganando y ahora vas perdiendo.')
  expect(explain(m, false)).toBe('Tu rival decidió mover su rey.')
})
