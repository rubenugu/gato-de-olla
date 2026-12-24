import { CLASS_INFO } from './analysis'
import { formatSan } from './san'
import type { Game, MoveReview } from './types'

const TIME_CLASS: Record<string, string> = {
  rapid: 'Rápida', blitz: 'Blitz', bullet: 'Bala', daily: 'Diaria', local: 'Contra Canela', pgn: 'PGN',
}
export const timeClassLabel = (c: string) => TIME_CLASS[c] ?? c
export const OUTCOME = { win: 'Ganaste', loss: 'Perdiste', draw: 'Tablas' }

export const rivalOf = (g: Game) => (g.userColor === 'w' ? g.black : g.white)
export const meOf = (g: Game) => (g.userColor === 'w' ? g.white : g.black)
export const shortDate = (s: number) =>
  new Date(s * 1000).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })

/** Explicación breve de una jugada, en segunda persona si es tuya. */
export function explain(m: MoveReview, isUser: boolean, notation: 'es' | 'en'): string {
  const san = formatSan(m.san, notation)
  const best = m.bestSan ? formatSan(m.bestSan, notation) : ''
  const better = best && m.cls !== 'mejor' ? ` Era mejor ${best}.` : ''
  if (m.san.endsWith('#')) return `${san} es jaque mate.`
  if (m.cls === 'mejor') return `${san} es la jugada que elige Stockfish.`
  if (m.cls === 'excelente' || m.cls === 'buena') return `${san} mantiene la posición casi igual.${better}`
  const who = isUser ? 'Tu' : 'Su'
  const loss = `${who} probabilidad de ganar bajó de ${Math.round(m.winBefore)}% a ${Math.round(m.winAfter)}%.`
  if (m.cls === 'imprecision') return `${san} es una imprecisión. ${loss}${better}`
  const why: Record<string, string> = {
    'mate-permitido': 'permite un ataque de mate', 'mate-perdido': 'deja pasar un mate',
    material: 'pierde material', tactica: 'deja pasar una táctica que ganaba material',
    posicional: 'empeora la posición aunque no pierde material de inmediato',
  }
  return `${CLASS_INFO[m.cls].label}: ${san} ${why[m.motif ?? 'posicional']}. ${loss}${better}`
}
