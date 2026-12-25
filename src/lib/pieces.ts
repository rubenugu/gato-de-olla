import type { Chess, Color, PieceSymbol, Square } from 'chess.js'

export interface Piece { id: number; code: string; sq: string; out?: boolean }

/** Conserva la identidad de cada pieza entre dos posiciones para poder animarla. */
export function track(prev: Piece[], chess: Chess, lastMove = ''): Piece[] {
  const want = new Map<string, string>()
  for (const p of chess.board().flat()) if (p) want.set(p.square, p.color + p.type.toUpperCase())
  const next = prev.filter((p) => !p.out && want.get(p.sq) === p.code)
  for (const p of next) want.delete(p.sq)
  const loose = prev.filter((p) => !next.includes(p))
  const take = (test: (p: Piece) => boolean) => {
    const i = loose.findIndex(test)
    return i < 0 ? undefined : loose.splice(i, 1)[0]
  }
  let id = Math.max(-1, ...prev.map((p) => p.id))
  for (const [sq, code] of want) {
    const from = lastMove.slice(0, 2)
    const p = take((x) => !x.out && x.code === code && x.sq === from)
      ?? take((x) => !x.out && x.code === code)
      // Coronación: el peón que llega es la misma pieza.
      ?? (sq === lastMove.slice(2, 4) ? take((x) => !x.out && x.sq === from && x.code[0] === code[0]) : undefined)
      // Al regresar una jugada, la pieza tomada vuelve a su casilla.
      ?? take((x) => !!x.out && x.code === code && x.sq === sq)
    next.push({ id: p?.id ?? ++id, code, sq })
  }
  const gone = loose.filter((p) => !p.out)
  // Más de una pieza menos no es una jugada, es otra posición.
  if (gone.length === 1) next.push({ ...gone[0], out: true })
  // El orden fijo evita que el navegador reinicie las animaciones.
  return next.sort((a, b) => a.id - b.id)
}

const LINES: Record<'r' | 'b' | 'n', number[][]> = {
  r: [[0, 1], [0, -1], [1, 0], [-1, 0]],
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  n: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]],
}

/** Casillas a las que la pieza iría por su forma de moverse, pero algo se lo impide. */
export function blocked(chess: Chess, from: Square): string[] {
  const piece = chess.get(from)
  if (!piece) return []
  const col = from.charCodeAt(0) - 97
  const row = Number(from[1])
  const at = (c: number, r: number) => (c >= 0 && c < 8 && r >= 1 && r <= 8 ? ((String.fromCharCode(97 + c) + r) as Square) : null)
  const reach: string[] = []
  if (piece.type === 'p') {
    const up = piece.color === 'w' ? 1 : -1
    const steps = [at(col, row + up), at(col - 1, row + up), at(col + 1, row + up), row === (up > 0 ? 2 : 7) ? at(col, row + 2 * up) : null]
    reach.push(...steps.filter((s) => s !== null))
  } else {
    const lines = piece.type === 'q' || piece.type === 'k' ? [...LINES.r, ...LINES.b] : LINES[piece.type]
    const far = piece.type === 'k' || piece.type === 'n' ? 1 : 7
    for (const [dc, dr] of lines) {
      for (let i = 1; i <= far; i++) {
        const s = at(col + dc * i, row + dr * i)
        if (!s) break
        reach.push(s)
        if (chess.get(s)) break
      }
    }
  }
  const legal = new Set<string>(chess.moves({ square: from, verbose: true }).map((m) => m.to))
  return reach.filter((s) => !legal.has(s))
}

const NAMES: Record<PieceSymbol, string> = { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' }
export function pieceName(type: PieceSymbol, color: Color) {
  const end = type === 'r' || type === 'q' ? 'a' : 'o'
  return `${NAMES[type]} ${color === 'w' ? 'blanc' : 'negr'}${end}`
}
