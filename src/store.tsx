import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { analyzeGame, exercisesFrom } from './lib/analysis'
import { fetchArchives, fetchMonth, isClosedMonth } from './lib/chesscom'
import { clearGames, loadAll, putMany, putMeta, type Snapshot } from './lib/db'
import { engines } from './lib/engine'
import { play } from './lib/sound'
import { addBeans } from './lib/srs'
import type { Analysis, EngineKind, Exercise, Game, Progress, Settings } from './lib/types'

export interface Job { gameId: string; index: number; total: number; done: number; positions: number }
type Sync = { status: 'idle' | 'loading' | 'error'; message?: string; olderLeft?: boolean }

interface Store {
  games: Game[]
  analyses: Map<string, Analysis>
  exercises: Exercise[]
  settings: Settings
  progress: Progress
  sync: Sync
  job: Job | null
  jobError: string | null
  engineLoad: { kind: EngineKind; fraction: number } | null
  syncGames: (older?: boolean) => Promise<void>
  addGames: (games: Game[]) => Promise<void>
  analyze: (ids: string[]) => Promise<void>
  cancelJob: () => void
  saveExercise: (e: Exercise) => void
  updateSettings: (patch: Partial<Settings>) => void
  changeUser: (username: string) => Promise<void>
  earn: (beans: number) => void
  restore: (s: Snapshot) => Promise<void>
  wipe: () => Promise<void>
}

const Ctx = createContext<Store | null>(null)
export const useStore = () => useContext(Ctx)!

const newest = (games: Iterable<Game>) => [...games].sort((a, b) => b.endTime - a.endTime)
const MONTHS_PER_SYNC = 3

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Snapshot | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    loadAll().then(setData, () => setFailed(true))
  }, [])
  if (failed) {
    return <p className="boot">El navegador no permite guardar datos aquí. Abre la app fuera del modo privado.</p>
  }
  return data ? <Loaded initial={data}>{children}</Loaded> : null
}

