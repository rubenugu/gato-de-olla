import { Check, Flame, Puzzle, Search, Swords } from 'lucide-react'
import { Cat } from '../components/Cat'
import { dayKey, isDue, streak } from '../lib/srs'
import { rivalOf, shortDate, OUTCOME } from '../lib/words'
import { go } from '../router'
import { useStore } from '../store'

export function Home() {
  const { games, analyses, exercises, settings, progress, sync, syncGames, analyze, job } = useStore()
  const today = progress.byDay[dayKey()] ?? 0
  const share = Math.min(1, today / settings.dailyGoal)
  const days = streak(progress)
  const last = games.find((g) => g.source !== 'local') ?? games[0]
  const reviewed = last && analyses.get(last.id)?.seen
  const due = exercises.filter((e) => isDue(e)).length

  const openLast = () => {
    go('revision', last.id)
    if (!analyses.has(last.id) && (!job || job.auto)) void analyze([last.id])
  }
  const steps = [
    {
      icon: Search, done: !!reviewed, enabled: !!last, onClick: openLast,
      title: reviewed ? 'Última partida revisada' : 'Revisa tu última partida',
      note: last ? `${OUTCOME[last.outcome]} contra ${rivalOf(last).name}, ${shortDate(last.endTime)}` : 'Primero hay que traer tus partidas',
    },
    {
      icon: Puzzle, done: exercises.length > 0 && due === 0, enabled: due > 0, onClick: () => go('ejercicios'),
      title: 'Practica tus errores',
      note: due ? `${due} ${due === 1 ? 'posición lista' : 'posiciones listas'}` : exercises.length ? 'Estás al día' : 'Aparecen al analizar partidas',
    },
    {
      icon: Swords, done: false, enabled: true, onClick: () => go('jugar'),
      title: 'Juega contra Canela', note: `Nivel ${settings.playElo}${settings.adaptive ? ', se ajusta a ti' : ''}`,
    },
  ]
  const next = steps.findIndex((s) => s.enabled && !s.done)

  return (
    <>
      <section className="hero">
        <Cat mood={share === 0 ? 'dormido' : 'contento'} rise={0.4 + share * 0.6} size={300} />
        <div>
          <h1>{share === 0 ? 'Canela sigue dormida' : share < 1 ? 'Canela ya se está asomando' : 'Canela está bien despierta'}</h1>
          <p>{share < 1 ? `Junta ${settings.dailyGoal - today} granos más para despertarla del todo hoy.` : `Llegaste a tu meta con ${today} granos hoy.`}</p>
          <progress className="goal" value={share} max={1} aria-label="Meta diaria" />
          <p className="streak"><Flame size={20} aria-hidden="true" /> {days ? `${days} ${days === 1 ? 'día' : 'días'} de racha` : 'Hoy puede empezar tu racha'}</p>
        </div>
      </section>

      {sync.status === 'loading' && <p className="notice" role="status">{sync.message}</p>}
      {sync.status === 'error' && (
        <p className="notice bad" role="alert">{sync.message} <button className="link" onClick={() => syncGames()}>Reintentar</button></p>
      )}

      <ol className="path">
        {steps.map((s, i) => (
          <li key={s.title} className={i === next ? 'next' : s.done ? 'done' : ''}>
            <button className="cup" onClick={s.onClick} disabled={!s.enabled && !s.done} aria-label={s.title}>
              <img src="./canela/jarrito.webp" alt="" width={112} height={112} />
              <span>{s.done ? <Check size={22} /> : <s.icon size={22} />}</span>
            </button>
            <div><h2>{s.title}</h2><p>{s.note}</p></div>
          </li>
        ))}
      </ol>
    </>
  )
}
