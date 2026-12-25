import { AskHost } from './components/Ask'
import { Bean, Icon } from './components/Icon'
import { rivalOf } from './lib/words'
import { useRoute } from './router'
import { useStore } from './store'
import { Games } from './views/Games'
import { Home } from './views/Home'
import { Patterns } from './views/Patterns'
import { Play } from './views/Play'
import { Practice } from './views/Practice'
import { Puzzles } from './views/Puzzles'
import { Review } from './views/Review'
import { SettingsView } from './views/Settings'

const TABS = [
  ['inicio', 'Inicio', 'casa'], ['partidas', 'Partidas', 'lista'], ['ejercicios', 'Ejercicios', 'pieza'],
  ['patrones', 'Patrones', 'barras'], ['jugar', 'Jugar', 'caballo'],
] as const

/** A dónde regresa la flecha cuando el tablero ocupa la pantalla y no hay barra. */
const BACK: Record<string, string> = { revision: 'partidas', tactica: 'ejercicios' }

export function App() {
  const { view, arg } = useRoute()
  const { progress } = useStore()
  const active = view === 'revision' ? 'partidas' : view === 'tactica' ? 'ejercicios' : view
  return (
    <div className={`app v-${view}`}>
      <header className="top">
        <a href={`#/${BACK[view] ?? 'inicio'}`} className="volver" aria-label="Volver"><Icon name="atras" size={26} /></a>
        <a href="#/inicio" className="brand">Gato de Olla</a>
        <span className="beans" title="Granos de café ganados"><Bean /> {progress.beans.toLocaleString('es-MX')}<span className="sr"> granos</span></span>
        <a href="#/ajustes" className="gear" aria-label="Ajustes"><Icon name="engrane" size={24} /></a>
      </header>
      <nav className="tabs" aria-label="Secciones">
        {TABS.map(([id, label, icon]) => (
          <a key={id} href={`#/${id}`} aria-current={active === id ? 'page' : undefined}><Icon name={icon} />{label}</a>
        ))}
      </nav>
      <main>
        <JobBanner />
        {view === 'partidas' ? <Games />
          : view === 'revision' && arg ? <Review key={arg} id={arg} />
          : view === 'ejercicios' ? <Practice key={arg ?? 'todos'} motif={arg} />
          : view === 'tactica' ? <Puzzles />
          : view === 'patrones' ? <Patterns />
          : view === 'jugar' ? <Play key={arg ?? 'nueva'} startFen={arg} />
          : view === 'ajustes' ? <SettingsView />
          : <Home />}
      </main>
      <AskHost />
    </div>
  )
}

function JobBanner() {
  const { job, jobError, engineLoad, games, cancelJob } = useStore()
  if (!job && !engineLoad) return jobError ? <p className="notice bad" role="alert">{jobError}</p> : null
  const game = job && games.find((g) => g.id === job.gameId)
  const fraction = engineLoad ? engineLoad.fraction : job && job.positions ? job.done / job.positions : 0
  const text = engineLoad
    ? `Descargando el motor ${engineLoad.kind === 'full' ? 'completo (95 MB, solo la primera vez)' : 'ligero'}`
    : `${job!.auto ? 'Analizando tus partidas nuevas:' : 'Analizando'} contra ${game ? rivalOf(game).name : ''}${job!.total > 1 ? `, partida ${job!.index + 1} de ${job!.total}` : ''}`
  return (
    <div className="notice job" role="status">
      <span>{text}</span>
      <progress value={fraction} max={1} aria-label={text} />
      {job && <button className="icon" onClick={cancelJob} aria-label="Detener análisis"><Icon name="cerrar" size={18} /></button>}
    </div>
  )
}
