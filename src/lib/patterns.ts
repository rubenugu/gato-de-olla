import { isMistake } from './analysis'
import type { Analysis, Game, Motif, MoveReview, Phase } from './types'

export interface Reviewed { game: Game; analysis: Analysis }

export interface OpeningRow { name: string; games: number; win: number; draw: number; loss: number; score: number }

/** Agrupa variantes por la familia de la apertura. */
export function openingFamily(name: string): string {
  const m = name.match(/^(.*?\b(?:Defense|Opening|Game|Gambit|System|Attack|Pawn)\b)/)
  return m ? m[1] : name
}

export function openingTable(games: Game[]): OpeningRow[] {
  const map = new Map<string, OpeningRow>()
  for (const g of games) {
    const name = openingFamily(g.opening)
    if (name === 'Sin clasificar') continue
    const row = map.get(name) ?? { name, games: 0, win: 0, draw: 0, loss: 0, score: 0 }
    row.games++
    row[g.outcome]++
    map.set(name, row)
  }
  return [...map.values()]
    .map((r) => ({ ...r, score: ((r.win + r.draw / 2) / r.games) * 100 }))
    .sort((a, b) => b.games - a.games)
}

const mine = (r: Reviewed) => r.analysis.moves.filter((m) => m.color === r.game.userColor)

export interface Rate { key: string; moves: number; errors: number; rate: number }

function rate(key: string, moves: MoveReview[]): Rate {
  const errors = moves.filter((m) => isMistake(m.cls)).length
  return { key, moves: moves.length, errors, rate: moves.length ? (errors / moves.length) * 100 : 0 }
}

export function byPhase(reviewed: Reviewed[]): Rate[] {
  const all = reviewed.flatMap(mine)
  return (['apertura', 'medio', 'final'] as Phase[]).map((p) => rate(p, all.filter((m) => m.phase === p)))
}

export function byMotif(reviewed: Reviewed[]): { motif: Motif; count: number }[] {
  const counts = new Map<Motif, number>()
  for (const m of reviewed.flatMap(mine)) if (m.motif) counts.set(m.motif, (counts.get(m.motif) ?? 0) + 1)
  return [...counts].map(([motif, count]) => ({ motif, count })).sort((a, b) => b.count - a.count)
}

/** Errores según la fracción de reloj que quedaba. Las partidas por correspondencia no cuentan. */
export function byClock(reviewed: Reviewed[]): Rate[] {
  const buckets: [string, number, number][] = [
    ['Más de la mitad', 0.5, Infinity], ['Entre 20% y 50%', 0.2, 0.5], ['Menos de 20%', -1, 0.2],
  ]
  const timed = reviewed.flatMap((r) => {
    const base = Number(r.game.timeControl.match(/^(\d+)/)?.[1])
    if (!base || r.game.timeClass === 'daily') return []
    return mine(r).filter((m) => m.clock !== undefined).map((m) => ({ m, left: m.clock! / base }))
  })
  return buckets.map(([key, lo, hi]) => rate(key, timed.filter((t) => t.left > lo && t.left <= hi).map((t) => t.m)))
}

export function accuracyTrend(reviewed: Reviewed[]): { game: Game; value: number }[] {
  return [...reviewed]
    .sort((a, b) => a.game.endTime - b.game.endTime)
    .map((r) => ({ game: r.game, value: r.analysis.accuracy[r.game.userColor] }))
}

/** El hallazgo más útil, o null si aún hay pocas partidas para afirmarlo. */
export function headline(reviewed: Reviewed[]): { text: string; motif?: Motif; phase?: Phase } | null {
  if (reviewed.length < 3) return null
  const motif = byMotif(reviewed)[0]
  const phases = byPhase(reviewed).filter((p) => p.moves >= 20).sort((a, b) => b.rate - a.rate)
  if (!motif) return { text: 'No cometiste errores en las partidas analizadas. Prueba con más partidas.' }
  const names: Record<Motif, string> = {
    'mate-permitido': 'permitir ataques de mate', 'mate-perdido': 'dejar pasar mates a tu favor',
    material: 'perder material', tactica: 'no ver tácticas a tu favor', posicional: 'errores posicionales',
  }
  const phaseNames: Record<Phase, string> = { apertura: 'la apertura', medio: 'el medio juego', final: 'los finales' }
  const phase = phases[0]?.errors ? (phases[0].key as Phase) : undefined
  return {
    text: `Lo que más se repite es ${names[motif.motif]}${phase ? `, y donde más fallas es en ${phaseNames[phase]}` : ''}.`,
    motif: motif.motif, phase,
  }
}

/** Una fila por jugada, lista para pandas. */
export function toCsv(reviewed: Reviewed[]): string {
  const cols = ['partida', 'fecha', 'ritmo', 'control_tiempo', 'apertura', 'color', 'resultado', 'rating_propio',
    'rating_rival', 'jugada_n', 'san', 'mejor_san', 'clase', 'tipo_error', 'fase', 'prob_antes', 'prob_despues',
    'caida', 'reloj_s', 'usado_s']
  const q = (v: unknown) => (v === undefined || v === null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))
  const rows = reviewed.flatMap(({ game: g, analysis }) => {
    const me = g.userColor === 'w' ? g.white : g.black
    const rival = g.userColor === 'w' ? g.black : g.white
    return mine({ game: g, analysis }).map((m) => [
      g.id, new Date(g.endTime * 1000).toISOString(), g.timeClass, g.timeControl, g.opening,
      g.userColor === 'w' ? 'blancas' : 'negras',
      { win: 'victoria', loss: 'derrota', draw: 'tablas' }[g.outcome], me.rating, rival.rating,
      Math.ceil(m.ply / 2), m.san, m.bestSan, m.cls, m.motif, m.phase, m.winBefore.toFixed(1),
      m.winAfter.toFixed(1), m.drop.toFixed(1), m.clock, m.spent?.toFixed(1),
    ].map(q).join(','))
  })
  return [cols.join(','), ...rows].join('\n')
}
