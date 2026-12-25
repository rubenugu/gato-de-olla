import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { ARROW, Board } from '../components/Board'
import { Cat, Says, type Mood } from '../components/Cat'
import { EvalGraph } from '../components/Charts'
import { Icon } from '../components/Icon'
import { CLASS_INFO, formatEval, isMistake, parseGame, playLine, winPercent } from '../lib/analysis'
import { engines, type Line } from '../lib/engine'
import { formatSan } from '../lib/san'
import type { MoveClass, MoveReview } from '../lib/types'
import { explain, meOf, OUTCOME, rivalOf, shortDate } from '../lib/words'
import { go } from '../router'
import { useStore } from '../store'

export function Review({ id }: { id: string }) {
  const { games, analyses, settings, analyze, markSeen, job } = useStore()
  const game = games.find((g) => g.id === id)
  const analysis = analyses.get(id)
  const parsed = useMemo(() => {
    try {
      return game ? parseGame(game.pgn) : null
    } catch {
      return null
    }
  }, [game])
  const [ply, setPly] = useState(0)
  const [variation, setVariation] = useState<string[]>([])
  const [flipped, setFlipped] = useState(false)
  const [live, setLive] = useState(false)
  const total = parsed?.moves.length ?? 0

  const goTo = (p: number) => {
    setVariation([])
    setPly(Math.max(0, Math.min(total, p)))
  }
  const back = () => (variation.length ? setVariation(variation.slice(0, -1)) : goTo(ply - 1))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches('input, textarea, select')) return
      if (e.key === 'ArrowLeft') back()
      else if (e.key === 'ArrowRight') goTo(ply + 1)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (analysis && !analysis.seen) markSeen(id)
  }, [analysis, id, markSeen])

  const moveList = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const list = moveList.current
    const el = list?.querySelector<HTMLElement>('[aria-current]')
    if (list && el) list.scrollTop = el.offsetTop - list.clientHeight / 2
  }, [ply])

  const baseFen = parsed ? (ply === 0 ? parsed.startFen : parsed.moves[ply - 1].after) : ''
  const branch = useMemo(() => (parsed ? playLine(baseFen, variation, 200) : null), [parsed, baseFen, variation])
  const fen = branch?.fen ?? ''
  const lines = useLive(live, fen, settings.engine)

  if (!game || !parsed || !branch) {
    return <Says mood="triste"><p>No pude abrir esta partida. <a href="#/partidas">Volver a partidas</a></p></Says>
  }

  const orientation = flipped ? (game.userColor === 'w' ? 'b' : 'w') : game.userColor
  const move = ply > 0 && !variation.length ? analysis?.moves[ply - 1] : undefined
  const last = variation.length ? variation[variation.length - 1] : ply ? parsed.moves[ply - 1].from + parsed.moves[ply - 1].to : undefined
  const evalNow = live && lines[0] ? lines[0] : variation.length ? undefined : analysis?.evals[ply]
  const san = (s: string) => formatSan(s, settings.notation)
  const busy = job?.gameId === id
  const nextMistake = analysis?.moves.find((m) => m.ply > ply && m.color === game.userColor && isMistake(m.cls))
  const arrows = live && lines[0]?.pv[0]
    ? [{ uci: lines[0].pv[0], color: ARROW.motor }]
    : move && move.bestUci && !['mejor', 'excelente'].includes(move.cls) ? [{ uci: move.bestUci, color: ARROW.mejor }] : []

  const top = orientation === 'w' ? game.black : game.white
  const bottom = orientation === 'w' ? game.white : game.black
  const player = (p: typeof top, color: 'w' | 'b') => (
    <div className="player"><b>{p.name}</b> {p.rating && <span>{p.rating}</span>}
      {analysis && <span className="player-acc">{analysis.accuracy[color].toFixed(0)}% de precisión</span>}</div>
  )

  return (
    <div className="review">
      <div className="board-col">
        {player(top, orientation === 'w' ? 'b' : 'w')}
        <div className="board-row">
          <EvalBar value={evalNow ? winPercent(evalNow) : 50} text={evalNow ? formatEval(evalNow) : ''} flipped={orientation === 'b'} />
          <Board
            fen={fen} orientation={orientation} lastMove={last} arrows={arrows}
            mark={move ? { square: move.uci.slice(2, 4), cls: move.cls } : undefined}
            onMove={(uci) => {
              const next = parsed.moves[ply]
              if (!variation.length && next && next.from + next.to + (next.promotion ?? '') === uci) goTo(ply + 1)
              else setVariation([...variation, uci])
            }}
          />
        </div>
        {player(bottom, orientation)}
        <div className="controls">
          <button className="icon" onClick={() => goTo(0)} aria-label="Ir al inicio"><Icon name="ini" /></button>
          <button className="icon" onClick={back} aria-label="Jugada anterior"><Icon name="ant" /></button>
          <button className="icon" onClick={() => goTo(ply + 1)} aria-label="Jugada siguiente"><Icon name="seg" /></button>
          <button className="icon" onClick={() => goTo(total)} aria-label="Ir al final"><Icon name="fin" /></button>
          <button className="icon" onClick={() => setFlipped(!flipped)} aria-label="Girar tablero"><Icon name="girar" /></button>
        </div>
      </div>

      <div className="side sheet-paper noche">
        {variation.length > 0 ? (
          <Says mood="pensando" watch={last?.slice(2, 4)}>
            <p>Estás explorando: {branch.sans.map(san).join(' ')}</p>
            <button className="link" onClick={() => setVariation([])}>Volver a la partida</button>
          </Says>
        ) : !analysis ? (
          <div className="invite">
            <Cat mood={busy ? 'cargando' : 'contento'} size={busy ? 240 : 190} />
            {busy ? <p>Analizando. Mientras tanto puedes recorrer la partida.</p> : (
              <><p>{OUTCOME[game.outcome]}{game.ending ? ` (${game.ending})` : ''}. ¿Vemos en qué momento cambió la partida?</p>
                <button className="btn" disabled={!!job && !job.auto} onClick={() => analyze([id])}>Analizar partida</button></>
            )}
          </div>
        ) : move ? (
          <Says watch={last?.slice(2, 4)} mood={reaction(move, move.color === game.userColor)}>
            <p>{explain(move, move.color === game.userColor, settings.notation)}</p>
            {isMistake(move.cls) && move.bestLine.length > 1 && <p className="line">Seguía: {move.bestLine.map(san).join(' ')}</p>}
          </Says>
        ) : (
          <Says mood="contento">
            <p>{OUTCOME[game.outcome]}{game.ending ? ` (${game.ending})` : ''} contra {rivalOf(game).name}, el {shortDate(game.endTime)}. {game.opening !== 'Sin clasificar' && `Apertura: ${game.opening}.`}</p>
          </Says>
        )}

        <div className="row">
          {nextMistake && <button className="btn" onClick={() => goTo(nextMistake.ply)}>Ir a mi siguiente error</button>}
          <button className="btn quiet" onClick={() => go('jugar', fen)}>Jugar desde aquí</button>
          <label className="check"><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Motor en vivo</label>
        </div>

        {live && (
          <ul className="lines">
            {lines.length === 0 && <li>{new Chess(fen).isGameOver() ? 'La partida terminó en esta posición.' : 'Pensando…'}</li>}
            {lines.map((l) => (
              <li key={l.multipv}><b>{formatEval(l)}</b> {playLine(fen, l.pv, 7).sans.map(san).join(' ')}</li>
            ))}
            {lines[0] && <li className="muted">Profundidad {lines[0].depth}</li>}
          </ul>
        )}

        {analysis && <EvalGraph analysis={analysis} userColor={game.userColor} ply={ply} onSelect={goTo} notation={settings.notation} />}
        {analysis && <Counts analysisMoves={analysis.moves} user={game.userColor} me={meOf(game).name} rival={rivalOf(game).name} />}

        <ol className="moves" ref={moveList}>
          {Array.from({ length: Math.ceil(total / 2) }, (_, i) => (
            <li key={i}><span>{i + 1}.</span>
              {[i * 2, i * 2 + 1].map((k) => {
                const m = parsed.moves[k]
                if (!m) return <span key={k} />
                const cls = analysis?.moves[k].cls
                const show = cls && !['mejor', 'excelente', 'buena'].includes(cls)
                return (
                  <button key={k} aria-current={ply === k + 1 ? 'step' : undefined} onClick={() => goTo(k + 1)}>
                    {san(m.san)}{show && <em className={cls} title={CLASS_INFO[cls].label}>{CLASS_INFO[cls].mark}</em>}
                  </button>
                )
              })}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

/** Canela va contigo: tus errores le dan asco o tristeza y los del rival le sorprenden. */
function reaction(m: MoveReview, mine: boolean): Mood {
  if (isMistake(m.cls)) return !mine ? 'sorpresa' : m.cls === 'grave' ? 'ensalada' : 'triste'
  if (m.san.endsWith('#')) return mine ? 'celebra' : 'triste'
  return m.cls === 'imprecision' ? 'pensando' : 'contento'
}

function EvalBar({ value, text, flipped }: { value: number; text: string; flipped: boolean }) {
  return (
    <div className={`evalbar ${flipped ? 'flipped' : ''}`} role="img" aria-label={text ? `Evaluación ${text}` : 'Sin evaluación'}>
      <i style={{ height: `${value}%` }} /><span className={value >= 50 ? 'on-white' : 'on-black'}>{text}</span>
    </div>
  )
}

function Counts({ analysisMoves, user, me, rival }: { analysisMoves: { color: string; cls: MoveClass }[]; user: string; me: string; rival: string }) {
  const n = (mine: boolean, c: MoveClass) => analysisMoves.filter((m) => (m.color === user) === mine && m.cls === c).length
  return (
    <table className="counts">
      <thead><tr><th scope="col">Jugadas</th><th scope="col">{me}</th><th scope="col">{rival}</th></tr></thead>
      <tbody>{(Object.keys(CLASS_INFO) as MoveClass[]).map((c) => (
        <tr key={c}><th scope="row"><em className={c}>{CLASS_INFO[c].mark}</em> {CLASS_INFO[c].plural}</th><td>{n(true, c)}</td><td>{n(false, c)}</td></tr>
      ))}</tbody>
    </table>
  )
}

/** Evalúa la posición visible y cancela la búsqueda cuando cambia. */
function useLive(on: boolean, fen: string, kind: 'lite' | 'full'): Line[] {
  const [state, setState] = useState<{ fen: string; lines: Line[] }>({ fen: '', lines: [] })
  useEffect(() => {
    if (!on || !fen || new Chess(fen).isGameOver()) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      engines.getLive(kind)
        .then((e) => e.search(fen, {
          depth: 24, movetime: 12000, multipv: 3, signal: controller.signal,
          onInfo: (lines) => !controller.signal.aborted && setState({ fen, lines }),
        }))
        .catch(() => {})
    }, 150)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [on, fen, kind])
  return on && state.fen === fen ? state.lines : []
}

