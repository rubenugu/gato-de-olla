import { isMistake } from './analysis'
import type { Color, MoveReview } from './types'

/** Donde la revisión se detiene sola: tus errores y los errores graves del rival. */
export const isKey = (m: Pick<MoveReview, 'color' | 'cls'>, user: Color) => (m.color === user ? isMistake(m.cls) : m.cls === 'grave')

/** Milisegundos antes de la siguiente jugada: acelera si la parada está lejos y frena al acercarse. */
export const playDelay = (done: number, left: number) => Math.max(260, Math.round(1000 / (1 + 0.35 * Math.min(done, left - 1))))
