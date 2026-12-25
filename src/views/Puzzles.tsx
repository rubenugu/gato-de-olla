import { Chess } from 'chess.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ask } from '../components/Ask'
import { ARROW, Board } from '../components/Board'
import { Says } from '../components/Cat'
import { Icon } from '../components/Icon'
import { playLine, uciToMove } from '../lib/analysis'
import { engines } from '../lib/engine'
import { play } from '../lib/sound'
import { nextPuzzleElo, pickPuzzle, solverOf, themeNames, type Puzzle } from '../lib/tactics'
import { payoff, whyNot } from '../lib/idea'
import { inWords } from '../lib/words'
import { useStore } from '../store'

type Status = 'jugar' | 'rival' | 'mal' | 'bien' | 'respuesta'

export function Puzzles() {
  const { settings, puzzles, savePuzzle, updateSettings, earn } = useStore()
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [step, setStep] = useState(0)
  const [wrong, setWrong] = useState<string | null>(null)
  /** Por qué falló; null mientras se revisa. */
  const [reason, setReason] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>('rival')
  const [hint, setHint] = useState(false)
  const [change, setChange] = useState<number | null>(null)
  const [error, setError] = useState('')
  const done = useRef(puzzles)
  done.current = puzzles
  const elo = useRef(settings.puzzleElo)
  elo.current = settings.puzzleElo

  const load = useCallback(async () => {
    setError('')
    try {
      const next = await pickPuzzle(elo.current, done.current)
      if (!next) return setError('Ya resolviste todos los problemas del paquete.')
      setPuzzle(next)
      setStep(0)
      setWrong(null)
      setHint(false)
      setChange(null)
      setStatus('rival')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => { void load() }, [load])

  // Las jugadas en posición par son del rival y salen solas.
  useEffect(() => {
    if (!puzzle || status !== 'rival') return
    const timer = setTimeout(() => {
      setStep((s) => s + 1)
      setStatus('jugar')
      if (settings.sound) play('mover')
    }, step === 0 ? 900 : 500)
    return () => clearTimeout(timer)
  }, [puzzle, status, step, settings.sound])

  const before = useMemo(() => (puzzle ? playLine(puzzle.fen, puzzle.moves, step).fen : ''), [puzzle, step])
  const fen = useMemo(() => (wrong ? playLine(before, [wrong]).fen : before), [before, wrong])

  useEffect(() => {
    if (!puzzle || !wrong || status !== 'mal') return
    const stop = new AbortController()
    const tell = (text: string) => { if (!stop.signal.aborted) setReason(text) }
    const solution = puzzle.moves.slice(step)
    if (new Chess(fen).isGameOver()) tell(whyNot(before, wrong, solution))
    else {
      engines.getLive(settings.engine)
        .then((e) => e.search(fen, { depth: 14, movetime: 3000, signal: stop.signal }))
        .then(({ lines }) => tell(whyNot(before, wrong, solution, lines[0])))
        // Sin motor se queda el aviso general.
        .catch(() => tell(''))
    }
    return () => stop.abort()
  }, [puzzle, step, wrong, status, before, fen, settings.engine])

  if (error) return <Says mood="triste"><p>{error}</p><button className="link" onClick={load}>Reintentar</button></Says>
  if (!puzzle) return null

  const me = solverOf(puzzle)
  const best = puzzle.moves[step]
  /** Solo cuenta el primer resultado de cada problema. */
  const record = (ok: boolean) => {
    if (change !== null) return
    const next = nextPuzzleElo(settings.puzzleElo, puzzle.rating, ok)
    setChange(next - settings.puzzleElo)
    updateSettings({ puzzleElo: next })
    savePuzzle({ id: puzzle.id, ok, at: Date.now() })
  }
  const answer = (uci: string) => {
    const after = new Chess(fen)
    after.move(uciToMove(uci))
    // Lichess acepta cualquier mate, aunque no sea el de la solución.
    if (uci !== best && !after.isCheckmate()) {
      setWrong(uci)
      setReason(null)
      setStatus('mal')
      record(false)
      if (settings.sound) play('mal')
      return
    }
    if (uci !== best) setWrong(uci)
    else setStep(step + 1)
    if (uci !== best || step + 1 >= puzzle.moves.length) {
      const clean = change === null && !hint
      record(!hint)
      setStatus('bien')
      earn(clean ? 10 : 3)
      if (settings.sound) play('bien')
    } else {
      setHint(false)
      setStatus('rival')
      if (settings.sound) play('mover')
    }
  }
  const giveHint = async () => { if (await ask('¿Quieres una pista?', 'Ver pista')) setHint(true) }
  const reveal = async () => {
    if (!await ask('¿Te muestro la respuesta?', 'Ver respuesta')) return
    record(false)
    setWrong(null)
    setStatus('respuesta')
  }
  /** Tus jugadas que faltaban, con palabras. */
  const line = () => {
    const c = new Chess(fen)
    return puzzle.moves.slice(step).flatMap((u, i) => {
      const words = i % 2 ? [] : [inWords(c.fen(), u)]
      c.move(uciToMove(u))
      return words
    }).join('; luego, ')
  }
  const start = playLine(puzzle.fen, puzzle.moves.slice(0, 1)).fen
  const prize = payoff(start, puzzle.moves.slice(1), me, true, true)
  const why = !prize ? '' : prize.mate ? ` Así das jaque mate${prize.at ? ` en ${prize.at / 2 + 1} jugadas` : ''}.` : ` Así ganas ${prize.what}.`
  const last = wrong ?? puzzle.moves[step - 1]
  const finished = status === 'bien' || status === 'respuesta'
  const names = themeNames(puzzle)

  return (
    <div className="lesson">
      <div className="title"><h1>Táctica</h1><span>Tu nivel: <b>{settings.puzzleElo}</b>{change !== null && ` (${change >= 0 ? '+' : '−'}${Math.abs(change)})`}</span></div>
      <Says mood={status === 'bien' ? 'fascinada' : status === 'mal' ? 'confundida' : status === 'respuesta' ? 'nerd' : hint ? 'penosa' : 'contento'} watch={last?.slice(2, 4)}>
        {finished ? (
          <><p>{status === 'bien' ? <><b>¡Muy bien! Lo resolviste.</b>{why}</> : <><b>La solución:</b> {line()}.{prize?.mate ? '' : why}</>}</p>
            {names.length > 0 && <p className="muted">Tema: {names.join(', ')}</p>}
            <a href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">Ver en Lichess (nivel {puzzle.rating})</a></>
        ) : status === 'mal' ? <p><b>Esa no es.</b> {reason === null ? 'Revisando por qué…' : `${reason} Busca otra idea.`}</p>
          : <p><b>{`Juegan las ${me === 'w' ? 'blancas' : 'negras'}. Encuentra la jugada ganadora.`}</b></p>}
      </Says>
      <div className="lesson-board">
        <Board fen={fen} orientation={me} movable={me} lastMove={last} onMove={status === 'jugar' ? answer : undefined}
          hint={hint && status === 'jugar' ? best.slice(0, 2) : undefined}
          arrows={status === 'respuesta' && best ? [{ uci: best, color: ARROW.mejor }] : []} />
      </div>
      <div className="sheet">
        {(status === 'jugar' || status === 'rival') && (
          <><button className="btn quiet" onClick={giveHint} disabled={hint || status === 'rival'}><Icon name="foco" size={20} /> Pista</button>
            <button className="btn quiet" disabled={status === 'rival'} onClick={reveal}>Ver respuesta</button></>
        )}
        {status === 'mal' && (
          <><button className="btn quiet" onClick={reveal}>Ver respuesta</button>
            <button className="btn" onClick={() => { setWrong(null); setStatus('jugar') }}>Intentar otra vez</button></>
        )}
        {finished && (
          <button className="btn" autoFocus onClick={load}>Siguiente</button>
        )}
      </div>
    </div>
  )
}
