import { FormEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../core/api'

type SearchResult = { id: string; module: string; title: string; summary: string; entity_type?: string | null; rank: number }
const modules = ['people', 'places', 'events', 'knowledge', 'buildings']

export default function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [module, setModule] = useState('')
  const [activeModules, setActiveModules] = useState<string[]>([])
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const requestId = useRef(0)

  useEffect(() => {
    api.get<{ name: string }[]>('/core/modules/active')
      .then((items) => setActiveModules(items.map((item) => item.name)))
      .catch(() => setActiveModules([]))
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((current) => !current)
      } else if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (open) {
      window.dispatchEvent(new CustomEvent('lifehub-close-overlays', { detail: { source: 'search' } }))
      inputRef.current?.focus()
    }
  }, [open])

  useEffect(() => {
    const onClose = (e: Event) => {
      if ((e as CustomEvent<{ source?: string }>).detail?.source !== 'search') setOpen(false)
    }
    window.addEventListener('lifehub-close-overlays', onClose)
    return () => window.removeEventListener('lifehub-close-overlays', onClose)
  }, [])

  useEffect(() => {
    const currentRequest = ++requestId.current
    const term = query.trim()
    if (!open || term.length < 2) {
      setResults([]); setMessage(''); setLoading(false)
      return
    }
    setLoading(true)
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({ q: term, limit: '30' })
      if (module) params.set('module', module)
      try {
        const found = await api.get<SearchResult[]>(`/search?${params}`)
        if (requestId.current === currentRequest) { setResults(found); setMessage(found.length ? '' : 'No matches found.') }
      } catch (error) {
        if (requestId.current === currentRequest) { setResults([]); setMessage(error instanceof Error ? error.message : 'Search failed.') }
      } finally { if (requestId.current === currentRequest) setLoading(false) }
    }, 250)
    return () => window.clearTimeout(timer)
  }, [open, query, module])

  function close() { setOpen(false); setQuery(''); setModule(''); setResults([]); setMessage('') }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault() }

  return <>
    <button type="button" onClick={() => setOpen(true)} className="rounded-lg border border-zinc-800 px-3 py-2 text-sm text-zinc-300 hover:border-zinc-600 hover:text-zinc-100" aria-keyshortcuts="Control+K Meta+K">Search</button>
    {open && <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-sm" onClick={close}>
      <section role="dialog" aria-modal="true" aria-label="Global search" onClick={(e) => e.stopPropagation()} className="animate-zoom-in w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-950 shadow-2xl">
        <form onSubmit={submit} className="flex flex-col gap-3 border-b border-zinc-800 p-4 sm:flex-row">
          <input ref={inputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people, places, events, and knowledge…" className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-600" aria-label="Search all LifeHub records" />
          <div className="flex items-center gap-2"><select aria-label="Filter by module" value={module} onChange={(event) => setModule(event.target.value)} className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-2 text-xs text-zinc-300"><option value="">All modules</option>{modules.filter((item) => activeModules.includes(item)).map((item) => <option key={item} value={item}>{item}</option>)}</select><button type="button" onClick={close} className="rounded-lg px-2 py-2 text-xs text-zinc-500 hover:text-zinc-100">Close</button></div>
        </form>
        <div className="max-h-[60vh] overflow-y-auto p-2" aria-live="polite">
          {query.trim().length < 2 ? <p className="p-4 text-sm text-zinc-500">Type at least two characters. Press Esc to close.</p> : loading ? <p className="p-4 text-sm text-zinc-500">Searching…</p> : message ? <p className="p-4 text-sm text-zinc-500">{message}</p> : results.map((item) => <Link key={`${item.module}:${item.id}`} to={`/modules/${item.module}`} onClick={close} className="block rounded-xl p-3 hover:bg-zinc-900 focus:bg-zinc-900 focus:outline-none"><div className="flex items-center justify-between gap-3"><span className="text-xs uppercase tracking-wide text-indigo-400">{item.module}{item.entity_type ? ` · ${item.entity_type}` : ''}</span><span className="text-[10px] text-zinc-600">{item.rank.toFixed(2)}</span></div><h2 className="mt-1 text-sm font-medium text-zinc-100">{item.title}</h2><p className="mt-1 line-clamp-2 text-xs text-zinc-500">{item.summary}</p></Link>)}
        </div>
        <footer className="border-t border-zinc-800 px-4 py-2 text-[10px] text-zinc-600">Results use LifeHub’s full-text and fuzzy search. Ctrl+K opens this panel from anywhere.</footer>
      </section>
    </div>}
  </>
}
