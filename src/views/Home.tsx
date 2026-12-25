import { Hero } from '../components/Cat'
import { Bean, Icon } from '../components/Icon'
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
      tone: 'oro', done: !!reviewed, enabled: !!last, onClick: openLast,
      title: reviewed ? 'Última partida revisada' : 'Revisa tu última partida',
      note: last ? `${OUTCOME[last.outcome]} contra ${rivalOf(last).name}, ${shortDate(last.endTime)}` : 'Primero hay que traer tus partidas',
    },
    {
      tone: 'barro', done: exercises.length > 0 && due === 0, enabled: due > 0, onClick: () => go('ejercicios'),
      title: 'Practica tus errores',
      note: due ? `${due} ${due === 1 ? 'posición lista' : 'posiciones listas'}` : exercises.length ? 'Estás al día' : 'Aparecen al analizar partidas',
    },
    {
      tone: 'verde', done: false, enabled: true, onClick: () => go('jugar'),
      title: 'Juega contra Canela', note: `Nivel ${settings.playElo}${settings.adaptive ? ', se ajusta a ti' : ''}`,
    },
  ]

  return (
    <>
      {sync.status === 'loading' && <p className="notice" role="status">{sync.message}</p>}
      {sync.status === 'error' && (
        <p className="notice bad" role="alert">{sync.message} <button className="link" onClick={() => syncGames()}>Reintentar</button></p>
      )}

      <Hero mood={share === 0 ? 'dormido' : 'contento'} rise={0.4 + share * 0.6} tone="noche" party>
        <h1>{share === 0 ? 'Canela sigue dormida' : share < 1 ? 'Canela ya se está asomando' : 'Canela está bien despierta'}</h1>
        <div className="goal-beans" role="img" aria-label={`Meta diaria: ${today} de ${settings.dailyGoal} granos`}>
          <span>{Array.from({ length: 10 }, (_, i) => <Bean key={i} size={24} off={i >= Math.floor(share * 10)} />)}</span>
          <b>{today} de {settings.dailyGoal}</b>
        </div>
        <p className="streak"><Icon name="llama" size={20} /> {days ? `${days} ${days === 1 ? 'día' : 'días'} de racha` : 'Hoy puede empezar tu racha'}</p>
        <div className="tiles">
          {steps.map((s) => (
            <button key={s.title} className={`tile ${s.tone}`} onClick={s.onClick} disabled={!s.enabled}>
              <span><b>{s.title}</b><small>{s.note}</small></span><Icon name={s.done ? 'palo' : 'sig'} />
            </button>
          ))}
        </div>
      </Hero>
    </>
  )
}
