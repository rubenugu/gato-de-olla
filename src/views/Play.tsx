import { Chess } from 'chess.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ARROW, Board } from '../components/Board'
import { Cat, Says } from '../components/Cat'
import { uciToMove } from '../lib/analysis'
import { fromPgn } from '../lib/chesscom'
import { engines } from '../lib/engine'
import { engineMove, MAX_ELO, MIN_ELO, nextElo } from '../lib/play'
import { formatSan } from '../lib/san'
import { play } from '../lib/sound'
import type { Color, Outcome } from '../lib/types'
import { go } from '../router'
import { useStore } from '../store'

interface Match { startFen?: string; ucis: string[]; color: Color; elo: number; helped: boolean }
const KEY = 'gato-de-olla:partida'

const roast = (elo: number) =>
  elo < 700 ? 'café con mucha leche' : elo < 1100 ? 'capuchino' : elo < 1600 ? 'americano' : elo < 2200 ? 'espresso' : 'espresso doble'

function build(m: Match) {
  const chess = m.startFen ? new Chess(m.startFen) : new Chess()
  for (const u of m.ucis) chess.move(uciToMove(u))
  return chess
}
function stored(): Match | null {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Match | null
    if (m) build(m)
    return m
  } catch {
    return null
  }
}

export function Play({ startFen }: { startFen?: string }) {
  const { settings, updateSettings } = useStore()
  const [match, setMatch] = useState<Match | null>(() => (startFen ? null : stored()))
  const [color, setColor] = useState<Color | 'azar'>(() => (startFen ? (startFen.split(' ')[1] as Color) : 'azar'))

  if (match) {
    return <Table key={`${match.color}${match.startFen}`} initial={match} onLeave={() => {
      setMatch(null)
      if (startFen) go('jugar')
    }} />
  }
  return (
    <div className="center-page">
      <Cat mood="contento" size={190} rise={0.9} />
      <h1>Juega contra Canela</h1>
      {startFen && <div className="mini"><Board fen={startFen} orientation={color === 'b' ? 'b' : 'w'} /></div>}
      <div className="panel stack setup">
        <label className="stack">Nivel {settings.playElo}, {roast(settings.playElo)}
          <input type="range" min={MIN_ELO} max={MAX_ELO} step={10} value={settings.playElo} onChange={(e) => updateSettings({ playElo: Number(e.target.value) })} />
        </label>
        <label className="check"><input type="checkbox" checked={settings.adaptive} onChange={(e) => updateSettings({ adaptive: e.target.checked })} /> Ajustar el nivel según mis resultados</label>
        <fieldset><legend>Tus piezas</legend>
          {([['w', 'Blancas'], ['b', 'Negras'], ['azar', 'Al azar']] as const).map(([v, label]) => (
            <label key={v} className="check"><input type="radio" name="color" checked={color === v} onChange={() => setColor(v)} /> {label}</label>
          ))}
        </fieldset>
        <button className="btn big" onClick={() => setMatch({
          startFen, ucis: [], elo: settings.playElo, helped: false,
          color: color === 'azar' ? (Math.random() < 0.5 ? 'w' : 'b') : color,
        })}>Empezar partida</button>
      </div>
    </div>
  )
}

