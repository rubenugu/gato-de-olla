import { Bars, Trend } from '../components/Charts'
import { Says } from '../components/Cat'
import { MOTIF_LABEL, PHASE_LABEL } from '../lib/analysis'
import { accuracyTrend, byClock, byMotif, byPhase, headline, openingTable, type Reviewed } from '../lib/patterns'
import type { Phase } from '../lib/types'
import { rivalOf, shortDate, timeClassLabel } from '../lib/words'
import { go } from '../router'
import { useStore } from '../store'
import { useMemo, useState } from 'react'

export function Patterns() {
  const { games: all, analyses, analyze, job } = useStore()
  const [time, setTime] = useState('')
  const [color, setColor] = useState('')
  const classes = useMemo(() => [...new Set(all.map((g) => g.timeClass))], [all])
  const games = useMemo(() => all.filter((g) => (!time || g.timeClass === time) && (!color || g.userColor === color)), [all, time, color])
  const reviewed = useMemo<Reviewed[]>(
    () => games.flatMap((game) => (analyses.has(game.id) ? [{ game, analysis: analyses.get(game.id)! }] : [])), [games, analyses])
  const finding = headline(reviewed)
  const openings = openingTable(games).slice(0, 10)
  const clock = byClock(reviewed).filter((r) => r.moves > 0)
  const pending = games.filter((g) => !analyses.has(g.id)).slice(0, 10).map((g) => g.id)
  const trend = accuracyTrend(reviewed)
  const motifs = byMotif(reviewed)

  return (
    <>
      <div className="title"><h1>Patrones</h1>
        <div className="row">
          <select aria-label="Ritmo" value={time} onChange={(e) => setTime(e.target.value)}>
            <option value="">Todos los ritmos</option>{classes.map((c) => <option key={c} value={c}>{timeClassLabel(c)}</option>)}
          </select>
          <select aria-label="Color" value={color} onChange={(e) => setColor(e.target.value)}>
            <option value="">Ambos colores</option><option value="w">Con blancas</option><option value="b">Con negras</option>
          </select>
        </div>
      </div>

      <Says mood={finding ? 'pensando' : 'dormido'}>
        <p>{finding ? finding.text : `Con ${reviewed.length === 1 ? 'una partida analizada' : `${reviewed.length} partidas analizadas`} todavía es pronto para ver patrones. Analiza al menos 3.`}</p>
        {finding && <p className="muted">Según {reviewed.length} partidas analizadas. Mientras más analices, más confiable es.</p>}
        {pending.length > 0 && <button className="btn" disabled={!!job && !job.auto} onClick={() => analyze(pending)}>Analizar {pending.length} más</button>}
      </Says>

      {reviewed.length > 0 && (
        <div className="grid">
          {trend.length > 1 && (
            <section className="panel wide"><h2>Precisión por partida</h2>
              <Trend points={trend.map((t) => ({ value: t.value, label: `${rivalOf(t.game).name}, ${shortDate(t.game.endTime)}` }))} />
            </section>
          )}
          {motifs.length > 0 && (
            <section className="panel"><h2>Qué tipo de errores cometes</h2>
              <Bars rows={motifs.map((m) => ({ label: MOTIF_LABEL[m.motif], value: m.count, onClick: () => go('ejercicios', m.motif) }))} />
            </section>
          )}
          <section className="panel"><h2>En qué fase fallas</h2>
            <Bars unit="%" rows={byPhase(reviewed).filter((p) => p.moves).map((p) => ({ label: PHASE_LABEL[p.key as Phase], value: p.rate, note: `${p.errors} errores en ${p.moves} jugadas` }))} />
          </section>
          {clock.length > 0 && (
            <section className="panel"><h2>Cuánto pesa el reloj</h2><p className="muted">Jugadas con error según el tiempo que te quedaba</p>
              <Bars unit="%" rows={clock.map((p) => ({ label: p.key, value: p.rate, note: `${p.errors} errores en ${p.moves} jugadas` }))} />
            </section>
          )}
        </div>
      )}

      {openings.length > 0 && (
        <section className="panel openings"><h2>Tus aperturas</h2>
          <p className="legend"><i className="win" /> Ganadas <i className="draw" /> Tablas <i className="loss" /> Perdidas</p>
          <table><thead><tr><th scope="col">Apertura</th><th scope="col">Partidas</th><th scope="col">Resultados</th><th scope="col">Puntos</th></tr></thead>
            <tbody>{openings.map((o) => (
              <tr key={o.name}><th scope="row">{o.name}</th><td>{o.games}</td>
                <td><span className="wdl" role="img" aria-label={`${o.win} ganadas, ${o.draw} tablas, ${o.loss} perdidas`} title={`${o.win} ganadas, ${o.draw} tablas, ${o.loss} perdidas`}>
                  {(['win', 'draw', 'loss'] as const).map((k) => o[k] > 0 && <i key={k} className={k} style={{ flexGrow: o[k] }}>{o[k]}</i>)}</span></td>
                <td>{o.score.toFixed(0)}%</td></tr>
            ))}</tbody></table>
        </section>
      )}
    </>
  )
}
