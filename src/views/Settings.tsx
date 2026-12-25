import { useState } from 'react'
import { ask } from '../components/Ask'
import { Says } from '../components/Cat'
import { DEPTHS } from '../lib/analysis'
import { daysOf, DEFAULT_SETTINGS, deviceId, loadAll, type Snapshot } from '../lib/db'
import { toCsv } from '../lib/patterns'
import type { DepthPreset, EngineKind, Progress, Settings } from '../lib/types'
import { useStore } from '../store'

function download(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export function SettingsView() {
  const { settings, updateSettings, changeUser, games, analyses, restore, wipe, job, cloud } = useStore()
  const [name, setName] = useState(settings.username)
  const [message, setMessage] = useState('')
  const reviewed = games.flatMap((game) => (analyses.has(game.id) ? [{ game, analysis: analyses.get(game.id)! }] : []))

  const importBackup = async (file?: File) => {
    if (!file) return
    try {
      const s = JSON.parse(await file.text()) as Snapshot & { progress?: Progress }
      // Los respaldos de la primera versión traían el avance en un solo registro.
      if (s.progress?.byDay) s.days = daysOf(s.progress, await deviceId())
      s.puzzles ??= []
      if (![s.games, s.analyses, s.exercises, s.months, s.days, s.puzzles].every(Array.isArray)) throw new Error()
      if (!await ask('Esto reemplaza tus partidas y ejercicios actuales, también en tus otros dispositivos si están sincronizados.', 'Restaurar')) return
      await restore({ ...s, settings: { ...DEFAULT_SETTINGS, ...s.settings } })
      setName(s.settings?.username ?? DEFAULT_SETTINGS.username)
      setMessage('Respaldo restaurado.')
    } catch {
      setMessage('Ese archivo no es un respaldo de Gato de Olla.')
    }
  }
  const field = <K extends keyof Settings>(key: K) => (e: { target: { value: string } }) =>
    updateSettings({ [key]: e.target.value } as Partial<Settings>)

  return (
    <div className="settings">
      <h1>Ajustes</h1>
      <Says mood="nerd"><p><b>Si no sabes qué mover, déjalo así. Ya viene afinado.</b></p></Says>
      <form className="panel stack" onSubmit={async (e) => {
        e.preventDefault()
        if (await ask('Cambiar de usuario borra las partidas y ejercicios guardados, también en tus otros dispositivos si están sincronizados.', 'Cambiar')) void changeUser(name.trim())
      }}>
        <label className="stack">Usuario de chess.com
          <input value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="none" spellCheck={false} /></label>
        {name.trim() && name.trim() !== settings.username && <button className="btn" disabled={!!job}>Cambiar usuario</button>}
      </form>

      <div className="panel stack">
        <label className="stack">Motor de análisis
          <select value={settings.engine} disabled={!!job} onChange={(e) => updateSettings({ engine: e.target.value as EngineKind })}>
            <option value="lite">Stockfish 19 ligero, 2 MB</option>
            <option value="full">Stockfish 19 completo, 95 MB</option>
          </select>
          <small>El completo es más preciso. Conviene en computadora y con wifi; en celulares con poca memoria puede cerrarse.</small></label>
        <label className="stack">Profundidad
          <select value={settings.depth} onChange={(e) => updateSettings({ depth: e.target.value as DepthPreset })}>
            {(Object.keys(DEPTHS) as DepthPreset[]).map((d) => <option key={d} value={d}>{DEPTHS[d].label}, {DEPTHS[d].depth} medias jugadas</option>)}
          </select></label>
        <label className="stack">Notación
          <select value={settings.notation} onChange={field('notation')}><option value="es">Español (R D T A C)</option><option value="en">Inglés (K Q R B N)</option></select></label>
        <label className="stack">Meta diaria
          <select value={settings.dailyGoal} onChange={(e) => updateSettings({ dailyGoal: Number(e.target.value) })}>
            <option value={30}>30 granos, tranquila</option><option value={50}>50 granos, normal</option><option value={100}>100 granos, intensa</option></select></label>
        <label className="check"><input type="checkbox" checked={settings.sound} onChange={(e) => updateSettings({ sound: e.target.checked })} /> Sonidos</label>
        <label className="check"><input type="checkbox" checked={settings.autoAnalyze} onChange={(e) => updateSettings({ autoAnalyze: e.target.checked })} /> Analizar solas mis 3 partidas más recientes al abrir</label>
      </div>

      <CloudPanel />

      <div className="panel stack">
        <h2>Respaldo en archivo</h2>
        <p>Tus datos se guardan en este navegador{cloud.email ? ' y en tu Supabase' : ''}. Aquí puedes bajar una copia completa.</p>
        <div className="row">
          <button className="btn quiet" onClick={async () => download('gato-de-olla-respaldo.json', JSON.stringify(await loadAll()), 'application/json')}>Descargar respaldo</button>
          <label className="btn quiet file">Restaurar respaldo<input type="file" accept="application/json,.json" disabled={!!job} onChange={(e) => { void importBackup(e.target.files?.[0]); e.target.value = '' }} /></label>
          <button className="btn quiet" disabled={!reviewed.length} onClick={() => download('jugadas.csv', toCsv(reviewed), 'text/csv')}>Exportar jugadas a CSV</button>
        </div>
        {message && <p role="status">{message}</p>}
        <button className="link danger" disabled={!!job} onClick={async () => { if (await ask('Se borran las partidas, análisis y ejercicios, también en tus otros dispositivos si están sincronizados.', 'Borrar')) void wipe() }}>Borrar partidas y análisis</button>
      </div>
      <p className="muted">Motor: Stockfish 19, con licencia <a href="./engine/Copying.txt">GPL-3.0</a> (<a href="https://github.com/nmrugg/stockfish.js">código fuente</a>). Esta app no está afiliada a chess.com.</p>
    </div>
  )
}

function CloudPanel() {
  const { cloud, connect, disconnect, syncNow } = useStore()
  const [url, setUrl] = useState(import.meta.env.VITE_SUPABASE_URL ?? '')
  const [key, setKey] = useState(import.meta.env.VITE_SUPABASE_KEY ?? '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (cloud.email) {
    return (
      <div className="panel stack">
        <h2>Sincronización</h2>
        <p>Conectado como {cloud.email}. Los cambios se suben solos y sin internet esperan a que vuelva la conexión.</p>
        <p role="status" className={cloud.status === 'error' ? 'error-text' : 'muted'}>
          {cloud.status === 'loading' ? 'Sincronizando…' : cloud.message
            ?? (cloud.at ? `Al día desde las ${new Date(cloud.at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}` : '')}
        </p>
        <div className="row">
          <button className="btn quiet" disabled={cloud.status === 'loading'} onClick={() => syncNow()}>Sincronizar ahora</button>
          <button className="btn quiet" onClick={() => disconnect()}>Salir</button>
        </div>
      </div>
    )
  }
  return (
    <form className="panel stack" noValidate onSubmit={(e) => {
      e.preventDefault()
      if (![url, key, email, password].every((x) => x.trim())) return setError('Llena los cuatro campos para conectar.')
      setBusy(true)
      setError('')
      connect(url, key, email, password).catch((x: Error) => setError(x.message)).finally(() => setBusy(false))
    }}>
      <h2>Sincronizar celular y computadora</h2>
      <p>Usa el mismo proyecto de Supabase, correo y contraseña en cada aparato.</p>
      <label className="stack">Dirección del proyecto
        <input required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" autoCapitalize="none" spellCheck={false} inputMode="url" /></label>
      <label className="stack">Clave pública (anon)
        <input required value={key} onChange={(e) => setKey(e.target.value)} autoCapitalize="none" spellCheck={false} /></label>
      <label className="stack">Correo
        <input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label className="stack">Contraseña
        <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Conectando…' : 'Conectar'}</button>
    </form>
  )
}
