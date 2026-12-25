import { expect, it } from 'vitest'
import { isKey, playDelay } from '../src/lib/replay'

it('acelera poco a poco si la parada está lejos y frena al llegar', () => {
  const far = Array.from({ length: 20 }, (_, i) => playDelay(i, 20 - i))
  expect(far[0]).toBe(1000)
  expect(far[3]).toBeLessThan(far[1])
  expect(Math.min(...far)).toBe(260)
  expect(far[19]).toBe(1000)
  expect(playDelay(0, 1)).toBe(1000)
})

it('se detiene en tus errores y en los graves del rival', () => {
  expect(isKey({ color: 'w', cls: 'error' }, 'w')).toBe(true)
  expect(isKey({ color: 'b', cls: 'error' }, 'w')).toBe(false)
  expect(isKey({ color: 'b', cls: 'grave' }, 'w')).toBe(true)
  expect(isKey({ color: 'w', cls: 'imprecision' }, 'w')).toBe(false)
})
