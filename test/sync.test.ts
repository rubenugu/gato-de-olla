import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Analysis, Exercise, Game } from '../src/lib/types'

/** Imita la tabla gato_items, con la misma regla del disparador: una versión vieja no pisa una nueva. */
const server = new Map<string, Record<string, unknown>>()
let tick = 0
const reply = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status })
vi.stubGlobal('fetch', async (address: string, init: RequestInit = {}) => {
  const url = new URL(address)
  if (url.pathname.startsWith('/auth')) return reply({ access_token: 'a', refresh_token: 'r', expires_in: 3600 })
  if (init.method === 'POST') {
    for (const row of JSON.parse(init.body as string)) {
      const old = server.get(row.id)
      if (!old || row.updated_at >= (old.updated_at as string)) server.set(row.id, { ...row, server_ts: String(++tick).padStart(8, '0') })
    }
    return reply(null, 201)
  }
  const cursor = url.searchParams.get('server_ts')!.slice(3)
  const since = cursor.startsWith('1970') ? '' : cursor
  const rows = [...server.values()].filter((r) => (r.server_ts as string) > since).sort((a, b) => (a.server_ts as string).localeCompare(b.server_ts as string))
  return reply(rows.slice(0, Number(url.searchParams.get('limit'))))
})

/** Cada aparato es una copia nueva de los módulos con su propia base. */
async function device() {
  const { IDBFactory } = await import('fake-indexeddb')
  const factory = new IDBFactory()
  vi.resetModules()
  vi.stubGlobal('indexedDB', factory)
  const db = await import('../src/lib/db')
  const cloud = await import('../src/lib/cloud')
  await db.loadAll()
  return { ...db, ...cloud, enter: () => cloud.login('https://prueba.supabase.co', 'k', 'yo@ejemplo.com', 'x') }
}
const game = (id: string, source: Game['source'] = 'chesscom') => ({ id, source, endTime: 1 }) as Game
const analysis = (gameId: string) => ({ gameId, evals: [], moves: [] }) as unknown as Analysis
const exercise = (id: string, box: number) => ({ id, gameId: 'g1', box }) as Exercise

beforeEach(() => server.clear())

it('lleva el avance de un aparato al otro sin perder granos', async () => {
  const pc = await device()
  await pc.save('games', [game('g1'), game('g2'), game('p1', 'pgn')])
  await pc.save('analyses', [analysis('g1')])
  await pc.save('exercises', [exercise('g1#3', 1)])
  await pc.save('days', [{ id: '2026-12-24|pc', day: '2026-12-24', beans: 30 }])
  await pc.saveSettings({ ...pc.DEFAULT_SETTINGS, dailyGoal: 100, engine: 'full' }, ['dailyGoal'])
  await pc.enter()
  await pc.syncCloud()

  const cel = await device()
  await cel.save('days', [{ id: '2026-12-24|cel', day: '2026-12-24', beans: 12 }])
  await cel.enter()
  await cel.syncCloud()
  const s = await cel.loadAll()
  // g2 no está analizada: cada aparato la baja de chess.com.
  expect(s.games.map((g) => g.id).sort()).toEqual(['g1', 'p1'])
  expect([s.analyses.length, s.exercises[0].box]).toEqual([1, 1])
  expect(cel.progressOf(s.days)).toEqual({ beans: 42, byDay: { '2026-12-24': 42 } })
  // El motor se elige en cada aparato.
  expect([s.settings.dailyGoal, s.settings.engine]).toEqual([100, 'lite'])
  expect((await cel.pendingRows(10)).pending).toHaveLength(0)
})

it('gana el cambio más reciente aunque llegue antes', async () => {
  const pc = await device()
  await pc.enter()
  const now = vi.spyOn(Date, 'now')
  now.mockReturnValue(2_000_000_000_000)
  await pc.save('exercises', [exercise('x', 1)])
  const cel = await device()
  await cel.enter()
  now.mockReturnValue(2_000_000_100_000)
  await cel.save('exercises', [exercise('x', 4)])
  now.mockRestore()
  await cel.syncCloud()
  await pc.syncCloud()
  await pc.syncCloud()
  expect((await pc.loadAll()).exercises[0].box).toBe(4)
  expect((server.get('exercises:x')!.data as Exercise).box).toBe(4)
})

it('borrar en un aparato borra en el otro', async () => {
  const pc = await device()
  await pc.save('games', [game('g1')])
  await pc.save('analyses', [analysis('g1')])
  await pc.enter()
  await pc.syncCloud()
  const cel = await device()
  await cel.enter()
  await cel.syncCloud()
  expect((await cel.loadAll()).analyses).toHaveLength(1)
  await new Promise((r) => setTimeout(r, 3))
  await pc.clearGames()
  await pc.syncCloud()
  await cel.syncCloud()
  const s = await cel.loadAll()
  expect([s.games.length, s.analyses.length]).toEqual([0, 0])
})

it('no manda la contraseña a otra dirección', async () => {
  const { projectUrl } = await device()
  expect(projectUrl(' https://abc.supabase.co/rest/v1/ ')).toBe('https://abc.supabase.co')
  expect(() => projectUrl('https://abc.supabase.co.malo.com')).toThrow()
  expect(() => projectUrl('http://abc.supabase.co')).toThrow()
})
