import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb'
import type { Analysis, Day, Exercise, Game, Progress, Settings, Solved } from './types'

interface Stores {
  games: Game
  analyses: Analysis
  exercises: Exercise
  days: Day
  puzzles: Solved
}
export type StoreName = keyof Stores
const STORES: StoreName[] = ['games', 'analyses', 'exercises', 'days', 'puzzles']
const keyOf = (item: Stores[StoreName]) => ('gameId' in item && !('id' in item) ? item.gameId : (item as { id: string }).id)

/** Cambio local que falta subir. `mod` es la hora del cambio y decide qué versión gana. */
export interface Pending { id: string; mod: number; deleted?: boolean }

interface Schema extends DBSchema {
  games: { key: string; value: Game }
  analyses: { key: string; value: Analysis }
  exercises: { key: string; value: Exercise }
  days: { key: string; value: Day }
  puzzles: { key: string; value: Solved }
  meta: { key: string; value: unknown }
  outbox: { key: string; value: Pending }
}
type Tx = IDBPTransaction<Schema, (StoreName | 'meta' | 'outbox')[], 'readwrite'>

let db: Promise<IDBPDatabase<Schema>> | null = null
const connect = () =>
  (db ??= openDB<Schema>('gato-de-olla', 2, {
    upgrade(d, from) {
      if (from < 1) {
        d.createObjectStore('games', { keyPath: 'id' })
        d.createObjectStore('analyses', { keyPath: 'gameId' })
        d.createObjectStore('exercises', { keyPath: 'id' })
        d.createObjectStore('meta')
      }
      d.createObjectStore('days', { keyPath: 'id' })
      d.createObjectStore('puzzles', { keyPath: 'id' })
      d.createObjectStore('outbox', { keyPath: 'id' })
    },
  }))
/** El navegador puede cerrar la conexión por su cuenta (app en segundo plano, poco espacio): si ya no sirve, se abre otra. */
async function open() {
  const current = connect()
  try {
    const d = await current
    d.transaction('meta')
    return d
  } catch {
    if (db === current) db = null
    return connect()
  }
}
const write = async () => (await open()).transaction([...STORES, 'meta', 'outbox'], 'readwrite') as Tx

export const DEFAULT_SETTINGS: Settings = {
  username: 'rubenugu', engine: 'lite', depth: 'normal', notation: 'es', sound: true,
  dailyGoal: 50, playElo: 800, adaptive: true, autoAnalyze: true, clock: '', puzzleElo: 800,
}
/** Dependen del aparato: el motor completo conviene en la computadora y no en el celular. */
const LOCAL_SETTINGS = ['engine', 'depth', 'sound'] as const

export interface Snapshot {
  games: Game[]
  analyses: Analysis[]
  exercises: Exercise[]
  settings: Settings
  days: Day[]
  puzzles: Solved[]
  months: string[]
}

export function progressOf(days: Day[]): Progress {
  const p: Progress = { beans: 0, byDay: {} }
  for (const d of days) {
    p.beans += d.beans
    p.byDay[d.day] = (p.byDay[d.day] ?? 0) + d.beans
  }
  return p
}
/** Cada aparato suma en su propia fila: así dos aparatos el mismo día no se pisan. */
export const daysOf = (p: Progress, device: string): Day[] =>
  Object.entries(p.byDay).map(([day, beans]) => ({ id: `${day}|${device}`, day, beans }))

export async function deviceId(): Promise<string> {
  const d = await open()
  let id = (await d.get('meta', 'device')) as string | undefined
  if (!id) {
    id = Math.random().toString(36).slice(2, 10)
    await d.put('meta', id, 'device')
  }
  return id
}

export async function loadAll(): Promise<Snapshot> {
  const d = await open()
  // La primera versión guardaba el avance en un solo registro.
  const old = (await d.get('meta', 'progress')) as Progress | undefined
  if (old) {
    await save('days', daysOf(old, await deviceId()))
    await d.delete('meta', 'progress')
  }
  const [games, analyses, exercises, days, puzzles, settings, months] = await Promise.all([
    d.getAll('games'), d.getAll('analyses'), d.getAll('exercises'), d.getAll('days'), d.getAll('puzzles'),
    d.get('meta', 'settings'), d.get('meta', 'months'),
  ])
  return {
    games, analyses, exercises, days, puzzles,
    settings: { ...DEFAULT_SETTINGS, ...(settings as Partial<Settings> | undefined) },
    months: (months as string[] | undefined) ?? [],
  }
}

/** Guarda y deja anotado qué falta subir. Las partidas de chess.com se pueden volver a descargar, así que solo suben si están analizadas. */
export async function save<S extends StoreName>(store: S, items: Stores[S][]) {
  const tx = await write()
  const mod = Date.now()
  for (const item of items) {
    void tx.objectStore(store).put(item as never)
    if (store !== 'games' || (item as Game).source !== 'chesscom') void tx.objectStore('outbox').put({ id: `${store}:${keyOf(item)}`, mod })
    if (store === 'analyses') void tx.objectStore('outbox').put({ id: `games:${keyOf(item)}`, mod })
  }
  await tx.done
}

export async function saveSettings(value: Settings, changed: (keyof Settings)[]) {
  const tx = await write()
  void tx.objectStore('meta').put(value, 'settings')
  if (changed.some((k) => !(LOCAL_SETTINGS as readonly string[]).includes(k))) void tx.objectStore('outbox').put({ id: 'settings:todos', mod: Date.now() })
  await tx.done
}

