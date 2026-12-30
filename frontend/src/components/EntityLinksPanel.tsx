import { useState } from 'react'
import { api } from '../core/api'
import { LinkIcon } from './Icons'

type LinkItem = { id: string; source_id: string; target_id: string; type: string; label: string; other_label?: string; notes?: string | null }
type EntityCandidate = { id: string; entity_type: string; label: string; subtitle: string }
type LinkType = { name: string; label: string }

export default function EntityLinksPanel({ entityId, entityKind = 'knowledge' }: { entityId: string; entityKind?: 'person' | 'place' | 'event' | 'knowledge' }) {
  const [open, setOpen] = useState(false)
  const [links, setLinks] = useState<LinkItem[]>([])
  const [linkTypes, setLinkTypes] = useState<LinkType[]>([])
  const [selectedType, setSelectedType] = useState('related')
  const [query, setQuery] = useState('')
  const [candidates, setCandidates] = useState<EntityCandidate[]>([])
  const [loading, setLoading] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const [l, lt] = await Promise.all([
        api.get<LinkItem[]>(`/entities/${entityId}/links`),
        api.get<LinkType[]>('/link-types'),
      ])
      setLinks(l)
      const personOnly = new Set(['parent', 'sibling', 'spouse'])
      setLinkTypes(entityKind === 'person' ? lt : lt.filter((item) => !personOnly.has(item.name)))
    } finally {
      setLoading(false)
    }
  }

  async function toggle() {
    const next = !open
    setOpen(next)
    if (next) await load()
  }

  async function searchTargets(q: string) {
    setQuery(q)
    if (q.trim().length < 2) {
      setCandidates([])
      return
    }
    const res = await api.get<EntityCandidate[]>(`/entities/search?q=${encodeURIComponent(q.trim())}`)
    setCandidates(res.filter((c) => c.id !== entityId))
  }

  async function createLink(targetId: string) {
    await api.post('/links', { source_id: entityId, target_id: targetId, type: selectedType })
    setQuery('')
    setCandidates([])
    await load()
  }

  async function removeLink(linkId: string) {
    await api.delete(`/links/${linkId}`)
    await load()
  }

  return (
    <div className="mt-2 border-t border-zinc-800/80 pt-2">
      <button type="button" onClick={() => void toggle()} className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300">
        <LinkIcon />
        <span>{open ? 'Nascondi collegamenti' : 'Collegamenti'}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/80 p-3">
          {loading ? <p className="text-xs text-zinc-500">Caricamento…</p> : (
            <>
              {links.length > 0 && (
                <ul className="space-y-1">
                  {links.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-2 text-xs text-zinc-300">
                      <span><span className="text-indigo-400">{l.label}</span> · {l.other_label || (l.target_id === entityId ? l.source_id.slice(0, 8) : l.target_id.slice(0, 8))}</span>
                      <button type="button" onClick={() => void removeLink(l.id)} className="text-rose-400 hover:text-rose-300">×</button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                <select value={selectedType} onChange={(e) => setSelectedType(e.target.value)} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-200">
                  {linkTypes.map((lt) => <option key={lt.name} value={lt.name}>{lt.label}</option>)}
                </select>
                <input
                  value={query}
                  onChange={(e) => void searchTargets(e.target.value)}
                  placeholder="Cerca persona, luogo, veicolo…"
                  className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-200"
                />
              </div>
              {candidates.length > 0 && (
                <div className="max-h-32 space-y-1 overflow-y-auto">
                  {candidates.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => void createLink(c.id)}
                      className="flex w-full items-center justify-between rounded bg-zinc-900 px-2 py-1 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                    >
                      <span>{c.label}</span>
                      <span className="text-zinc-500">{c.subtitle}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
