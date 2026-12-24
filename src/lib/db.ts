import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Analysis, Exercise, Game, Progress, Settings } from './types'

interface Schema extends DBSchema {
  games: { key: string; value: Game }
  analyses: { key: string; value: Analysis }
  exercises: { key: string; value: Exercise }
  meta: { key: string; value: unknown }
}

let db: Promise<IDBPDatabase<Schema>> | null = null
const open = () =>
  (db ??= openDB<Schema>('gato-de-olla', 1, {
    upgrade(d) {
      d.createObjectStore('games', { keyPath: 'id' })
      d.createObjectStore('analyses', { keyPath: 'gameId' })
      d.createObjectStore('exercises', { keyPath: 'id' })
      d.createObjectStore('meta')
    },
  }))

export const DEFAULT_SETTINGS: Settings = {
  username: 'rubenugu', engine: 'lite', depth: 'normal', notation: 'es', sound: true,
  dailyGoal: 50, playElo: 800, adaptive: true,
}

export interface Snapshot {
  games: Game[]
  analyses: Analysis[]
  exercises: Exercise[]
  settings: Settings
  progress: Progress
  months: string[]
}

export async function loadAll(): Promise<Snapshot> {
  const d = await open()
  const [games, analyses, exercises, settings, progress, months] = await Promise.all([
    d.getAll('games'), d.getAll('analyses'), d.getAll('exercises'),
    d.get('meta', 'settings'), d.get('meta', 'progress'), d.get('meta', 'months'),
  ])
  return {
    games, analyses, exercises,
    settings: { ...DEFAULT_SETTINGS, ...(settings as Partial<Settings> | undefined) },
    progress: (progress as Progress | undefined) ?? { beans: 0, byDay: {} },
    months: (months as string[] | undefined) ?? [],
  }
}

export async function putMany<S extends 'games' | 'analyses' | 'exercises'>(store: S, items: Schema[S]['value'][]) {
  const tx = (await open()).transaction(store, 'readwrite')
  await Promise.all([...items.map((i) => tx.objectStore(store).put(i as never)), tx.done])
}

export async function putMeta(key: 'settings' | 'progress' | 'months', value: unknown) {
  await (await open()).put('meta', value, key)
}

export async function clearGames() {
  const tx = (await open()).transaction(['games', 'analyses', 'exercises', 'meta'], 'readwrite')
  await Promise.all([
    tx.objectStore('games').clear(), tx.objectStore('analyses').clear(),
    tx.objectStore('exercises').clear(), tx.objectStore('meta').delete('months'), tx.done,
  ])
}
