import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { analyzeGame, exercisesFrom } from './lib/analysis'
import { fetchArchives, fetchMonth, isClosedMonth } from './lib/chesscom'
import { login, logout, getCloud, SessionError, syncCloud } from './lib/cloud'
import { clearGames, deviceId, loadAll, progressOf, putMeta, save, saveSettings, type Snapshot } from './lib/db'
import { engines } from './lib/engine'
import { play } from './lib/sound'
import { dayKey } from './lib/srs'
import type { Analysis, Day, EngineKind, Exercise, Game, Progress, Settings, Solved } from './lib/types'

export interface Job { gameId: string; index: number; total: number; done: number; positions: number; auto: boolean }
type Sync = { status: 'idle' | 'loading' | 'error'; message?: string; olderLeft?: boolean }

export interface CloudState { email: string | null; status: 'idle' | 'loading' | 'error'; message?: string; at?: number }

interface Store {
  games: Game[]
  analyses: Map<string, Analysis>
  exercises: Exercise[]
  settings: Settings
  progress: Progress
  sync: Sync
  cloud: CloudState
  puzzles: Map<string, Solved>
  job: Job | null
  jobError: string | null
  engineLoad: { kind: EngineKind; fraction: number } | null
  syncGames: (older?: boolean) => Promise<void>
  addGames: (games: Game[]) => Promise<void>
  analyze: (ids: string[]) => Promise<void>
  cancelJob: () => void
  saveExercise: (e: Exercise) => void
  savePuzzle: (p: Solved) => void
  markSeen: (gameId: string) => void
  connect: (url: string, key: string, email: string, password: string) => Promise<void>
  disconnect: () => Promise<void>
  syncNow: () => Promise<void>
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
/** Al abrir solo se analizan solas las más recientes, para no gastar batería. */
const AUTO_GAMES = 3

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<{ snapshot: Snapshot; device: string; email: string | null } | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    Promise.all([loadAll(), deviceId(), getCloud()])
      .then(([snapshot, device, cloud]) => setData({ snapshot, device, email: cloud?.email ?? null }), () => setFailed(true))
    // Pide que el navegador no borre los datos cuando falte espacio.
    void navigator.storage?.persist?.().catch(() => {})
  }, [])
  if (failed) {
    return <p className="boot">El navegador no permite guardar datos aquí. Abre la app fuera del modo privado.</p>
  }
  return data ? <Loaded initial={data.snapshot} device={data.device} email={data.email}>{children}</Loaded> : null
}

