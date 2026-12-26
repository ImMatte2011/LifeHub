import { FormEvent, useState } from 'react'
import { DbProfile, getActiveProfile, getDbProfiles, saveDbProfiles, switchDbProfile } from '../core/api'

export default function DbSwitcher() {
  const [open, setOpen] = useState(false)
  const [profiles, setProfiles] = useState<DbProfile[]>(() => getDbProfiles())
  const active = getActiveProfile()
  const [name, setName] = useState('')
  const [apiBase, setApiBase] = useState('')

  function addProfile(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || !apiBase.trim()) return
    const normalized = apiBase.trim().replace(/\/$/, '')
    const next: DbProfile = {
      id: `db_${Date.now()}`,
      name: name.trim(),
      apiBase: normalized.endsWith('/api') ? normalized : `${normalized}/api`,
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
        className="hidden sm:flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900/80 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-indigo-500/70 hover:text-white"
      >
        <span>🗄️</span>
        <span className="max-w-28 truncate">{active.name}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-80 rounded-2xl border border-zinc-700 bg-zinc-950 p-4 shadow-2xl shadow-black/60">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">Database / Istanze</p>
            <button type="button" onClick={() => setOpen(false)} className="text-zinc-500 hover:text-white">×</button>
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

          <form onSubmit={addProfile} className="mt-3 space-y-2 border-t border-zinc-800 pt-3">
            <p className="text-[11px] font-medium text-zinc-400">+ Aggiungi database / istanza</p>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (es. Lavoro, Test)" className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100" required />
            <input value={apiBase} onChange={(e) => setApiBase(e.target.value)} placeholder="URL (es. http://192.168.1.50:8000)" className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100" required />
            <button className="w-full rounded-lg bg-indigo-600 py-1.5 text-xs font-medium text-white hover:bg-indigo-500">Aggiungi e passa</button>
          </form>
        </div>
      )}
    </div>
  )
}
