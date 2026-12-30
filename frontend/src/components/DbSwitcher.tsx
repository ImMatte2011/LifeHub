import { FormEvent, useEffect, useState } from 'react'
import { DbProfile, getActiveProfile, getDbProfiles, saveDbProfiles, switchDbProfile } from '../core/api'
import { DbIcon } from './Icons'

export default function DbSwitcher({ allowAdd = true }: { allowAdd?: boolean }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (open) window.dispatchEvent(new CustomEvent('lifehub-close-overlays', { detail: { source: 'db' } }))
  }, [open])

  useEffect(() => {
    const onClose = (e: Event) => {
      if ((e as CustomEvent<{ source?: string }>).detail?.source !== 'db') setOpen(false)
    }
    window.addEventListener('lifehub-close-overlays', onClose)
    return () => window.removeEventListener('lifehub-close-overlays', onClose)
  }, [])
  const [profiles, setProfiles] = useState<DbProfile[]>(() => getDbProfiles())
  const active = getActiveProfile()
  const [name, setName] = useState('')
  const [apiBase, setApiBase] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)

  async function addProfile(e: FormEvent) {
    e.preventDefault()
    setError('')
    const rawUrl = apiBase.trim().replace(/\/$/, '')
    if (!name.trim() || !rawUrl) return
    if (rawUrl !== '/api') {
      try {
        const parsed = new URL(rawUrl)
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          setError('Usa http:// o https://')
          return
        }
      } catch {
        setError('URL non valido (es. http://192.168.1.50:8000)')
        return
      }
    }
    const targetBase = rawUrl.endsWith('/api') ? rawUrl : `${rawUrl}/api`
    if (profiles.some((p) => p.apiBase.toLowerCase() === targetBase.toLowerCase())) {
      setError('Esiste già un database con questo URL.')
      return
    }
    setChecking(true)
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 3500)
      const res = await fetch(`${targetBase}/health`, { signal: ctrl.signal })
      clearTimeout(timer)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
    } catch {
      setError(`Server non raggiungibile su ${targetBase}/health`)
      setChecking(false)
      return
    }
    setChecking(false)
    const next: DbProfile = {
      id: `db_${Date.now()}`,
      name: name.trim(),
      apiBase: targetBase,
      token: null,
    }
    const updated = [...profiles, next]
    saveDbProfiles(updated)
    setProfiles(updated)
    setName('')
    setApiBase('')
    switchDbProfile(next.id)
  }

  function removeProfile(id: string) {
    if (id === 'default') return
    const updated = profiles.filter((p) => p.id !== id)
    saveDbProfiles(updated)
    setProfiles(updated)
    if (active.id === id) switchDbProfile('default')
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Cambia database / istanza LifeHub"
        className="hidden sm:flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900/80 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-indigo-500/70 hover:text-zinc-100"
      >
        <span><DbIcon className="text-indigo-400" /></span>
        <span className="max-w-28 truncate">{active.name}</span>
      </button>

      {open && (
        <div className="animate-zoom-in absolute right-0 top-[calc(100%+0.5rem)] z-50 w-80 rounded-2xl border border-zinc-700 bg-zinc-950 p-4 shadow-2xl shadow-black/60">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">Database / Istanze</p>
            <button type="button" onClick={() => setOpen(false)} className="text-zinc-500 hover:text-zinc-100">×</button>
          </div>
          <p className="mt-1 text-xs text-zinc-500">Passa istantaneamente tra diversi server/database LifeHub.</p>

          <div className="mt-3 space-y-1.5">
            {profiles.map((p) => (
              <div key={p.id} className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs ${p.id === active.id ? 'border-indigo-500 bg-indigo-950/30 text-indigo-200' : 'border-zinc-800 bg-zinc-900/50 text-zinc-300'}`}>
                <button type="button" onClick={() => switchDbProfile(p.id)} className="min-w-0 flex-1 text-left">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="truncate text-[10px] text-zinc-500">{p.apiBase}</p>
                </button>
                {p.id !== 'default' && (
                  <button type="button" onClick={() => removeProfile(p.id)} className="text-rose-400 hover:text-rose-300">×</button>
                )}
              </div>
            ))}
          </div>

          {allowAdd && (
            <form onSubmit={addProfile} className="mt-3 space-y-2 border-t border-zinc-800 pt-3">
              <p className="text-[11px] font-medium text-zinc-400">+ Aggiungi database / istanza</p>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (es. Lavoro, Test)" className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100" required />
              <input value={apiBase} onChange={(e) => setApiBase(e.target.value)} placeholder="URL (es. http://192.168.1.50:8000)" className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100" required />
              {error && <p className="text-[11px] text-rose-400">{error}</p>}
              <button disabled={checking} className="w-full rounded-lg bg-indigo-600 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50">{checking ? 'Verifica connessione…' : 'Verifica e passa'}</button>
            </form>
          )}
        </div>
      )}
    </div>
  )
}
