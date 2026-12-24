import { useState } from 'react'
import { DEPTHS } from '../lib/analysis'
import { DEFAULT_SETTINGS, loadAll, type Snapshot } from '../lib/db'
import { toCsv } from '../lib/patterns'
import type { DepthPreset, EngineKind, Settings } from '../lib/types'
import { useStore } from '../store'

function download(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export function SettingsView() {
  const { settings, updateSettings, changeUser, games, analyses, restore, wipe, job } = useStore()
  const [name, setName] = useState(settings.username)
  const [message, setMessage] = useState('')
  const reviewed = games.flatMap((game) => (analyses.has(game.id) ? [{ game, analysis: analyses.get(game.id)! }] : []))

  const importBackup = async (file?: File) => {
    if (!file) return
    try {
      const s = JSON.parse(await file.text()) as Snapshot
      if (![s.games, s.analyses, s.exercises, s.months].every(Array.isArray) || !s.progress?.byDay) throw new Error()
      if (!confirm('Esto reemplaza las partidas y el avance de este dispositivo. ¿Continuar?')) return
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
      <form className="panel stack" onSubmit={(e) => {
        e.preventDefault()
        if (confirm('Cambiar de usuario borra las partidas y ejercicios guardados en este dispositivo. ¿Continuar?')) void changeUser(name.trim())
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
      </div>

      <div className="panel stack">
        <h2>Tus datos</h2>
        <p>Todo se guarda en este navegador. Para pasar tu avance a otro dispositivo, descarga un respaldo aquí y restáuralo allá.</p>
        <div className="row">
          <button className="btn quiet" onClick={async () => download('gato-de-olla-respaldo.json', JSON.stringify(await loadAll()), 'application/json')}>Descargar respaldo</button>
          <label className="btn quiet file">Restaurar respaldo<input type="file" accept="application/json,.json" disabled={!!job} onChange={(e) => { void importBackup(e.target.files?.[0]); e.target.value = '' }} /></label>
          <button className="btn quiet" disabled={!reviewed.length} onClick={() => download('jugadas.csv', toCsv(reviewed), 'text/csv')}>Exportar jugadas a CSV</button>
        </div>
        {message && <p role="status">{message}</p>}
        <button className="link danger" disabled={!!job} onClick={() => confirm('Se borran las partidas, análisis y ejercicios de este dispositivo. ¿Continuar?') && wipe()}>Borrar partidas y análisis</button>
      </div>
      <p className="muted">Motor: Stockfish 19, con licencia <a href="./engine/Copying.txt">GPL-3.0</a> (<a href="https://github.com/nmrugg/stockfish.js">código fuente</a>). Esta app no está afiliada a chess.com.</p>
    </div>
  )
}