function Table({ initial, onLeave }: { initial: Match; onLeave: () => void }) {
  const { settings, updateSettings, addGames, earn } = useStore()
  const [match, setMatch] = useState(initial)
  const [resigned, setResigned] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [savedId, setSavedId] = useState<string | null>(null)
  const finished = useRef(false)
  const chess = useMemo(() => build(match), [match])
  const over = resigned || chess.isGameOver()
  const myTurn = chess.turn() === match.color
  const outcome: Outcome | null = !over ? null : resigned ? 'loss' : chess.isCheckmate() ? (myTurn ? 'loss' : 'win') : 'draw'
  const history = chess.history()

  const push = (uci: string) => {
    setHint(null)
    if (settings.sound) play('mover')
    setMatch((m) => ({ ...m, ucis: [...m.ucis, uci] }))
  }

  useEffect(() => {
    try {
      if (over) localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, JSON.stringify(match))
    } catch {
      // Sin almacenamiento, la partida solo vive en esta pantalla.
    }
  }, [match, over])

  useEffect(() => {
    if (over || myTurn) return
    const controller = new AbortController()
    setError('')
    const minimum = new Promise((r) => setTimeout(r, 450))
    engines.getLive(settings.engine)
      .then((e) => engineMove(e, chess.fen(), match.elo, controller.signal))
      .then(async (uci) => {
        await minimum
        if (uci && !controller.signal.aborted) push(uci)
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
    // Solo depende de la posición: cada jugada lanza una respuesta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chess, over, attempt])

  useEffect(() => {
    if (!outcome || finished.current) return
    finished.current = true
    if (settings.sound) play(outcome === 'win' ? 'listo' : 'mal')
    if (settings.adaptive && !match.helped && !match.startFen) updateSettings({ playElo: nextElo(match.elo, outcome) })
    if (match.ucis.length < 2) return
    earn(20)
    const rival = `Canela ${match.elo}`
    const headers: Record<string, string> = {
      Event: 'Partida contra Canela', Site: 'Gato de Olla', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
      White: match.color === 'w' ? settings.username : rival, Black: match.color === 'b' ? settings.username : rival,
      Result: outcome === 'draw' ? '1/2-1/2' : (outcome === 'win') === (match.color === 'w') ? '1-0' : '0-1',
    }
    const copy = build(match)
    for (const [k, v] of Object.entries(headers)) copy.setHeader(k, v)
    const now = Math.floor(Date.now() / 1000)
    const game = { ...fromPgn(copy.pgn(), settings.username, match.color, 'local'), id: `local-${Date.now()}`, endTime: now, userColor: match.color, outcome }
    void addGames([game]).then(() => setSavedId(game.id))
  }, [outcome, match, settings, updateSettings, addGames, earn])

  const undo = () => {
    // Regresa hasta tu turno anterior.
    const n = myTurn ? 2 : 1
    setHint(null)
    setMatch((m) => ({ ...m, helped: true, ucis: m.ucis.slice(0, -n) }))
  }
  const askHint = async () => {
    setMatch((m) => ({ ...m, helped: true }))
    const fen = chess.fen()
    try {
      const engine = await engines.getLive(settings.engine)
      const { best } = await engine.search(fen, { depth: 14, movetime: 2000 })
      setHint(best ? `${fen}|${best}` : null)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const [hintFen, hintUci] = hint?.split('|') ?? []
  const canUndo = match.ucis.length >= (myTurn ? 2 : 1)

  return (
    <div className="review">
      <div className="board-col">
        <div className="player"><b>Canela</b> <span>{match.elo}</span></div>
        <Board
          fen={chess.fen()} orientation={match.color} movable={match.color} onMove={over ? undefined : push}
          lastMove={match.ucis.at(-1)} arrows={hintUci && hintFen === chess.fen() ? [{ uci: hintUci, color: ARROW.mejor }] : []}
        />
        <div className="player"><b>{settings.username}</b></div>
      </div>
      <div className="side">
        <Says mood={outcome === 'win' ? 'sorpresa' : over ? 'contento' : myTurn ? 'contento' : 'pensando'}>
          {outcome ? (
            <><h2>{outcome === 'win' ? 'Ganaste' : outcome === 'draw' ? 'Quedaron tablas' : resigned ? 'Te rendiste' : 'Canela ganó'}</h2>
              <p>{settings.adaptive && !match.helped && !match.startFen ? `Tu siguiente rival tendrá nivel ${settings.playElo}.` : 'El nivel se queda igual en esta partida.'}</p></>
          ) : error ? (
            <><p>{error}</p><button className="link" onClick={() => setAttempt(attempt + 1)}>Reintentar</button></>
          ) : <p>{myTurn ? (chess.inCheck() ? 'Estás en jaque.' : 'Te toca.') : 'Déjame pensar…'}</p>}
        </Says>
        <div className="row">
          {over ? (
            <>{savedId && <button className="btn" onClick={() => go('revision', savedId)}>Revisar partida</button>}
              <button className="btn quiet" onClick={onLeave}>Jugar otra</button></>
          ) : (
            <><button className="btn quiet" disabled={!myTurn} onClick={askHint}>Pista</button>
              <button className="btn quiet" disabled={!canUndo} onClick={undo}>Deshacer</button>
              <button className="btn quiet" onClick={() => (match.ucis.length < 2 ? (localStorage.removeItem(KEY), onLeave()) : confirm('¿Rendirte en esta partida?') && setResigned(true))}>
                {match.ucis.length < 2 ? 'Salir' : 'Rendirme'}</button></>
          )}
        </div>
        <p className="line">{history.map((s, i) => `${i % 2 === 0 && !match.startFen ? `${i / 2 + 1}. ` : ''}${formatSan(s, settings.notation)}`).join(' ')}</p>
      </div>
    </div>
  )
}
