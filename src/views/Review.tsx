import { useEffect, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { ARROW, Board } from '../components/Board'
import { Says, type Mood } from '../components/Cat'
import { EvalGraph } from '../components/Charts'
import { Icon } from '../components/Icon'
import { CLASS_INFO, formatEval, isMistake, parseGame, playLine, winPercent } from '../lib/analysis'
import { engines, type Line } from '../lib/engine'
import { ideaOf, missedMate } from '../lib/idea'
import { isKey, playDelay } from '../lib/replay'
import { formatSan } from '../lib/san'
import type { MoveClass, MoveReview } from '../lib/types'
import { explain, inWords, meOf, OUTCOME, rivalOf, shortDate } from '../lib/words'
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
  /** Jugada desde la que corre la reproducción; null en pausa. */
  const [from, setFrom] = useState<number | null>(null)

  /** Al intentar la mejor jugada: cuántas van de esa línea, si la última falló y cuántos fallos van. */
  const [trial, setTrial] = useState<{ step: number; wrong?: boolean; miss: number } | null>(null)

  const goTo = (p: number) => {
    setTrial(null)
    setFrom(null)
    setVariation([])
    setPly(Math.max(0, Math.min(total, p)))
  }
  const back = () => (variation.length ? setVariation(variation.slice(0, -1)) : goTo(ply - 1))
  const start = () => {
    const at = ply >= total ? 0 : ply
    goTo(at)
    setFrom(at)
  }
  useEffect(() => {
    if (from === null || !game) return
    const stop = (p: number) => p >= total || !!analysis?.moves[p - 1] && (isKey(analysis.moves[p - 1], game.userColor)
      || (analysis.moves[p - 1].color === game.userColor && missedMate(analysis.moves[p - 1], analysis.evals[p - 1], analysis.evals[p]) > 0))
    if (ply >= total || (ply !== from && stop(ply))) return setFrom(null)
    let next = ply + 1
    while (!stop(next)) next++
    const timer = setTimeout(() => setPly(ply + 1), ply === from ? 200 : playDelay(ply - from, next - ply))
    return () => clearTimeout(timer)
  }, [from, ply, total, analysis, game])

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
  const idea = useMemo(() => {
    const m = analysis?.moves[ply - 1]
    return m && m.color === game?.userColor ? ideaOf(m, analysis.evals[ply - 1], analysis.evals[ply]) : null
  }, [analysis, ply, game])
  const trying = trial && idea ? { ...trial, ...idea, fen: playLine(analysis!.moves[ply - 1].before, idea.line.slice(0, trial.step)).fen } : null
  const replying = !!trying && trying.step % 2 === 1 && trying.step < trying.line.length
  useEffect(() => {
    if (!replying) return
    const timer = setTimeout(() => setTrial((t) => t && { ...t, step: t.step + 1 }), 900)
    return () => clearTimeout(timer)
  }, [replying])
  const fen = trying?.fen ?? branch?.fen ?? ''
  const lines = useLive(live, fen, settings.engine)

  if (!game || !parsed || !branch) {
    return <Says mood="triste"><p>No pude abrir esta partida. <a href="#/partidas">Volver a partidas</a></p></Says>
  }

  const orientation = flipped ? (game.userColor === 'w' ? 'b' : 'w') : game.userColor
  const move = ply > 0 && !variation.length && from === null ? analysis?.moves[ply - 1] : undefined
  const mine = move?.color === game.userColor
  const last = trying ? trying.line[trying.step - 1] ?? analysis!.moves[ply - 2]?.uci : variation.length ? variation[variation.length - 1] : ply ? parsed.moves[ply - 1].from + parsed.moves[ply - 1].to : undefined
  const evalNow = live && lines[0] ? lines[0] : variation.length ? undefined : analysis?.evals[trying ? ply - 1 : ply]
  const san = (s: string) => formatSan(s, settings.notation)
  const busy = job?.gameId === id
  const running = from !== null
  const todo = trying && !replying ? trying.line[trying.step] : undefined
  const arrows = trying ? (todo ? [{ uci: todo, color: ARROW.mejor }] : []) : live && lines[0]?.pv[0]
    ? [{ uci: lines[0].pv[0], color: ARROW.motor }]
    : move && mine && move.bestUci && (idea || !['mejor', 'excelente'].includes(move.cls)) ? [{ uci: move.bestUci, color: ARROW.mejor }] : []

  const top = orientation === 'w' ? game.black : game.white
  const bottom = orientation === 'w' ? game.white : game.black
  const player = (p: typeof top, color: 'w' | 'b') => (
    <div className="player"><b>{p.name}</b> {p.rating && <span>{p.rating}</span>}
      {analysis && <span className="player-acc">{analysis.accuracy[color].toFixed(0)}%<span> de precisión</span></span>}</div>
  )

  return (
    <div className="review">
      <div className="board-col">
        {player(top, orientation === 'w' ? 'b' : 'w')}
        <div className="board-row">
          <EvalBar value={evalNow ? winPercent(evalNow) : 50} text={evalNow ? formatEval(evalNow) : ''} flipped={orientation === 'b'} />
          <Board key={trial?.miss ?? 0}
            fen={fen} orientation={orientation} movable={game.userColor} lastMove={last} arrows={arrows}
            mark={move && mine && !trying ? { square: move.uci.slice(2, 4), cls: idea && !isMistake(move.cls) ? 'imprecision' : move.cls } : undefined}
            onMove={trying && !todo ? undefined : (uci) => {
              if (trial) return setTrial(uci === todo ? { ...trial, step: trial.step + 1, wrong: false } : { ...trial, wrong: true, miss: trial.miss + 1 })
              setFrom(null)
              const next = parsed.moves[ply]
              if (!variation.length && next && next.from + next.to + (next.promotion ?? '') === uci) goTo(ply + 1)
              else setVariation([...variation, uci])
            }}
          />
        </div>
        {player(bottom, orientation)}
        <div className="controls">{trying ? (
          <button className="btn oro" onClick={() => setTrial(null)}><Icon name="ant" size={20} /> Volver a la revisión</button>
        ) : <>
          <button className="btn quiet" onClick={back} disabled={!ply && !variation.length}><Icon name="ant" size={20} /> Anterior</button>
          {idea && move
            ? <button className="btn quiet" onClick={() => setTrial({ step: 0, miss: 0 })}><Icon name="foco" size={20} /> Intentar</button>
            : <button className="btn quiet" onClick={() => setFrom(null)} disabled={!running}><Icon name="pausa" size={20} /> Pausa</button>}
          <button className="btn oro" onClick={start} disabled={running || !total}><Icon name="seg" size={20} /> Play</button>
        </>}</div>
      </div>

      <div className="side sheet-paper noche">
        {trying ? (
          <Says mood={todo ? (trying.wrong ? 'confundida' : 'contento') : replying ? 'pensando' : 'fascinada'} watch={last?.slice(2, 4)}>
            {todo ? <p>{trying.wrong ? 'Esa no es, sigue la flecha. ' : trying.step ? `Tu rival decidió ${inWords(playLine(analysis!.moves[ply - 1].before, trying.line.slice(0, trying.step - 1)).fen, last!, false)}. ` : ''}<b>Ahora tú: {inWords(fen, todo)}.</b></p>
              : <p>{replying ? 'Bien. Mira qué responde tu rival…' : <b>{trying.done}</b>}</p>}
          </Says>
        ) : variation.length > 0 ? (
          <Says mood="pensando" watch={last?.slice(2, 4)}>
            <p>Estás explorando otra idea.</p>
            <button className="link" onClick={() => setVariation([])}>Volver a la partida</button>
          </Says>
        ) : running ? (
          <Says mood="contento" watch={last?.slice(2, 4)}>
            <p>{analysis ? 'Aquí vamos. Me detengo donde pudiste jugar mejor.' : 'Aquí vamos.'}</p>
          </Says>
        ) : !analysis ? (
          <Says mood={busy ? 'cargando' : 'contento'}>
            {busy ? <p>Analizando. Mientras tanto puedes recorrer la partida.</p> : (
              <><p>{OUTCOME[game.outcome]}{game.ending ? ` (${game.ending})` : ''}. ¿Vemos en qué momento cambió la partida?</p>
                <button className="btn" disabled={!!job && !job.auto} onClick={() => analyze([id])}>Analizar partida</button></>
            )}
          </Says>
        ) : move ? (
          <Says watch={last?.slice(2, 4)} mood={idea && !isMistake(move.cls) ? 'pensando' : reaction(move, mine)}>
            <p>{(mine && idea?.text) || explain(move, mine)}</p>
          </Says>
        ) : (
          <Says mood="contento">
            <p>{OUTCOME[game.outcome]}{game.ending ? ` (${game.ending})` : ''} contra {rivalOf(game).name}, el {shortDate(game.endTime)}. {game.opening !== 'Sin clasificar' && `Apertura: ${game.opening}.`}</p>
          </Says>
        )}

        <details className="more" open={wide}>
        <summary>Más de esta partida <Icon name="baja" size={18} /></summary>
        <div className="row">
          <button className="btn quiet" onClick={() => go('jugar', fen)}>Jugar desde aquí</button>
          <button className="btn quiet" onClick={() => setFlipped(!flipped)}><Icon name="girar" size={20} /> Girar tablero</button>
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
                const show = cls && m.color === game.userColor && !['mejor', 'excelente', 'buena'].includes(cls)
                return (
                  <button key={k} aria-current={ply === k + 1 ? 'step' : undefined} onClick={() => goTo(k + 1)}>
                    {san(m.san)}{show && <em className={cls} title={CLASS_INFO[cls].label}>{CLASS_INFO[cls].mark}</em>}
                  </button>
                )
              })}
            </li>
          ))}
        </ol>
        </details>
      </div>
    </div>
  )
}

/** En la computadora hay lugar para los detalles; en el celular se abren aparte. */
const wide = matchMedia('(min-width: 960px)').matches

/** Canela va contigo: tus errores le dan asco o tristeza. */
function reaction(m: MoveReview, mine: boolean): Mood {
  if (m.san.endsWith('#')) return mine ? 'celebra' : 'triste'
  if (!mine) return 'contento'
  if (isMistake(m.cls)) return m.cls === 'grave' ? 'ensalada' : 'triste'
  return m.cls === 'imprecision' ? 'pensando' : 'contento'
}

function EvalBar({ value, text, flipped }: { value: number; text: string; flipped: boolean }) {
  return (
    <div className={`evalbar ${flipped ? 'flipped' : ''}`} role="img" aria-label={text ? `Evaluación ${text}` : 'Sin evaluación'}>
      <i style={{ '--v': `${value}%` } as React.CSSProperties} /><span className={value >= 50 ? 'on-white' : 'on-black'}>{text}</span>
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

