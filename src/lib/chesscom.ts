import type { Color, Game, Outcome } from './types'

const API = 'https://api.chess.com/pub/player'
const DRAWS = new Set([
  'agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient',
])
const ENDINGS: Record<string, string> = {
  checkmated: 'jaque mate', resigned: 'abandono', timeout: 'tiempo', abandoned: 'partida abandonada',
  agreed: 'acuerdo', repetition: 'repetición', stalemate: 'ahogado', insufficient: 'material insuficiente',
  '50move': 'regla de 50 jugadas', timevsinsufficient: 'tiempo contra material insuficiente',
}

export interface ApiGame {
  url: string
  pgn?: string
  end_time: number
  time_class: string
  time_control: string
  rules: string
  eco?: string
  white: { username: string; rating: number; result: string }
  black: { username: string; rating: number; result: string }
}

export class ChessComError extends Error {}

async function getJson<T>(url: string, attempt = 0): Promise<T> {
  let res: Response
  try {
    res = await fetch(url)
  } catch {
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
      return getJson(url, attempt + 1)
    }
    throw new ChessComError('No hubo respuesta de chess.com. Revisa tu conexión o pega el PGN de la partida.')
  }
  if (res.status === 429 && attempt < 3) {
    await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)))
    return getJson(url, attempt + 1)
  }
  if (res.status === 404) throw new ChessComError('chess.com no encontró ese usuario. Revisa cómo está escrito en Ajustes.')
  if (!res.ok) throw new ChessComError(`chess.com respondió con el error ${res.status}. Intenta de nuevo en unos minutos.`)
  return res.json() as Promise<T>
}

/** URLs de los meses con partidas, del más reciente al más antiguo. */
export async function fetchArchives(username: string): Promise<string[]> {
  const user = encodeURIComponent(username.trim().toLowerCase())
  const data = await getJson<{ archives: string[] }>(`${API}/${user}/games/archives`)
  return [...data.archives].reverse()
}

export async function fetchMonth(url: string, username: string): Promise<Game[]> {
  const data = await getJson<{ games: ApiGame[] }>(url)
  return data.games.map((g) => fromApi(g, username)).filter((g): g is Game => g !== null)
}

/** Un mes ya cerrado no cambia, así que se descarga una sola vez. */
export function isClosedMonth(url: string, now = new Date()): boolean {
  const m = url.match(/(\d{4})\/(\d{2})$/)
  if (!m) return false
  // Un día de margen porque la API tarda en actualizarse.
  return now.getTime() > Date.UTC(Number(m[1]), Number(m[2]), 2)
}

export function openingFromUrl(url?: string): string {
  if (!url) return 'Sin clasificar'
  const slug = decodeURIComponent(url.split('/').pop() ?? '')
  const name = slug.split(/-\d+\.|\.\.\.|-with-/)[0].replace(/-/g, ' ').trim()
  return !name || name === 'Undefined' ? 'Sin clasificar' : name
}

export function fromApi(g: ApiGame, username: string): Game | null {
  if (g.rules !== 'chess' || !g.pgn) return null
  const userColor: Color = g.black.username.toLowerCase() === username.trim().toLowerCase() ? 'b' : 'w'
  const mine = userColor === 'w' ? g.white.result : g.black.result
  const other = userColor === 'w' ? g.black.result : g.white.result
  const outcome: Outcome = mine === 'win' ? 'win' : DRAWS.has(mine) ? 'draw' : 'loss'
  const reason = outcome === 'win' ? other : mine
  return {
    id: g.url,
    source: 'chesscom',
    pgn: g.pgn,
    endTime: g.end_time,
    timeClass: g.time_class,
    timeControl: g.time_control,
    white: { name: g.white.username, rating: g.white.rating },
    black: { name: g.black.username, rating: g.black.rating },
    userColor,
    outcome,
    ending: ENDINGS[reason] ?? reason,
    opening: openingFromUrl(g.eco ?? header(g.pgn, 'ECOUrl')),
  }
}

export function header(pgn: string, key: string): string | undefined {
  return pgn.match(new RegExp(`\\[${key}\\s+"([^"]*)"\\]`))?.[1]
}

export function splitPgn(text: string): string[] {
  return text.replace(/\r/g, '').split(/\n(?=\[Event )/).map((s) => s.trim()).filter(Boolean)
}

function hash(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return h.toString(36)
}

export function fromPgn(pgn: string, username: string, fallback: Color, source: 'pgn' | 'local' = 'pgn'): Game {
  const white = header(pgn, 'White') ?? 'Blancas'
  const black = header(pgn, 'Black') ?? 'Negras'
  const me = username.trim().toLowerCase()
  const userColor: Color = white.toLowerCase() === me ? 'w' : black.toLowerCase() === me ? 'b' : fallback
  const result = header(pgn, 'Result') ?? pgn.match(/(1-0|0-1|1\/2-1\/2)\s*$/)?.[1] ?? '*'
  const outcome: Outcome =
    result === '1-0' ? (userColor === 'w' ? 'win' : 'loss')
    : result === '0-1' ? (userColor === 'b' ? 'win' : 'loss')
    : 'draw'
  const date = header(pgn, 'UTCDate') ?? header(pgn, 'Date')
  const parsed = date ? Date.parse(date.replace(/\./g, '-')) : NaN
  const link = header(pgn, 'Link')
  const num = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : null)
  return {
    id: link ?? `${source}-${hash(pgn)}`,
    source,
    pgn,
    endTime: Number.isNaN(parsed) ? Math.floor(Date.now() / 1000) : parsed / 1000,
    timeClass: source === 'local' ? 'local' : 'pgn',
    timeControl: header(pgn, 'TimeControl') ?? '-',
    white: { name: white, rating: num(header(pgn, 'WhiteElo')) },
    black: { name: black, rating: num(header(pgn, 'BlackElo')) },
    userColor,
    outcome,
    ending: header(pgn, 'Termination') ?? '',
    opening: header(pgn, 'ECOUrl') ? openingFromUrl(header(pgn, 'ECOUrl')) : header(pgn, 'Opening') ?? 'Sin clasificar',
  }
}
