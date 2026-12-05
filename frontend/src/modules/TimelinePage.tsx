import { FormEvent, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../core/api'

type EventItem = { id: string; title: string; description: string | null; starts_at: string; ends_at: string | null; place_id: string | null }
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })

function monthStart(value: Date) { return new Date(value.getFullYear(), value.getMonth(), 1) }
function dateKey(value: Date) { return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}` }

export default function TimelinePage() {
  const [month, setMonth] = useState(() => monthStart(new Date()))
  const [queryInput, setQueryInput] = useState('')
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<EventItem[]>([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    const start = month.toISOString()
    const end = new Date(month.getFullYear(), month.getMonth() + 1, 1).toISOString()
    const params = new URLSearchParams({ start, end, limit: '500' })
    if (query) params.set('q', query)
    api.get<EventItem[]>(`/events?${params}`)
      .then((events) => { if (active) { setItems(events); setMessage('') } })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : 'Could not load timeline') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [month, query])

  const groups = useMemo(() => {
    const grouped = new Map<string, EventItem[]>()
    for (const item of items) {
      const key = dateKey(new Date(item.starts_at))
      grouped.set(key, [...(grouped.get(key) ?? []), item])
    }
    return [...grouped.entries()].sort(([left], [right]) => left.localeCompare(right))
  }, [items])

  function search(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setQuery(queryInput.trim()) }
  function moveMonth(amount: number) { setMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1)) }

  return <div className="space-y-7">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs uppercase tracking-widest text-indigo-400">Events</p><h1 className="mt-2 text-3xl font-semibold text-zinc-100">Timeline</h1><p className="mt-2 text-sm text-zinc-500">A chronological view of your events, grouped by day.</p></div><Link to="/modules/events" className="rounded-lg border border-zinc-800 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900">Manage events</Link></header>
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4">
      <div className="flex items-center gap-2"><button type="button" aria-label="Previous month" onClick={() => moveMonth(-1)} className="rounded-lg border border-zinc-800 px-3 py-2 text-zinc-300 hover:bg-zinc-800">‹</button><h2 className="min-w-36 text-center text-base font-medium capitalize text-zinc-100">{monthFormat.format(month)}</h2><button type="button" aria-label="Next month" onClick={() => moveMonth(1)} className="rounded-lg border border-zinc-800 px-3 py-2 text-zinc-300 hover:bg-zinc-800">›</button><button type="button" onClick={() => setMonth(monthStart(new Date()))} className="ml-1 rounded-lg px-3 py-2 text-xs text-indigo-400 hover:bg-zinc-800">Today</button></div>
      <form onSubmit={search} className="flex min-w-56 flex-1 gap-2 sm:max-w-sm"><input value={queryInput} onChange={(event) => setQueryInput(event.target.value)} placeholder="Filter event titles" className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600" /><button className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white">Filter</button></form>
    </section>
    {loading ? <p className="py-10 text-center text-sm text-zinc-500">Loading timeline…</p> : message ? <p role="alert" className="rounded-xl border border-rose-900/50 p-4 text-sm text-rose-300">{message}</p> : groups.length === 0 ? <div className="rounded-2xl border border-dashed border-zinc-800 p-10 text-center"><p className="text-sm text-zinc-300">No events in this month.</p><p className="mt-2 text-xs text-zinc-500">Create an event or choose another month.</p></div> : <div className="relative space-y-6 before:absolute before:bottom-4 before:left-[7px] before:top-4 before:w-px before:bg-zinc-800">{groups.map(([key, events]) => {
      const day = new Date(`${key}T12:00:00`)
      return <section key={key} className="relative pl-8"><span className="absolute left-0 top-1.5 h-3.5 w-3.5 rounded-full border-2 border-indigo-400 bg-zinc-950" /><h2 className="mb-3 text-sm font-medium text-zinc-300">{day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h2><div className="space-y-2">{events.map((item) => <article key={item.id} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><h3 className="font-medium text-zinc-100">{item.title}</h3><time className="text-xs tabular-nums text-indigo-300">{new Date(item.starts_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{item.ends_at ? ` – ${new Date(item.ends_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</time></div>{item.description && <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-400">{item.description}</p>}{item.place_id && <Link className="mt-2 inline-block text-xs text-indigo-400 hover:underline" to="/modules/places">Open event place</Link>}</article>)}</div></section>
    })}</div>}
  </div>
}
