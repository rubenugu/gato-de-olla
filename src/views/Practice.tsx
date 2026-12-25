import { Chess } from 'chess.js'
import { useMemo, useState } from 'react'
import { ask } from '../components/Ask'
import { ARROW, Board } from '../components/Board'
import { Hero, Says } from '../components/Cat'
import { Icon } from '../components/Icon'
import { MOTIF_LABEL, uciToMove, winPercent } from '../lib/analysis'
import { engines } from '../lib/engine'
import { play } from '../lib/sound'
import { grade, isDue, pickLesson } from '../lib/srs'
import type { Exercise, Motif } from '../lib/types'
import { ideaOf } from '../lib/idea'
import { inWords, rivalOf, shortDate } from '../lib/words'
import { go } from '../router'
import { useStore } from '../store'

type Status = 'jugar' | 'revisando' | 'bien' | 'casi' | 'respuesta'

export function Practice({ motif }: { motif?: string }) {
  const { exercises, analyses, settings } = useStore()
  const pool = motif ? exercises.filter((e) => e.motif === motif) : exercises
  const [lesson, setLesson] = useState<Exercise[] | null>(null)
  const due = pool.filter((e) => isDue(e)).length

  if (lesson) return <Lesson initial={lesson} onExit={() => setLesson(null)} />

  const learned = pool.filter((e) => e.box >= 3).length
  const upcoming = pool.filter((e) => !isDue(e)).sort((a, b) => a.due - b.due)[0]
  return (
    <Hero mood={due ? 'contento' : 'dormido'}>
      <h1>{motif && MOTIF_LABEL[motif as Motif] ? MOTIF_LABEL[motif as Motif] : 'Practica con tus errores'}</h1>
      {due > 0 ? (
        <>
          <p>Hay {due} {due === 1 ? 'posición' : 'posiciones'} de tus partidas donde había algo mejor. Encuéntralo.</p>
          <button className="btn big" onClick={() => setLesson(pickLesson(pool))}>Empezar lección</button>
        </>
      ) : pool.length ? (
        <p>Terminaste los repasos de hoy. El siguiente toca el {shortDate(upcoming.due / 1000)}.</p>
      ) : (
        <>
          <p>{analyses.size ? 'Las partidas que analizaste no dejaron errores para practicar. Analiza algunas más.' : 'Los ejercicios salen de tus errores. Analiza una partida para crear los primeros.'}</p>
          <button className="btn big" onClick={() => go('partidas')}>Elegir partidas</button>
        </>
      )}
      {pool.length > 0 && (
        <div className="learned"><progress value={learned} max={pool.length} aria-label="Posiciones aprendidas" /><b>{learned} de {pool.length} aprendidas</b></div>
      )}
      <button className="tile oro" onClick={() => go('tactica')}>
        <span><b>Problemas de táctica</b><small>Tu nivel: {settings.puzzleElo}</small></span><Icon name="sig" /></button>
      {motif && <a href="#/ejercicios">Ver todos los ejercicios</a>}
    </Hero>
  )
}

