import { Chess } from 'chess.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ask } from '../components/Ask'
import { ARROW, Board } from '../components/Board'
import { Hero, Says } from '../components/Cat'
import { Icon } from '../components/Icon'
import { uciToMove } from '../lib/analysis'
import { fromPgn } from '../lib/chesscom'
import { engines } from '../lib/engine'
import { canWinOnTime, clkComment, CLOCKS, engineMove, formatClock, MAX_ELO, MIN_ELO, nextElo, parseControl, thinkTime } from '../lib/play'
import { formatSan } from '../lib/san'
import { play } from '../lib/sound'
import type { Color, Outcome } from '../lib/types'
import { go } from '../router'
import { useStore } from '../store'

interface Match {
  startFen?: string; ucis: string[]; color: Color; elo: number; helped: boolean
  /** Control de tiempo, milisegundos restantes de cada color y reloj después de cada jugada. */
  clock?: string; left?: Record<Color, number>; clks?: number[]
}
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
    <Hero>
      <h1>Juega contra Canela</h1>
      {startFen && <div className="mini"><Board fen={startFen} orientation={color === 'b' ? 'b' : 'w'} /></div>}
      <div className="stack setup">
        <label className="stack">Nivel {settings.playElo}, {roast(settings.playElo)}
          <input type="range" min={MIN_ELO} max={MAX_ELO} step={10} value={settings.playElo} onChange={(e) => updateSettings({ playElo: Number(e.target.value) })} />
        </label>
        {!startFen && <label className="check"><input type="checkbox" checked={settings.adaptive} onChange={(e) => updateSettings({ adaptive: e.target.checked })} /> Ajustar el nivel según mis resultados</label>}
        <fieldset className="chips"><legend>Reloj</legend>
          {CLOCKS.map(([v, label]) => (
            <label key={v}><input type="radio" name="clock" checked={settings.clock === v} onChange={() => updateSettings({ clock: v })} /><span>{label}</span></label>
          ))}
        </fieldset>
        <fieldset className="colors"><legend>Tus piezas</legend>
          {([['w', 'Blancas'], ['b', 'Negras'], ['azar', 'Al azar']] as const).map(([v, label]) => (
            <label key={v}><input type="radio" name="color" checked={color === v} onChange={() => setColor(v)} />
              <span>{v !== 'b' && <img src="./piezas/wK.webp" alt="" />}{v !== 'w' && <img src="./piezas/bK.webp" alt="" />}</span>{label}</label>
          ))}
        </fieldset>
        <button className="btn big" onClick={() => setMatch({
          startFen, ucis: [], elo: settings.playElo, helped: false,
          ...(settings.clock ? { clock: settings.clock, left: { w: parseControl(settings.clock).base, b: parseControl(settings.clock).base }, clks: [] } : {}),
          color: color === 'azar' ? (Math.random() < 0.5 ? 'w' : 'b') : color,
        })}>Empezar partida</button>
      </div>
    </Hero>
  )
}

