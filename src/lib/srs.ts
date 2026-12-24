import type { Exercise, Progress } from './types'

/** Días de espera según la caja en la que quede el ejercicio. */
export const INTERVALS = [0, 1, 3, 7, 16, 35]
const DAY = 86_400_000

export function grade(ex: Exercise, ok: boolean, now = Date.now()): Exercise {
  const box = ok ? Math.min(ex.box + 1, INTERVALS.length - 1) : 0
  return {
    ...ex, box, due: now + INTERVALS[box] * DAY,
    attempts: ex.attempts + 1, correct: ex.correct + (ok ? 1 : 0),
  }
}

export const isDue = (ex: Exercise, now = Date.now()) => ex.due <= now

/** Primero los repasos vencidos, luego los nuevos, con los errores más caros antes. */
export function pickLesson(all: Exercise[], size = 6, now = Date.now()): Exercise[] {
  return all
    .filter((e) => isDue(e, now))
    .sort((a, b) => Number(b.attempts > 0) - Number(a.attempts > 0) || a.due - b.due || b.winBefore - a.winBefore)
    .slice(0, size)
}

export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Días seguidos con granos. Si hoy aún no hay, la racha de ayer sigue viva. */
export function streak(p: Progress, today = new Date()): number {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12)
  if (!p.byDay[dayKey(d)]) d.setDate(d.getDate() - 1)
  let n = 0
  while (p.byDay[dayKey(d)]) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}

export function addBeans(p: Progress, amount: number, today = new Date()): Progress {
  const k = dayKey(today)
  return { beans: p.beans + amount, byDay: { ...p.byDay, [k]: (p.byDay[k] ?? 0) + amount } }
}