function Loaded({ initial, device, email, children }: { initial: Snapshot; device: string; email: string | null; children: ReactNode }) {
  const [games, setGames] = useState(() => newest(initial.games))
  const [analyses, setAnalyses] = useState(() => new Map(initial.analyses.map((a) => [a.gameId, a])))
  const [exercises, setExercises] = useState(initial.exercises)
  const [settings, setSettings] = useState(initial.settings)
  const [days, setDays] = useState(initial.days)
  const [puzzles, setPuzzles] = useState(() => new Map(initial.puzzles.map((p) => [p.id, p])))
  const [cloud, setCloud] = useState<CloudState>({ email, status: 'idle' })
  const progress = useMemo(() => progressOf(days), [days])
  const [sync, setSync] = useState<Sync>({ status: 'idle' })
  const [job, setJob] = useState<Job | null>(null)
  const [jobError, setJobError] = useState<string | null>(null)
  const [engineLoad, setEngineLoad] = useState<Store['engineLoad']>(null)
  const months = useRef(new Set(initial.months))
  const syncing = useRef(false)
  const syncRef = useRef<() => Promise<void>>(async () => {})
  const abort = useRef<AbortController | null>(null)
  const running = useRef<{ auto: boolean; end: Promise<void> } | null>(null)
  // Los procesos largos leen siempre el estado más reciente.
  const latest = useRef({ games, analyses, exercises, settings, days, cloud })
  latest.current = { games, analyses, exercises, settings, days, cloud }

  useEffect(() => {
    engines.onProgress = (kind, fraction) => setEngineLoad(fraction >= 1 ? null : { kind, fraction })
  }, [])

  const addGames = useCallback(async (list: Game[]) => {
    await save('games', list)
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
    const day = dayKey()
    const id = `${day}|${device}`
    const old = latest.current.days.find((d) => d.id === id)
    const row: Day = { id, day, beans: (old?.beans ?? 0) + beans }
    const next = [...latest.current.days.filter((d) => d.id !== id), row]
    latest.current.days = next
    setDays(next)
    void save('days', [row])
  }, [device])

  const cancelJob = useCallback(() => abort.current?.abort(), [])

  const analyze = useCallback(async (ids: string[], auto = false) => {
    if (running.current) {
      if (auto || !running.current.auto) return
      // Lo que pides tú va antes que el análisis automático.
      abort.current?.abort()
      await running.current.end
      if (running.current) return
    }
    const controller = new AbortController()
    abort.current = controller
    let finish = () => {}
    running.current = { auto, end: new Promise((resolve) => { finish = resolve }) }
    setJobError(null)
    try {
      for (const [index, id] of ids.entries()) {
        const { settings: s, games: all } = latest.current
        const game = all.find((g) => g.id === id)
        if (!game) continue
        setJob({ gameId: id, index, total: ids.length, done: 0, positions: 0, auto })
        const pool = await engines.getPool(s.engine)
        controller.signal.throwIfAborted()
        let analysis: Analysis
        try {
          analysis = await analyzeGame(game, pool, s.depth, s.engine, controller.signal, (done, positions) =>
            setJob({ gameId: id, index, total: ids.length, done, positions, auto }))
        } catch (e) {
          // Una partida que no se pudo leer no debe detener a las demás.
          if ((e as Error).name === 'AbortError' || pool.some((p) => p.dead)) throw e
          setJobError(`No se pudo analizar la partida contra ${game.userColor === 'w' ? game.black.name : game.white.name}: ${(e as Error).message}`)
          continue
        }
        analysis.seen = latest.current.analyses.get(id)?.seen
        await save('analyses', [analysis])
        setAnalyses((prev) => new Map(prev).set(id, analysis))

        const before = new Map(latest.current.exercises.map((x) => [x.id, x]))
        const made = exercisesFrom(game, analysis).map((x) => {
          const old = before.get(x.id)
          return old ? { ...x, box: old.box, due: old.due, attempts: old.attempts, correct: old.correct } : x
        })
        await save('exercises', made)
        setExercises((prev) => [...new Map([...prev, ...made].map((x) => [x.id, x])).values()])
      }
      if (!auto && latest.current.settings.sound) play('listo')
    } catch (e) {
      if ((e as Error).name !== 'AbortError' && !auto) setJobError((e as Error).message)
    } finally {
      abort.current = null
      running.current = null
      setJob(null)
      setEngineLoad(null)
      finish()
    }
  }, [])

  const saveExercise = useCallback((e: Exercise) => {
    setExercises((prev) => prev.map((x) => (x.id === e.id ? e : x)))
    void save('exercises', [e])
  }, [])

  const savePuzzle = useCallback((p: Solved) => {
    setPuzzles((prev) => new Map(prev).set(p.id, p))
    void save('puzzles', [p])
  }, [])

  /** Los granos de una revisión se ganan al abrirla, no porque el motor la haya analizado solo. */
  const markSeen = useCallback((id: string) => {
    const old = latest.current.analyses.get(id)
    if (!old || old.seen) return
    const next = { ...old, seen: true }
    const all = new Map(latest.current.analyses).set(id, next)
    latest.current.analyses = all
    setAnalyses(all)
    void save('analyses', [next])
    earn(15)
  }, [earn])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    const next = { ...latest.current.settings, ...patch }
    latest.current.settings = next
    setSettings(next)
    void saveSettings(next, Object.keys(patch) as (keyof Settings)[])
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

  const show = useCallback((s: Snapshot) => {
    // Los granos de cada fila solo suben: el mayor conserva los que se ganaron mientras se leía la base.
    const mine = new Map(latest.current.days.map((d) => [d.id, d]))
    const mergedDays = s.days.map((d) => ((mine.get(d.id)?.beans ?? 0) > d.beans ? mine.get(d.id)! : d))
    months.current = new Set(s.months)
    setGames(newest(s.games))
    setAnalyses(new Map(s.analyses.map((a) => [a.gameId, a])))
    setExercises(s.exercises)
    setDays(mergedDays)
    setPuzzles(new Map(s.puzzles.map((p) => [p.id, p])))
    setSettings(s.settings)
    latest.current.settings = s.settings
    latest.current.days = mergedDays
  }, [])

  const restore = useCallback(async (s: Snapshot) => {
    await wipe()
    await save('games', s.games)
    await Promise.all([
      save('analyses', s.analyses), save('exercises', s.exercises), save('days', s.days), save('puzzles', s.puzzles),
      putMeta('months', s.months), saveSettings(s.settings, ['username']),
    ])
    show(await loadAll())
  }, [wipe, show])

  // ==================== Nube ====================

  const clouding = useRef<Promise<void> | null>(null)
  const syncNow = useCallback(() => {
    clouding.current ??= (async () => {
      if (!latest.current.cloud.email) return
      setCloud((c) => ({ ...c, status: 'loading', message: undefined }))
      try {
        const before = latest.current.settings.username
        if (await syncCloud()) {
          const s = await loadAll()
          show(s)
          if (s.settings.username !== before || !s.months.length) void syncRef.current()
        }
        setCloud((c) => ({ ...c, status: 'idle', at: Date.now() }))
      } catch (e) {
        const known = e instanceof SessionError || (e as Error).message.includes('Supabase')
        setCloud((c) => ({ ...c, status: 'error', message: known ? (e as Error).message : 'Sin conexión. Tus cambios se subirán después.' }))
      }
    })().finally(() => { clouding.current = null })
    return clouding.current
  }, [show])

  const connect = useCallback(async (url: string, key: string, mail: string, password: string) => {
    const c = await login(url, key, mail, password)
    const next: CloudState = { email: c.email, status: 'idle' }
    latest.current.cloud = next
    setCloud(next)
    await syncNow()
  }, [syncNow])

  const disconnect = useCallback(async () => {
    await clouding.current
    await logout()
    setCloud({ email: null, status: 'idle' })
  }, [])

  // Al abrir: primero la nube, para no repetir el análisis que ya hizo otro aparato.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      await syncNow()
      await syncGames()
      const { games: all, analyses: done, settings: s } = latest.current
      if (!s.autoAnalyze) return
      const fresh = all.filter((g) => g.source === 'chesscom').slice(0, AUTO_GAMES).filter((g) => !done.has(g.id))
      if (fresh.length) void analyze(fresh.map((g) => g.id), true)
    })()
  }, [syncNow, syncGames, analyze])

  // Sube poco después de cada cambio, y revisa la nube al volver a la app.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const timer = setTimeout(() => void syncNow(), 4000)
    return () => clearTimeout(timer)
  }, [analyses, exercises, days, puzzles, settings, syncNow])
  useEffect(() => {
    const wake = () => document.visibilityState === 'visible' && void syncNow()
    addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [syncNow])

  const value = useMemo<Store>(() => ({
    games, analyses, exercises, settings, progress, sync, cloud, puzzles, job, jobError, engineLoad, syncGames, addGames, analyze,
    cancelJob, saveExercise, savePuzzle, markSeen, connect, disconnect, syncNow, updateSettings, changeUser, earn, restore, wipe,
  }), [games, analyses, exercises, settings, progress, sync, cloud, puzzles, job, jobError, engineLoad, syncGames, addGames, analyze,
    cancelJob, saveExercise, savePuzzle, markSeen, connect, disconnect, syncNow, updateSettings, changeUser, earn, restore, wipe])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
