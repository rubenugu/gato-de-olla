import { Chess, type Square } from 'chess.js'
import { useEffect, useMemo, useState } from 'react'
import { Chessboard, type PieceRenderObject } from 'react-chessboard'
import { CLASS_INFO } from '../lib/analysis'
import type { Color, MoveClass } from '../lib/types'

export const ARROW = { mejor: '#1f8a5b', jugada: '#c2452f', motor: '#1f5fae' }

/** Piezas de barro modeladas en 3D; se regeneran con tools/piezas.html. */
const PIECES: PieceRenderObject = Object.fromEntries(['w', 'b'].flatMap((c) => [...'KQRBNP'].map((p) => [
  c + p, () => <img className="piece" src={`./piezas/${c}${p}.webp`} alt="" draggable={false} />,
])))

interface Props {
  fen: string
  orientation: Color
  onMove?: (uci: string) => void
  /** Color que se puede mover; si falta, mueve quien tenga el turno. */
  movable?: Color
  lastMove?: string
  arrows?: { uci: string; color: string }[]
  mark?: { square: string; cls: MoveClass }
  hint?: string
}

const PROMOTIONS: [string, string][] = [['q', 'Dama'], ['r', 'Torre'], ['b', 'Alfil'], ['n', 'Caballo']]

export function Board({ fen, orientation, onMove, movable, lastMove, arrows = [], mark, hint }: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)
  const chess = useMemo(() => new Chess(fen), [fen])
  useEffect(() => {
    setSelected(null)
    setPromotion(null)
  }, [fen])

  const canMove = !!onMove && (!movable || movable === chess.turn())
  const targets = useMemo(
    () => (selected ? chess.moves({ square: selected as Square, verbose: true }) : []), [chess, selected])

  const tryMove = (from: string, to: string): boolean => {
    if (!canMove) return false
    const found = chess.moves({ square: from as Square, verbose: true }).filter((m) => m.to === to)
    if (!found.length) return false
    if (found[0].promotion) {
      setPromotion({ from, to })
      return false
    }
    onMove!(from + to)
    return true
  }

  const styles: Record<string, React.CSSProperties> = {}
  if (lastMove) for (const s of [lastMove.slice(0, 2), lastMove.slice(2, 4)]) styles[s] = { background: 'rgba(242,160,61,.62)' }
  if (hint) styles[hint] = { boxShadow: 'inset 0 0 0 5px #1f5fae' }
  if (selected) styles[selected] = { background: 'rgba(31,95,174,.45)' }
  for (const t of targets) {
    styles[t.to] = {
      ...styles[t.to],
      backgroundImage: t.captured
        ? 'radial-gradient(circle, transparent 56%, rgba(18,56,106,.55) 58%)'
        : 'radial-gradient(circle, rgba(18,56,106,.5) 17%, transparent 19%)',
    }
  }

  let markPos: React.CSSProperties | null = null
  if (mark) {
    const col = mark.square.charCodeAt(0) - 97
    const row = 8 - Number(mark.square[1])
    const [x, y] = orientation === 'w' ? [col, row] : [7 - col, 7 - row]
    markPos = { left: `${Math.min((x + 1) * 12.5 - 3.4, 94)}%`, top: `${Math.max(y * 12.5 - 2.4, 0)}%` }
  }

  return (
    <div className="board">
      <Chessboard
        options={{
          position: fen,
          boardOrientation: orientation === 'w' ? 'white' : 'black',
          pieces: PIECES,
          boardStyle: { background: 'none' },
          lightSquareStyle: { backgroundColor: 'rgba(238,215,176,.93)' },
          darkSquareStyle: { backgroundColor: 'rgba(150,92,52,.86)' },
          lightSquareNotationStyle: { color: '#7a4a26' },
          darkSquareNotationStyle: { color: '#fff3e0' },
          squareStyles: styles,
          animationDurationInMs: 180,
          allowDragging: canMove,
          canDragPiece: ({ piece }) => canMove && piece.pieceType[0] === chess.turn(),
          allowDrawingArrows: false,
          arrows: arrows.map((a) => ({ startSquare: a.uci.slice(0, 2), endSquare: a.uci.slice(2, 4), color: a.color })),
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            setSelected(null)
            return targetSquare ? tryMove(sourceSquare, targetSquare) : false
          },
          onSquareClick: ({ square }) => {
            if (!canMove) return
            if (selected && targets.some((t) => t.to === square)) {
              tryMove(selected, square)
              setSelected(null)
            } else {
              const piece = chess.get(square as Square)
              setSelected(piece?.color === chess.turn() && square !== selected ? square : null)
            }
          },
        }}
      />
      {mark && markPos && (
        <span className={`mark ${mark.cls}`} style={markPos} aria-hidden="true">{CLASS_INFO[mark.cls].mark}</span>
      )}
      {promotion && (
        <div className="promotion" role="dialog" aria-label="Elige la pieza">
          {PROMOTIONS.map(([p, name]) => (
            <button key={p} aria-label={name} onClick={() => {
              onMove!(promotion.from + promotion.to + p)
              setPromotion(null)
            }}><img src={`./piezas/${chess.turn()}${p.toUpperCase()}.webp`} alt="" /></button>
          ))}
          <button className="link" onClick={() => setPromotion(null)}>Cancelar</button>
        </div>
      )}
    </div>
  )
}