function Loaded({ initial, children }: { initial: Snapshot; children: ReactNode }) {
  const [games, setGames] = useState(() => newest(initial.games))
  const [analyses, setAnalyses] = useState(() => new Map(initial.analyses.map((a) => [a.gameId, a])))
  const [exercises, setExercises] = useState(initial.exercises)
  const [settings, setSettings] = useState(initial.settings)
  const [progress, setProgress] = useState(initial.progress)
  const [sync, setSync] = useState<Sync>({ status: 'idle' })
  const [job, setJob] = useState<Job | null>(null)
  const [jobError, setJobError] = useState<string | null>(null)
  const [engineLoad, setEngineLoad] = useState<Store['engineLoad']>(null)
  const months = useRef(new Set(initial.months))
  const syncing = useRef(false)
  const syncRef = useRef<() => Promise<void>>(async () => {})
  const abort = useRef<AbortController | null>(null)
  // Los procesos largos leen siempre el estado más reciente.
  const latest = useRef({ games, analyses, exercises, settings, progress })
  latest.current = { games, analyses, exercises, settings, progress }

  useEffect(() => {
    engines.onProgress = (kind, fraction) => setEngineLoad(fraction >= 1 ? null : { kind, fraction })
  }, [])

  const addGames = useCallback(async (list: Game[]) => {
    await putMany('games', list)
    setGames((prev) => newest(new Map([...prev, ...list].map((g) => [g.id, g])).values()))
  }, [])

  const syncGames = useCallback(async (older = false) => {
    if (syncing.current) return
    syncing.current = true
    setSync((s) => ({ ...s, status: 'loading', message: 'Buscando tus partidas' }))
    const { username } = latest.current.settings
    const key = (url: string) => url.toLowerCase()
    try {
      const archives = await fetchArchives(username)
      const targets = older
        ? archives.filter((u) => !months.current.has(key(u))).slice(0, MONTHS_PER_SYNC)
        : archives.slice(0, MONTHS_PER_SYNC).filter((u) => !isClosedMonth(u) || !months.current.has(key(u)))
      // En serie: chess.com rechaza las consultas en paralelo.
      for (const [i, url] of targets.entries()) {
        setSync((s) => ({ ...s, status: 'loading', message: `Trayendo mes ${i + 1} de ${targets.length}` }))
        const list = await fetchMonth(url, username)
        if (latest.current.settings.username !== username) return
        await addGames(list)
        if (isClosedMonth(url)) months.current.add(key(url))
      }
      await putMeta('months', [...months.current])
      const olderLeft = archives.some((u) => isClosedMonth(u) && !months.current.has(key(u)))
      setSync({ status: 'idle', olderLeft })
    } catch (e) {
      setSync((s) => ({ ...s, status: 'error', message: (e as Error).message }))
    } finally {
      syncing.current = false
      // Si cambió el usuario a media descarga, empieza de nuevo con el actual.
      if (latest.current.settings.username !== username) void syncRef.current()
    }
  }, [addGames])
  syncRef.current = syncGames

  const earn = useCallback((beans: number) => {
    const next = addBeans(latest.current.progress, beans)
    latest.current.progress = next
    setProgress(next)
    void putMeta('progress', next)
  }, [])

  const cancelJob = useCallback(() => abort.current?.abort(), [])

  const analyze = useCallback(async (ids: string[]) => {
    if (abort.current) return
    const controller = new AbortController()
    abort.current = controller
    setJobError(null)
    try {
      for (const [index, id] of ids.entries()) {
        const { settings: s, games: all } = latest.current
        const game = all.find((g) => g.id === id)
        if (!game) continue
        setJob({ gameId: id, index, total: ids.length, done: 0, positions: 0 })
        const pool = await engines.getPool(s.engine)
        controller.signal.throwIfAborted()
        let analysis: Analysis
        try {
          analysis = await analyzeGame(game, pool, s.depth, s.engine, controller.signal, (done, positions) =>
            setJob({ gameId: id, index, total: ids.length, done, positions }))
        } catch (e) {
          // Una partida que no se pudo leer no debe detener a las demás.
          if ((e as Error).name === 'AbortError' || pool.some((p) => p.dead)) throw e
          setJobError(`No se pudo analizar la partida contra ${game.userColor === 'w' ? game.black.name : game.white.name}: ${(e as Error).message}`)
          continue
        }
        const firstTime = !latest.current.analyses.has(id)
        await putMany('analyses', [analysis])
        setAnalyses((prev) => new Map(prev).set(id, analysis))

        const before = new Map(latest.current.exercises.map((x) => [x.id, x]))
        const made = exercisesFrom(game, analysis).map((x) => {
          const old = before.get(x.id)
          return old ? { ...x, box: old.box, due: old.due, attempts: old.attempts, correct: old.correct } : x
        })
        await putMany('exercises', made)
        setExercises((prev) => [...new Map([...prev, ...made].map((x) => [x.id, x])).values()])
        if (firstTime) earn(15)
      }
      if (latest.current.settings.sound) play('listo')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setJobError((e as Error).message)
    } finally {
      abort.current = null
      setJob(null)
      setEngineLoad(null)
    }
  }, [earn])

  const saveExercise = useCallback((e: Exercise) => {
    setExercises((prev) => prev.map((x) => (x.id === e.id ? e : x)))
    void putMany('exercises', [e])
  }, [])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    const next = { ...latest.current.settings, ...patch }
    latest.current.settings = next
    setSettings(next)
    void putMeta('settings', next)
  }, [])

  const wipe = useCallback(async () => {
    cancelJob()
    await clearGames()
    months.current.clear()
    setGames([])
    setAnalyses(new Map())
    setExercises([])
    setSync({ status: 'idle' })
  }, [cancelJob])

  const changeUser = useCallback(async (username: string) => {
    // Primero el nombre: así una descarga en curso del usuario anterior se descarta.
    updateSettings({ username })
    await wipe()
    await syncGames()
  }, [wipe, updateSettings, syncGames])

  const restore = useCallback(async (s: Snapshot) => {
    await wipe()
    await Promise.all([
      putMany('games', s.games), putMany('analyses', s.analyses), putMany('exercises', s.exercises),
      putMeta('progress', s.progress), putMeta('months', s.months),
    ])
    months.current = new Set(s.months)
    setGames(newest(s.games))
    setAnalyses(new Map(s.analyses.map((a) => [a.gameId, a])))
    setExercises(s.exercises)
    setProgress(s.progress)
    updateSettings(s.settings)
  }, [wipe, updateSettings])

  useEffect(() => {
    void syncGames()
  }, [syncGames])

  const value = useMemo<Store>(() => ({
    games, analyses, exercises, settings, progress, sync, job, jobError, engineLoad, syncGames, addGames, analyze,
    cancelJob, saveExercise, updateSettings, changeUser, earn, restore, wipe,
  }), [games, analyses, exercises, settings, progress, sync, job, jobError, engineLoad, syncGames, addGames, analyze,
    cancelJob, saveExercise, updateSettings, changeUser, earn, restore, wipe])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
