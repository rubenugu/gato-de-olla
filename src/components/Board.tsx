import { Chess, type Square } from 'chess.js'
import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { CLASS_INFO } from '../lib/analysis'
import { blocked, pieceName, track } from '../lib/pieces'
import type { Color, MoveClass } from '../lib/types'

export const ARROW = { mejor: '#1f5c50', motor: '#2f1c19' }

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
const SQUARES = Array.from({ length: 64 }, (_, i) => 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8)))

interface Drag { id: number; from: string; mine: boolean; again: boolean; x: number; y: number; lastX: number; el?: HTMLElement; going?: boolean }

export function Board({ fen, orientation, onMove, movable, lastMove, arrows = [], mark, hint }: Props) {
  const chess = useMemo(() => new Chess(fen), [fen])
  const [selected, setSelected] = useState<string | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)
  const [pieces, setPieces] = useState(() => track([], chess))
  const [shown, setShown] = useState(fen)
  const [moved, setMoved] = useState({ id: -1, how: 'salta', n: 0 })
  const [refused, setRefused] = useState<{ from: string; to: string; n: number } | null>(null)
  const drag = useRef<Drag | null>(null)
  const dropped = useRef(false)
  const grid = useRef<HTMLDivElement>(null)

  if (shown !== fen) {
    const next = track(pieces, chess, lastMove)
    const mover = lastMove && next.find((p) => p.sq === lastMove.slice(2, 4) && !p.out)
    const changed = mover && pieces.find((p) => p.id === mover.id)?.sq !== mover.sq
    setShown(fen)
    setPieces(next)
    setMoved({ id: changed ? mover.id : -1, how: dropped.current ? 'asienta' : 'salta', n: moved.n + 1 })
    setSelected(null)
    setPromotion(null)
    setRefused(null)
    dropped.current = false
  }

  const canMove = !!onMove && !promotion && (!movable || movable === chess.turn())
  const targets = useMemo(() => (selected ? chess.moves({ square: selected as Square, verbose: true }) : []), [chess, selected])
  const wall = useMemo(() => (selected ? blocked(chess, selected as Square) : []), [chess, selected])
  const captures = targets.filter((t) => t.captured)
  const isMine = (sq: string) => chess.get(sq as Square)?.color === chess.turn()

  const cell = (sq: string) => {
    const x = sq.charCodeAt(0) - 97
    const y = 8 - Number(sq[1])
    return orientation === 'w' ? [x, y] : [7 - x, 7 - y]
  }
  const place = (sq: string) => {
    const [x, y] = cell(sq)
    return `translate(${x * 100}%, ${y * 100}%)`
  }
  /** Las marcas brotan de la pieza hacia afuera. */
  const pop = (sq: string): CSSProperties => {
    const [x, y] = cell(sq)
    const [a, b] = cell(selected!)
    return { animationDelay: `${Math.hypot(x - a, y - b) * 45}ms` }
  }

  const tryMove = (from: string, to: string) => {
    const found = chess.moves({ square: from as Square, verbose: true }).filter((m) => m.to === to)
    if (!found.length) {
      dropped.current = false
      setRefused((r) => ({ from, to, n: (r?.n ?? 0) + 1 }))
      return
    }
    setSelected(null)
    if (found[0].promotion) setPromotion({ from, to })
    else onMove!(from + to)
  }
  const choose = (sq: string) => {
    if (!canMove) return
    if (isMine(sq)) {
      setRefused(null)
      setSelected(sq === selected ? null : sq)
    } else if (selected) tryMove(selected, sq)
  }

  const at = (e: PointerEvent) => {
    const box = grid.current!.getBoundingClientRect()
    const size = box.width / 8
    const x = e.clientX - box.left
    const y = e.clientY - box.top
    const col = Math.floor(x / size)
    const row = Math.floor(y / size)
    const inside = col >= 0 && col < 8 && row >= 0 && row < 8
    return { x, y, size, sq: inside ? SQUARES[orientation === 'w' ? row * 8 + col : 63 - row * 8 - col] : null }
  }
  const down = (e: PointerEvent) => {
    if (e.button || drag.current || !canMove) return
    const { sq } = at(e)
    if (!sq) return
    const mine = isMine(sq)
    const id = pieces.find((p) => p.sq === sq && !p.out)?.id
    const el = mine ? grid.current!.querySelector<HTMLElement>(`[data-piece="${id}"]`)! : undefined
    drag.current = { id: e.pointerId, from: sq, mine, again: selected === sq, x: e.clientX, y: e.clientY, lastX: e.clientX, el }
    if (!el) return
    grid.current!.setPointerCapture(e.pointerId)
    el.dataset.lift = 'up'
    if (selected !== sq) choose(sq)
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d?.el || e.pointerId !== d.id) return
    if (!d.going && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return
    d.going = true
    d.el.dataset.lift = 'air'
    const { x, y, size, sq } = at(e)
    d.el.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px)`
    d.el.style.setProperty('--tilt', `${Math.max(-14, Math.min(14, (e.clientX - d.lastX) * 2.2))}deg`)
    d.lastX = e.clientX
    const over = grid.current!.querySelector<HTMLElement>('.over')!
    over.dataset.ok = !sq || sq === d.from ? '' : targets.some((t) => t.to === sq) ? 'si' : 'no'
    if (sq) over.style.transform = place(sq)
  }
  const up = (e: PointerEvent) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    drag.current = null
    const cancelled = e.type === 'pointercancel'
    if (d.el) delete d.el.dataset.lift
    if (!d.going) {
      if (!cancelled && (!d.mine || d.again)) choose(d.from)
      return
    }
    grid.current!.querySelector<HTMLElement>('.over')!.dataset.ok = ''
    const { sq } = at(e)
    const legal = !cancelled && canMove && targets.some((t) => t.to === sq)
    d.el!.style.transform = place(legal ? sq! : d.from)
    if (cancelled || !canMove || !sq || sq === d.from) return
    dropped.current = true
    tryMove(d.from, sq)
  }

  const describe = (sq: string) => {
    const p = chess.get(sq as Square)
    return sq + (p ? `, ${pieceName(p.type, p.color)}` : '')
      + (sq === selected ? ', elegida' : targets.some((t) => t.to === sq) ? (captures.some((t) => t.to === sq) ? ', la puedes tomar' : ', puedes mover aquí') : wall.includes(sq) ? ', no se puede' : '')
  }
  // Al tomar al paso, el peón que se va no está en la casilla de llegada.
  const prey = captures.map((t) => (t.isEnPassant() ? t.to[0] + t.from[1] : t.to))
  const king = chess.inCheck() ? pieces.find((p) => p.code === `${chess.turn()}K`)?.sq : undefined
  const light = [
    ...(lastMove ? [lastMove.slice(0, 2), lastMove.slice(2, 4)] : []).map((sq) => [sq, 'last']),
    ...(king ? [[king, 'attacked']] : []), ...(selected ? [[selected, 'chosen']] : []), ...(hint ? [[hint, 'hint']] : []),
  ]
  const [mx, my] = mark ? cell(mark.square) : [0, 0]

  return (
    <div className="board">
      <div className="grid64" ref={grid} role="group" aria-label={`Tablero visto desde las ${orientation === 'w' ? 'blancas' : 'negras'}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {light.map(([sq, cls]) => <i key={cls + sq} className={`sq ${cls}`} style={{ transform: place(sq) }} />)}
        {targets.filter((t) => !t.promotion || t.promotion === 'q').map((t) => (
          <i key={`t${selected}${t.to}`} className="sq" style={{ transform: place(t.to) }}>
            <b className="pop" style={pop(t.to)}><b className={t.captured ? 'burst' : 'spot'} /></b></i>
        ))}
        <i className="sq over" />
        {pieces.map((p) => {
          const sq = promotion?.from === p.sq ? promotion.to : p.sq
          const cls = ['pz', p.out && 'out', p.sq === selected && 'sel', !p.out && prey.includes(p.sq) && 'prey',
            p.id === moved.id && `${moved.how}${moved.n % 2}`, refused?.from === p.sq && `refuse${refused.n % 2}`].filter(Boolean).join(' ')
          return (
            <div key={p.id} data-piece={p.id} className={cls} style={{ transform: place(sq) }}>
              <img src={`./piezas/${p.code}.webp`} alt="" draggable={false} /></div>
          )
        })}
        {arrows.map((a) => <Arrow key={a.uci} from={cell(a.uci.slice(0, 2))} to={cell(a.uci.slice(2, 4))} color={a.color} />)}
        {wall.map((sq) => (
          <i key={`x${selected}${sq}`} className="sq above" style={{ transform: place(sq) }}>
            <b className="pop" style={pop(sq)}><Cross small={!!chess.get(sq as Square)} /></b></i>
        ))}
        {refused && <i key={`r${refused.n}`} className="sq above refused" style={{ transform: place(refused.to) }}><Cross /></i>}
        <div className="cells">
          {(orientation === 'w' ? SQUARES : [...SQUARES].reverse()).map((sq, i) => (
            <button key={sq} data-square={sq} aria-label={describe(sq)} tabIndex={canMove && (selected || isMine(sq)) ? 0 : -1}
              className={canMove && isMine(sq) ? 'mine' : undefined} onClick={(e) => e.detail === 0 && choose(sq)}>
              {i % 8 === 0 && <span className="rank">{sq[1]}</span>}{i > 55 && <span className="file">{sq[0]}</span>}
            </button>
          ))}
        </div>
      </div>
      {mark && (
        <span className={`mark ${mark.cls}`} aria-hidden="true"
          style={{ left: `${Math.min((mx + 1) * 12.5 - 3.4, 94)}%`, top: `${Math.max(my * 12.5 - 2.4, 0)}%` }}>{CLASS_INFO[mark.cls].mark}</span>
      )}
      {promotion && (
        <div className="promotion" role="dialog" aria-label="Elige la pieza">
          <div className="panel"><h2>¿En qué se convierte?</h2>
            <div className="choices">{PROMOTIONS.map(([p, name], i) => (
              <button key={p} aria-label={name} autoFocus={i === 0} onClick={() => onMove!(promotion.from + promotion.to + p)}>
                <img src={`./piezas/${chess.turn()}${p.toUpperCase()}.webp`} alt="" /></button>
            ))}</div>
            <button className="link" onClick={() => setPromotion(null)}>Cancelar</button></div>
        </div>
      )}
    </div>
  )
}

function Cross({ small }: { small?: boolean }) {
  return (
    <svg className={`cross${small ? ' small' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 1.5 12 8 19 1.5 22.5 5 16 12 22.5 19 19 22.5 12 16 5 22.5 1.5 19 8 12 1.5 5Z" />
    </svg>
  )
}

function Arrow({ from: [a, b], to: [c, d], color }: { from: number[]; to: number[]; color: string }) {
  const long = Math.hypot(c - a, d - b) - 0.12
  return (
    <svg className="arrow" viewBox="0 0 8 8" aria-hidden="true">
      <path transform={`translate(${a + 0.5} ${b + 0.5}) rotate(${(Math.atan2(d - b, c - a) * 180) / Math.PI})`} fill={color}
        d={`M.1-.1L${long - 0.4}-.08L${long - 0.46}-.27L${long} 0L${long - 0.44} .27L${long - 0.4} .1L.12 .09Z`} />
    </svg>
  )
}