export async function putMeta(key: string, value: unknown) {
  await (await open()).put('meta', value, key)
}
export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await (await open()).get('meta', key)) as T | undefined
}

/** Borra partidas, análisis y ejercicios. El avance diario y los problemas resueltos se conservan. */
export async function clearGames() {
  const tx = await write()
  const mod = Date.now()
  for (const store of ['games', 'analyses', 'exercises'] as const) {
    for (const key of await tx.objectStore(store).getAllKeys()) {
      const game = store === 'games' ? await tx.objectStore('games').get(key) : undefined
      const synced = store !== 'games' || game!.source !== 'chesscom' || (await tx.objectStore('outbox').get(`games:${key}`)) || (await wasSynced(tx, key))
      if (synced) void tx.objectStore('outbox').put({ id: `${store}:${key}`, mod, deleted: true })
    }
  }
  // Se vacían al final: la comprobación de arriba necesita los análisis.
  for (const store of ['games', 'analyses', 'exercises'] as const) void tx.objectStore(store).clear()
  void tx.objectStore('meta').delete('months')
  await tx.done
}
const wasSynced = async (tx: Tx, gameId: string) => (await tx.objectStore('analyses').getKey(gameId)) !== undefined

// ==================== Sincronización ====================

export interface Row { id: string; kind: string; data: unknown; updated_at: string; deleted: boolean }

/** Al entrar por primera vez todo lo que ya existía cuenta como cambio muy viejo: si la nube tiene algo, gana la nube. */
export async function queueEverything() {
  const tx = await write()
  const outbox = tx.objectStore('outbox')
  const add = async (id: string) => {
    if (!(await outbox.get(id))) void outbox.put({ id, mod: 1 })
  }
  const analysed = new Set(await tx.objectStore('analyses').getAllKeys())
  for (const store of STORES) {
    for (const key of await tx.objectStore(store).getAllKeys()) {
      if (store === 'games' && !analysed.has(key) && (await tx.objectStore('games').get(key))!.source === 'chesscom') continue
      await add(`${store}:${key}`)
    }
  }
  if (await tx.objectStore('meta').get('settings')) await add('settings:todos')
  await tx.done
}

export async function pendingRows(limit: number): Promise<{ pending: Pending[]; rows: Row[] }> {
  const d = await open()
  const pending = await d.getAll('outbox', undefined, limit)
  const rows: Row[] = []
  for (const p of pending) {
    const cut = p.id.indexOf(':')
    const kind = p.id.slice(0, cut)
    const key = p.id.slice(cut + 1)
    let data: unknown = null
    if (!p.deleted) {
      if (kind === 'settings') {
        const s = { ...((await d.get('meta', 'settings')) as Settings) } as Partial<Settings>
        for (const k of LOCAL_SETTINGS) delete s[k]
        data = s
      } else data = await d.get(kind as StoreName, key)
      if (!data) continue
    }
    rows.push({ id: p.id, kind, data: data ?? {}, updated_at: new Date(p.mod).toISOString(), deleted: !!p.deleted })
  }
  return { pending, rows }
}

/** Quita de la lista solo lo que no volvió a cambiar mientras se subía. */
export async function markSent(sent: Pending[]) {
  const tx = await write()
  for (const p of sent) {
    const now = await tx.objectStore('outbox').get(p.id)
    if (now && now.mod === p.mod) void tx.objectStore('outbox').delete(p.id)
  }
  await tx.done
}

/** Aplica lo que llegó de la nube, salvo donde este aparato tenga un cambio más reciente. */
export async function applyRows(rows: Row[]): Promise<number> {
  if (!rows.length) return 0
  const tx = await write()
  let applied = 0
  for (const row of rows) {
    const cut = row.id.indexOf(':')
    const kind = row.id.slice(0, cut)
    const key = row.id.slice(cut + 1)
    const mine = await tx.objectStore('outbox').get(row.id)
    if (mine && mine.mod > Date.parse(row.updated_at)) continue
    if (mine) void tx.objectStore('outbox').delete(row.id)
    if (kind === 'settings') {
      const current = ((await tx.objectStore('meta').get('settings')) as Settings | undefined) ?? DEFAULT_SETTINGS
      const next = { ...current, ...(row.data as Partial<Settings>) }
      for (const k of LOCAL_SETTINGS) (next as Record<string, unknown>)[k] = current[k]
      if (next.username.toLowerCase() !== current.username.toLowerCase()) {
        // Se cambió de usuario en otro aparato: las partidas del anterior ya no van aquí.
        for (const g of await tx.objectStore('games').getAll()) {
          if (g.source === 'chesscom' && !rows.some((r) => r.id === `games:${g.id}` && !r.deleted)) void tx.objectStore('games').delete(g.id)
        }
        void tx.objectStore('meta').delete('months')
      }
      void tx.objectStore('meta').put(next, 'settings')
    } else if ((STORES as string[]).includes(kind)) {
      if (row.deleted) {
        void tx.objectStore(kind as StoreName).delete(key)
        // Permite volver a descargar de chess.com los meses que ya estaban cerrados.
        if (kind === 'games') void tx.objectStore('meta').delete('months')
      } else void tx.objectStore(kind as StoreName).put(row.data as never)
    } else continue
    applied++
  }
  await tx.done
  return applied
}
