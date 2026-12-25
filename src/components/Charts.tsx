import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { formatEval, isMistake, winPercent } from '../lib/analysis'
import { formatSan } from '../lib/san'
import type { Analysis, Color } from '../lib/types'

const W = 600

/** Índice del punto más cercano al puntero. */
function useNearest(count: number) {
  const ref = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const locate = (e: { clientX: number }) => {
    const box = ref.current!.getBoundingClientRect()
    return Math.max(0, Math.min(count - 1, Math.round(((e.clientX - box.left) / box.width) * (count - 1))))
  }
  return { ref, hover, setHover, locate }
}

export function EvalGraph({ analysis, userColor, ply, onSelect, notation }: {
  analysis: Analysis; userColor: Color; ply: number; onSelect: (ply: number) => void; notation: 'es' | 'en'
}) {
  const H = 110
  const wins = analysis.evals.map(winPercent)
  const n = wins.length
  const { ref, hover, setHover, locate } = useNearest(n)
  const x = (i: number) => (i / Math.max(1, n - 1)) * W
  const y = (v: number) => H - (v / 100) * H
  const line = wins.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')
  const move = hover ? analysis.moves[hover - 1] : undefined
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      e.stopPropagation()
      onSelect(Math.max(0, Math.min(n - 1, ply + (e.key === 'ArrowLeft' ? -1 : 1))))
    }
  }
  return (
    <div className="graph">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="slider" tabIndex={0}
        aria-label="Ventaja durante la partida" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={ply}
        aria-valuetext={`Posición ${ply}, evaluación ${formatEval(analysis.evals[ply])}`} onKeyDown={onKey}
        onPointerMove={(e: PointerEvent) => setHover(locate(e))} onPointerLeave={() => setHover(null)}
        onClick={(e) => onSelect(locate(e))}>
        <rect width={W} height={H} fill="#4d2620" />
        <path d={`${line}L${W} ${H}L0 ${H}Z`} fill="#fff3dc" />
        <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="#a5442c" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} stroke="#ee6f55" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
        <line x1={x(ply)} x2={x(ply)} y1="0" y2={H} stroke="#f0a93a" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      {analysis.moves.filter((m) => m.color === userColor && isMistake(m.cls)).map((m) => (
        <i key={m.ply} className={`dot ${m.cls}`} style={{ left: `${(m.ply / (n - 1)) * 100}%`, top: `${100 - wins[m.ply]}%` }} />
      ))}
      {hover !== null && (
        <div className="tip" style={{ left: `${Math.max(14, Math.min(86, (hover / (n - 1)) * 100))}%` }}>
          <b>{formatEval(analysis.evals[hover])}</b>{' '}
          {move ? `${Math.ceil(move.ply / 2)}${move.color === 'w' ? '.' : '…'} ${formatSan(move.san, notation)}` : 'Inicio'}
        </div>
      )}
    </div>
  )
}

export function Trend({ points }: { points: { label: string; value: number }[] }) {
  const H = 160
  const { ref, hover, setHover, locate } = useNearest(points.length)
  const lo = Math.max(0, Math.floor((Math.min(...points.map((p) => p.value)) - 5) / 10) * 10)
  const x = (i: number) => (i / Math.max(1, points.length - 1)) * 100
  const y = (v: number) => 100 - ((v - lo) / (100 - lo)) * 100
  const ticks = [lo, Math.round((lo + 100) / 2), 100]
  const last = points.length - 1
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.value)}`).join('')
  return (
    <div className="trend">
      <div className="ticks" aria-hidden="true">{ticks.map((t) => <span key={t} style={{ top: `${y(t)}%` }}>{t}%</span>)}</div>
      <div className="plot" style={{ height: H }}>
        <svg ref={ref} viewBox="0 0 100 100" preserveAspectRatio="none" role="img"
          aria-label={`Precisión por partida, de ${points[0].value.toFixed(0)}% a ${points[last].value.toFixed(0)}%`}
          onPointerMove={(e: PointerEvent) => setHover(locate(e))} onPointerLeave={() => setHover(null)}>
          <rect width="100" height="100" fill="transparent" />
          {ticks.map((t) => <line key={t} x1="0" x2="100" y1={y(t)} y2={y(t)} stroke="#e3cfa6" vectorEffect="non-scaling-stroke" />)}
          <path d={`${line}L100 100L0 100Z`} fill="#7fae62" />
          <path d={line} fill="none" stroke="#1f5c50" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="0" y2="100" stroke="#5d3c34" vectorEffect="non-scaling-stroke" />}
        </svg>
        <i className="dot serie" style={{ left: `${x(hover ?? last)}%`, top: `${y(points[hover ?? last].value)}%` }} />
        {hover !== null && (
          <div className="tip" style={{ left: `${Math.max(20, Math.min(80, x(hover)))}%` }}>
            <b>{points[hover].value.toFixed(0)}%</b> {points[hover].label}
          </div>
        )}
      </div>
    </div>
  )
}

export function Bars({ rows, unit = '' }: { rows: { label: string; value: number; note?: string; onClick?: () => void }[]; unit?: string }) {
  const max = Math.max(...rows.map((r) => r.value), 1)
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.label} className={r.value === max && rows.length > 1 ? 'most' : undefined}>
          <span className="bar-label">{r.label}</span>
          <span className="bar-track"><i style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <b>{Number.isInteger(r.value) ? r.value : r.value.toFixed(1)}{unit}</b>
          {r.note && <small>{r.note}</small>}
          {r.onClick && <button className="link" onClick={r.onClick}>Practicar</button>}
        </li>
      ))}
    </ul>
  )
}