function Lesson({ initial, onExit }: { initial: Exercise[]; onExit: () => void }) {
  const { settings, saveExercise, earn, games, analyses } = useStore()
  const [queue, setQueue] = useState(initial)
  const [index, setIndex] = useState(0)
  const [status, setStatus] = useState<Status>('jugar')
  const [tries, setTries] = useState(0)
  const [hint, setHint] = useState(false)
  const [tried, setTried] = useState<string | null>(null)
  const [[message, detail], setMessage] = useState<[string, string?]>([''])
  const [score, setScore] = useState({ first: 0, beans: 0 })

  const ex = queue[index]
  const repeat = index >= initial.length
  const fen = useMemo(() => {
    if (!ex) return ''
    const c = new Chess(ex.fen)
    if (tried) c.move(uciToMove(tried))
    return c.fen()
  }, [ex, tried])

  if (!ex) {
    return (
      <Hero mood="celebra" tone="noche" party>
        <h1>Lección terminada</h1>
        <p>Acertaste {score.first} de {initial.length} al primer intento y ganaste {score.beans} granos.</p>
        <button className="btn big" onClick={onExit}>Continuar</button>
      </Hero>
    )
  }

  const best = inWords(ex.fen, ex.bestUci)
  const analysis = analyses.get(ex.gameId)
  const review = analysis?.moves[ex.ply - 1]
  /** El porqué sale del análisis de la partida, si sigue siendo el mismo. */
  const ideaFor = (m = review, after = analysis?.evals[ex.ply]) =>
    m && after && m.before === ex.fen && m.bestUci === ex.bestUci ? ideaOf(m, analysis!.evals[ex.ply - 1], after) : null
  const game = games.find((g) => g.id === ex.gameId)
  const sound = (s: 'bien' | 'mal') => settings.sound && play(s)
  const reward = (n: number) => {
    earn(n)
    setScore((s) => ({ ...s, beans: s.beans + n }))
  }

  const succeed = (text: string, why?: string) => {
    const clean = tries === 0 && !hint
    setStatus('bien')
    setMessage([text, why])
    sound('bien')
    if (!repeat && tries === 0) saveExercise(grade(ex, clean))
    if (clean && !repeat) setScore((s) => ({ ...s, first: s.first + 1 }))
    reward(clean ? 10 : 5)
  }
  const giveHint = async () => { if (await ask('¿Quieres una pista?', 'Ver pista')) setHint(true) }
  const reveal = async () => {
    if (!await ask('¿Te muestro la respuesta?', 'Ver respuesta')) return
    if (!repeat && tries === 0) saveExercise(grade(ex, false))
    if (!repeat) setQueue((q) => [...q, ex])
    setTried(null)
    setStatus('respuesta')
    setMessage([`Lo mejor era ${best}.`, ideaFor()?.why])
  }

  const answer = async (uci: string) => {
    setTried(uci)
    if (uci === ex.bestUci) return succeed('¡Muy bien! Es la mejor jugada.', ideaFor()?.why)
    const after = new Chess(ex.fen)
    after.move(uciToMove(uci))
    if (after.isCheckmate()) return succeed('Jaque mate.')
    setStatus('revisando')
    let good = false
    let harm = uci === ex.playedUci ? ideaFor()?.harm : ''
    // La jugada que ya sabemos que fue un error no necesita revisión.
    if (uci !== ex.playedUci && !after.isGameOver()) {
      try {
        const engine = await engines.getLive(settings.engine)
        const { lines } = await engine.search(after.fen(), { depth: 14, movetime: 3000 })
        if (lines[0]) {
          const white = winPercent(lines[0])
          good = ex.winBefore - (ex.color === 'w' ? white : 100 - white) < 5
          harm = review && ideaFor({ ...review, uci, cls: 'grave', motif: undefined }, lines[0])?.harm
        }
      } catch {
        // Sin motor solo se acepta la jugada guardada.
      }
    }
    if (good) return succeed(`También es buena. Yo prefería ${best}.`)
    if (!repeat && tries === 0) saveExercise(grade(ex, false))
    setTries(tries + 1)
    setStatus('casi')
    setMessage([uci === ex.playedUci ? 'Eso fue lo que jugaste en la partida.' : 'Hay algo mejor.', `${harm || 'Con esto pierdes ventaja.'} Busca otra idea.`])
    sound('mal')
  }

  const next = () => {
    setIndex(index + 1)
    setStatus('jugar')
    setTries(0)
    setHint(false)
    setTried(null)
  }

  const done = status === 'bien' || status === 'respuesta'
  return (
    <div className="lesson">
      <div className="lesson-top">
        <button className="icon" onClick={onExit} aria-label="Salir de la lección"><Icon name="cerrar" /></button>
        <progress className="goal" value={index + (done ? 1 : 0)} max={queue.length} aria-label="Avance de la lección" />
      </div>
      <Says mood={status === 'bien' ? 'fascinada' : status === 'casi' ? 'confundida' : status === 'respuesta' ? 'nerd' : status === 'revisando' ? 'pensando' : hint ? 'penosa' : 'contento'} watch={tried?.slice(2, 4)}>
        {status === 'jugar' ? (
          <><p><b>Juegan las {ex.color === 'w' ? 'blancas' : 'negras'}. Encuentra la mejor jugada.</b></p>
            <p className="muted">{game ? `Contra ${rivalOf(game).name}, jugada ${Math.ceil(ex.ply / 2)}` : `Jugada ${Math.ceil(ex.ply / 2)}`}</p></>
        ) : status === 'revisando' ? <p>Revisando tu jugada…</p> : (
          <><p><b>{message}</b> {detail}</p>
            {done && <a href={`#/revision/${encodeURIComponent(ex.gameId)}`}>Ver la partida</a>}</>
        )}
      </Says>
      <div className="lesson-board">
        <Board
          fen={fen} orientation={ex.color} movable={ex.color} lastMove={tried ?? undefined}
          onMove={status === 'jugar' ? answer : undefined}
          hint={hint && status === 'jugar' ? ex.bestUci.slice(0, 2) : undefined}
          arrows={status === 'respuesta' ? [{ uci: ex.bestUci, color: ARROW.mejor }] : []}
        />
      </div>
      <div className="sheet">
        {status === 'jugar' && (
          <><button className="btn quiet" onClick={giveHint} disabled={hint}><Icon name="foco" size={20} /> Pista</button>
            <button className="btn quiet" onClick={reveal}>Ver respuesta</button></>
        )}
        {status === 'casi' && (
          <><button className="btn quiet" onClick={reveal}>Ver respuesta</button>
            <button className="btn" onClick={() => { setTried(null); setStatus('jugar') }}>Intentar otra vez</button></>
        )}
        {done && (
          <button className="btn" autoFocus onClick={next}>Continuar</button>
        )}
      </div>
    </div>
  )
}
