import { useMemo, useState } from 'react'
import { fromPgn, splitPgn } from '../lib/chesscom'
import { parseGame } from '../lib/analysis'
import { rivalOf, shortDate, timeClassLabel, OUTCOME } from '../lib/words'
import type { Color } from '../lib/types'
import { go } from '../router'
import { useStore } from '../store'
import { Says } from '../components/Cat'

export function Games() {
  const { games, analyses, sync, syncGames, analyze, job, settings } = useStore()
  const [time, setTime] = useState('')
  const [outcome, setOutcome] = useState('')
  const [pending, setPending] = useState(false)
  const [limit, setLimit] = useState(40)
  const [pasting, setPasting] = useState(false)
  const classes = useMemo(() => [...new Set(games.map((g) => g.timeClass))], [games])
  const shown = games.filter((g) =>
    (!time || g.timeClass === time) && (!outcome || g.outcome === outcome) && (!pending || !analyses.has(g.id)))
  const batch = shown.filter((g) => !analyses.has(g.id)).slice(0, 10)

  return (
    <>
      <div className="title">
        <h1>Partidas</h1>
        <div className="row">
          <button className="btn quiet" onClick={() => setPasting(!pasting)}>Pegar PGN</button>
          <button className="btn quiet" disabled={sync.status === 'loading'} onClick={() => syncGames()}>
            {sync.status === 'loading' ? sync.message : 'Actualizar'}
          </button>
        </div>
      </div>
      {sync.status === 'error' && <p className="notice bad" role="alert">{sync.message}</p>}
      {pasting && <PastePgn onDone={() => setPasting(false)} />}
      {games.length === 0 ? (
        sync.status !== 'loading' && <Says mood="dormido"><p>Todavía no hay partidas de {settings.username}. Toca Actualizar para traerlas de chess.com, o pega un PGN.</p></Says>
      ) : (
        <>
          <div className="filters">
            <select aria-label="Ritmo" value={time} onChange={(e) => setTime(e.target.value)}>
              <option value="">Todos los ritmos</option>
              {classes.map((c) => <option key={c} value={c}>{timeClassLabel(c)}</option>)}
            </select>
            <select aria-label="Resultado" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
              <option value="">Todos los resultados</option>
              <option value="win">Ganadas</option><option value="loss">Perdidas</option><option value="draw">Tablas</option>
            </select>
            <label className="check"><input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} /> Sin analizar</label>
            {batch.length > 0 && (
              <button className="btn" disabled={!!job && !job.auto} onClick={() => analyze(batch.map((g) => g.id))}>
                Analizar {batch.length === 1 ? 'la partida pendiente' : `${batch.length} partidas`}
              </button>
            )}
          </div>
          <ul className="games">
            {shown.slice(0, limit).map((g) => {
              const a = analyses.get(g.id)
              const rival = rivalOf(g)
              return (
                <li key={g.id}>
                  <button onClick={() => go('revision', g.id)}>
                    <span className={`result ${g.outcome}`}>{OUTCOME[g.outcome]}</span>
                    <span className="who"><b>{rival.name}{rival.rating ? ` (${rival.rating})` : ''}</b>
                      <small>{g.opening}</small></span>
                    <span className="when">{timeClassLabel(g.timeClass)}<small>{shortDate(g.endTime)}</small></span>
                    <span className="acc">{a ? <><b>{a.accuracy[g.userColor].toFixed(0)}%</b><small>precisión</small></> : <small>Sin analizar</small>}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {shown.length === 0 && <p>Ninguna partida coincide con estos filtros.</p>}
          <div className="row center">
            {shown.length > limit && <button className="btn quiet" onClick={() => setLimit(limit + 40)}>Ver más</button>}
            {sync.olderLeft && <button className="btn quiet" disabled={sync.status === 'loading'} onClick={() => syncGames(true)}>Traer meses anteriores</button>}
          </div>
        </>
      )}
    </>
  )
}

function PastePgn({ onDone }: { onDone: () => void }) {
  const { addGames, settings } = useStore()
  const [text, setText] = useState('')
  const [color, setColor] = useState<Color>('w')
  const [error, setError] = useState('')
  const save = async () => {
    try {
      const list = splitPgn(text).map((p) => {
        if (!parseGame(p).moves.length) throw new Error()
        return fromPgn(p, settings.username, color)
      })
      if (!list.length) throw new Error()
      await addGames(list)
      onDone()
      if (list.length === 1) go('revision', list[0].id)
    } catch {
      setError('Ese texto no es un PGN válido. Copia la partida completa, con encabezados y jugadas.')
    }
  }
  return (
    <div className="panel stack">
      <label className="stack">PGN de una o varias partidas
        <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      </label>
      <label>Si tu usuario no aparece, jugabas con{' '}
        <select value={color} onChange={(e) => setColor(e.target.value as Color)}><option value="w">blancas</option><option value="b">negras</option></select>
      </label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="row"><button className="btn" disabled={!text.trim()} onClick={save}>Guardar partidas</button>
        <button className="btn quiet" onClick={onDone}>Cancelar</button></div>
    </div>
  )
}
