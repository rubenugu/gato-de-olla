import { Chess } from 'chess.js'
import { expect, it } from 'vitest'
import { blocked, track } from '../src/lib/pieces'

const find = (list: ReturnType<typeof track>, sq: string) => list.find((p) => p.sq === sq && !p.out)

it('sigue a la misma pieza al mover, tomar, enrocar, coronar y regresar', () => {
  const c = new Chess()
  let list = track([], c)
  const step = (uci: string) => {
    const id = find(list, uci.slice(0, 2))!.id
    c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    list = track(list, c, uci)
    expect(find(list, uci.slice(2, 4))!.id).toBe(id)
  }
  step('e2e4'); step('d7d5')
  const victim = find(list, 'd5')!.id
  step('e4d5')
  expect(list.find((p) => p.out)!.id).toBe(victim)
  c.undo()
  list = track(list, c, 'd7d5')
  expect(find(list, 'd5')!.id).toBe(victim)

  c.load('7k/4P3/8/8/8/8/8/4K2R w K - 0 1')
  list = track([], c)
  const rook = find(list, 'h1')!.id
  step('e1g1')
  expect(find(list, 'f1')!.id).toBe(rook)
  step('h8h7'); step('e7e8q')
  expect(list.some((p) => p.out)).toBe(false)
  expect(new Set(list.map((p) => p.id)).size).toBe(list.length)
})

it('marca lo que estorba y lo que dejaría al rey en jaque', () => {
  expect(blocked(new Chess(), 'g1')).toEqual(['e2'])
  expect(blocked(new Chess(), 'a1').sort()).toEqual(['a2', 'b1'])
  expect(blocked(new Chess(), 'e2').sort()).toEqual(['d3', 'f3'])
  // El alfil está clavado: solo puede moverse sobre la columna, y ahí no llega.
  expect(blocked(new Chess('4r2k/8/8/8/8/8/4B3/4K3 w - - 0 1'), 'e2')).toHaveLength(9)
})
