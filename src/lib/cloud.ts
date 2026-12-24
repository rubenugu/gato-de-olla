import { applyRows, getMeta, markSent, pendingRows, putMeta, queueEverything, type Row } from './db'

/** Conexión con Supabase por HTTP directo: son cuatro llamadas y no hace falta su librería. */
export interface Cloud {
  url: string
  key: string
  email: string
  access: string
  refresh: string
  /** Milisegundos desde epoch */
  expires: number
  /** Hora del servidor del último cambio recibido. */
  cursor: string
}

const PAGE = 100
const BATCH = 25
const START = '1970-01-01T00:00:00Z'

export class SessionError extends Error {}
export const getCloud = () => getMeta<Cloud | null>('cloud')

async function call(url: string, key: string, init: RequestInit & { token?: string } = {}): Promise<Response> {
  const { token, ...rest } = init
  return fetch(url, {
    ...rest, signal: AbortSignal.timeout(20_000),
    headers: { apikey: key, Authorization: `Bearer ${token ?? key}`, 'Content-Type': 'application/json', ...rest.headers },
  })
}

interface Session { access_token: string; refresh_token: string; expires_in: number }
const fields = (s: Session) => ({ access: s.access_token, refresh: s.refresh_token, expires: Date.now() + (s.expires_in - 60) * 1000 })

/** Solo acepta la dirección del proyecto, para no mandar la contraseña a otro sitio por un error de captura. */
export function projectUrl(text: string): string {
  const m = text.trim().match(/^https:\/\/[a-z0-9-]+\.supabase\.co(?=\/|$)/i)
  if (!m) throw new Error('La dirección debe verse como https://xxxx.supabase.co')
  return m[0].toLowerCase()
}

export async function login(address: string, key: string, email: string, password: string): Promise<Cloud> {
  const url = projectUrl(address)
  const res = await call(`${url}/auth/v1/token?grant_type=password`, key.trim(), {
    method: 'POST', body: JSON.stringify({ email: email.trim(), password }),
  }).catch(() => { throw new Error('No hubo respuesta de Supabase. Revisa tu conexión y la dirección.') })
  if (res.status === 401) throw new Error('Supabase no reconoció la clave anon. Cópiala de nuevo.')
  if (!res.ok) throw new Error('El correo o la contraseña no coinciden.')
  const cloud: Cloud = { url, key: key.trim(), email: email.trim(), cursor: START, ...fields(await res.json() as Session) }
  await queueEverything()
  await putMeta('cloud', cloud)
  return cloud
}

export async function logout() {
  const cloud = await getCloud()
  await putMeta('cloud', null)
  if (cloud) await call(`${cloud.url}/auth/v1/logout?scope=local`, cloud.key, { method: 'POST', token: cloud.access }).catch(() => {})
}

async function fresh(cloud: Cloud): Promise<Cloud> {
  if (Date.now() < cloud.expires) return cloud
  const res = await call(`${cloud.url}/auth/v1/token?grant_type=refresh_token`, cloud.key, {
    method: 'POST', body: JSON.stringify({ refresh_token: cloud.refresh }),
  })
  if (res.status === 400 || res.status === 401 || res.status === 403) throw new SessionError('La sesión caducó. Vuelve a entrar en Ajustes.')
  if (!res.ok) throw new Error(`Supabase respondió con el error ${res.status}.`)
  const next = { ...cloud, ...fields(await res.json() as Session) }
  await putMeta('cloud', next)
  return next
}

async function check(res: Response) {
  if (res.ok) return res
  if (res.status === 404) throw new Error('Falta la tabla en Supabase. Corre supabase.sql una vez.')
  if (res.status === 401) throw new SessionError('La sesión caducó. Vuelve a entrar en Ajustes.')
  throw new Error(`Supabase respondió con el error ${res.status}.`)
}

/**
 * Trae primero y sube después. Si dos aparatos suben en el mismo segundo, un cambio podría quedar
 * detrás del cursor; con un solo usuario es muy raro y se corrige al volver a entrar.
 * Devuelve cuántos cambios llegaron de otros aparatos. */
export async function syncCloud(): Promise<number> {
  const saved = await getCloud()
  if (!saved) return 0
  let cloud = await fresh(saved)
  const table = `${cloud.url}/rest/v1/gato_items`
  let applied = 0

  for (;;) {
    const query = new URLSearchParams({
      select: 'id,kind,data,updated_at,deleted,server_ts', server_ts: `gt.${cloud.cursor}`, order: 'server_ts', limit: String(PAGE),
    })
    const res = await check(await call(`${table}?${query}`, cloud.key, { token: cloud.access }))
    const rows = await res.json() as (Row & { server_ts: string })[]
    applied += await applyRows(rows)
    if (rows.length) {
      cloud = { ...cloud, cursor: rows[rows.length - 1].server_ts }
      await putMeta('cloud', cloud)
    }
    if (rows.length < PAGE) break
  }

  for (;;) {
    const { pending, rows } = await pendingRows(BATCH)
    if (!pending.length) break
    if (rows.length) {
      await check(await call(`${table}?on_conflict=user_id,id`, cloud.key, {
        method: 'POST', token: cloud.access, body: JSON.stringify(rows),
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      }))
    }
    await markSent(pending)
  }
  return applied
}