function Table({ initial, onLeave }: { initial: Match; onLeave: () => void }) {
  const { settings, updateSettings, addGames, earn } = useStore()
  const [match, setMatch] = useState(initial)
  const [resigned, setResigned] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  // Al terminar se ve un momento la última jugada y luego la escena de Canela.
  const [scene, setScene] = useState(false)
  const [winScene] = useState<'ganas' | 'punito'>(() => (Math.random() < 0.5 ? 'ganas' : 'punito'))
  const [savedId, setSavedId] = useState<string | null>(null)
  const finished = useRef(false)
  const chess = useMemo(() => build(match), [match])
  const [flagged, setFlagged] = useState<Color | null>(null)
  const over = resigned || !!flagged || chess.isGameOver()
  const myTurn = chess.turn() === match.color
  const timed = !!match.clock
  // El reloj arranca cuando cada quien hizo su primera jugada.
  const ticking = timed && !over && match.ucis.length >= 2
  const turnStart = useRef(performance.now())
  const live = useRef({ match, ticking, turn: chess.turn() })
  live.current = { match, ticking, turn: chess.turn() }
  const [, repaint] = useState(0)
  const remaining = (c: Color) => match.left![c] - (ticking && chess.turn() === c ? performance.now() - turnStart.current : 0)
  const outcome: Outcome | null = !over ? null : resigned ? 'loss'
    : flagged ? (!canWinOnTime(chess.fen(), flagged === 'w' ? 'b' : 'w') ? 'draw' : flagged === match.color ? 'loss' : 'win')
    : chess.isCheckmate() ? (myTurn ? 'loss' : 'win') : 'draw'
  const history = chess.history()
  const position = chess.fen()

  const push = (uci: string) => {
    setHint(null)
    if (settings.sound) play('mover')
    const { ticking: running, turn } = live.current
    const spent = running ? performance.now() - turnStart.current : 0
    turnStart.current = performance.now()
    setMatch((m) => {
      if (!m.left) return { ...m, ucis: [...m.ucis, uci] }
      const left = Math.max(0, m.left[turn] - spent) + (running ? parseControl(m.clock!).inc : 0)
      return { ...m, ucis: [...m.ucis, uci], left: { ...m.left, [turn]: left }, clks: [...m.clks!, left] }
    })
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
    if (!ticking) return
    const timer = setInterval(() => {
      const { turn, match: m } = live.current
      if (m.left![turn] - (performance.now() - turnStart.current) <= 0) setFlagged(turn)
      repaint((n) => n + 1)
    }, 100)
    return () => clearInterval(timer)
  }, [ticking])

  // Al salir o bloquear el celular el reloj se pausa y conserva lo que ya corrió.
  useEffect(() => {
    if (!timed) return
    const pause = () => {
      const { ticking: running, turn, match: m } = live.current
      if (!running) return
      const left = Math.max(0, m.left![turn] - (performance.now() - turnStart.current))
      turnStart.current = performance.now()
      const next = { ...m, left: { ...m.left!, [turn]: left } }
      live.current.match = next
      setMatch(next)
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // Sin almacenamiento, la partida solo vive en esta pantalla.
      }
    }
    const change = () => {
      if (document.visibilityState === 'hidden') pause()
      else turnStart.current = performance.now()
    }
    document.addEventListener('visibilitychange', change)
    addEventListener('pagehide', pause)
    return () => {
      pause()
      document.removeEventListener('visibilitychange', change)
      removeEventListener('pagehide', pause)
    }
  }, [timed])

  useEffect(() => {
    if (over || myTurn) return
    const controller = new AbortController()
    setError('')
    const minimum = new Promise((r) => setTimeout(r, match.left ? thinkTime(match.left[chess.turn()]) : 450))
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
  }, [position, over, attempt])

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
    if (match.clock) headers.TimeControl = match.clock
    if (flagged) headers.Termination = 'tiempo'
    const copy = match.startFen ? new Chess(match.startFen) : new Chess()
    match.ucis.forEach((u, i) => {
      copy.move(uciToMove(u))
      if (match.clks?.[i] !== undefined) copy.setComment(clkComment(match.clks[i]))
    })
    for (const [k, v] of Object.entries(headers)) copy.setHeader(k, v)
    const now = Math.floor(Date.now() / 1000)
    const game = { ...fromPgn(copy.pgn(), settings.username, match.color, 'local'), id: `local-${Date.now()}`, endTime: now, userColor: match.color, outcome }
    void addGames([game]).then(() => setSavedId(game.id))
  }, [outcome, flagged, match, settings, updateSettings, addGames, earn])

  useEffect(() => {
    if (!outcome || outcome === 'draw') return
    const timer = setTimeout(() => setScene(true), resigned ? 300 : 1600)
    return () => clearTimeout(timer)
  }, [outcome, resigned])

  // En el celular las jugadas van en un solo renglón: se muestra el final.
  const moves = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (moves.current) moves.current.scrollLeft = moves.current.scrollWidth
  }, [position])

  const undo = () => {
    // Regresa hasta tu turno anterior.
    const n = myTurn ? 2 : 1
    setHint(null)
    setMatch((m) => ({ ...m, helped: true, ucis: m.ucis.slice(0, -n) }))
  }
  const askHint = async () => {
    if (!await ask('¿Quieres una pista?', 'Ver pista') || finished.current) return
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
  const title = outcome === 'win' ? '¡Le ganaste a Canela!' : outcome === 'draw' ? 'Quedaron tablas' : resigned ? 'Te rendiste' : 'Canela te ganó esta'
  const turns = Math.ceil(history.length / 2)
  const how = resigned ? '' : flagged ? `${flagged === match.color ? 'Se acabó tu tiempo' : 'Se le acabó el tiempo'}. ` : chess.isCheckmate() ? `Jaque mate en ${turns} ${turns === 1 ? 'jugada' : 'jugadas'}. ` : ''
  const level = settings.adaptive && !match.helped && !match.startFen ? `Tu siguiente rival tendrá nivel ${settings.playElo}.` : 'El nivel se queda igual en esta partida.'
  const after = (
    <>
      <button className="btn oro" onClick={onLeave}>Jugar otra</button>
      {savedId && <button className="btn quiet" onClick={() => go('revision', savedId)}>{outcome === 'loss' ? 'Ver dónde se fue' : 'Revisar partida'}</button>}
    </>
  )

  if (scene) {
    return (
      <Hero scene={outcome === 'win' ? winScene : 'pierdes'} king={match.color} tone="noche">
        <h1>{title}</h1>
        <p role="status">{how}{level}</p>
        <div className="row">{after}</div>
        <button className="link" onClick={() => setScene(false)}>Ver el tablero</button>
      </Hero>
    )
  }
  return (
    <div className="review">
      <div className="board-col">
        <div className="player"><b>Canela</b> <span>{match.elo}</span>{timed && <Clock ms={remaining(match.color === 'w' ? 'b' : 'w')} on={!over && !myTurn} />}</div>
        <Board
          fen={chess.fen()} orientation={match.color} movable={match.color} onMove={over ? undefined : push}
          lastMove={match.ucis.at(-1)} arrows={hintUci && hintFen === chess.fen() ? [{ uci: hintUci, color: ARROW.mejor }] : []}
        />
        <div className="player"><b>{settings.username}</b>{timed && <Clock ms={remaining(match.color)} on={!over && myTurn} />}</div>
      </div>
      <div className="side sheet-paper noche">
        <Says mood={outcome === 'win' ? 'sorpresa' : over ? 'contento' : hint ? 'penosa' : chess.inCheck() ? 'sorpresa' : myTurn ? 'contento' : 'pensando'} watch={match.ucis.at(-1)?.slice(2, 4)}>
          {outcome ? (
            <><h2>{title}</h2><p>{how}{level}</p></>
          ) : error ? (
            <><p>{error}</p><button className="link" onClick={() => setAttempt(attempt + 1)}>Reintentar</button></>
          ) : (
            <><p>{myTurn ? (chess.inCheck() ? 'Estás en jaque.' : 'Te toca.') : 'Déjame pensar…'}</p>
              {history.length > 0 && <p className="line played" ref={moves}>{history.map((s, i) => `${i % 2 === 0 && !match.startFen ? `${i / 2 + 1}. ` : ''}${formatSan(s, settings.notation)}`).join(' ')}</p>}</>
          )}
        </Says>
        <div className="row">
          {over ? (
            after
          ) : (
            <><button className="btn quiet" disabled={!myTurn} onClick={askHint}><Icon name="foco" size={20} /> Pista</button>
              {!timed && <button className="btn quiet" disabled={!canUndo} onClick={undo}>Deshacer</button>}
              <button className="btn dark" onClick={async () => {
                if (match.ucis.length < 2) return localStorage.removeItem(KEY), onLeave()
                // La partida pudo terminar por tiempo mientras la pregunta estaba abierta.
                if (await ask('¿Te rindes en esta partida?', 'Rendirme') && !finished.current) setResigned(true)
              }}>
                {match.ucis.length < 2 ? 'Salir' : 'Rendirme'}</button></>
          )}
        </div>
      </div>
    </div>
  )
}

function Clock({ ms, on }: { ms: number; on: boolean }) {
  return <span className={`clock ${on ? 'on' : ''} ${ms < 20_000 ? 'low' : ''}`} role="timer">{formatClock(ms)}</span>
}
