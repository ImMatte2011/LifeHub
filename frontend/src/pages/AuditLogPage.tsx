import { useCallback, useEffect, useState } from 'react'
import { api } from '../core/api'

type AuditEntry = { id: number; created_at: string; actor: string; action: string; resource_type: string | null; resource_id: string | null; details: Record<string, unknown> | null; ip_address: string | null }
type AuditResponse = { items: AuditEntry[]; total: number; limit: number; offset: number }
const pageSize = 25
const input = 'rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-200'

export default function AuditLogPage() {
  const [data, setData] = useState<AuditResponse>({ items: [], total: 0, limit: pageSize, offset: 0 })
  const [action, setAction] = useState('')
  const [resource, setResource] = useState('')
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    const params = new URLSearchParams({ limit: String(pageSize), offset: String(offset) })
    if (action) params.set('action_prefix', action)
    if (resource.trim()) params.set('resource_type', resource.trim())
    try { setData(await api.get<AuditResponse>(`/core/admin/audit?${params}`)) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load activity log') }
    finally { setLoading(false) }
  }, [action, offset, resource, refreshKey])

  useEffect(() => { void load() }, [load])

  function changeAction(value: string) { setAction(value); setOffset(0) }
  function changeResource(value: string) { setResource(value); setOffset(0) }

  return <div className="space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs uppercase tracking-widest text-indigo-400">Administration</p><h1 className="mt-2 text-3xl font-semibold text-zinc-100">Activity log</h1><p className="mt-2 text-sm text-zinc-500">Review account, configuration, and data changes recorded by LifeHub.</p></div><button type="button" onClick={() => setRefreshKey((value) => value + 1)} className="rounded-lg border border-zinc-800 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-900">Refresh</button></header>
    <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2"><label className="sr-only" htmlFor="audit-action">Filter by action</label><select id="audit-action" value={action} onChange={(event) => changeAction(event.target.value)} className={input}><option value="">All actions</option><option value="auth.">Authentication</option><option value="admin.">User and role administration</option><option value="data.">Data changes</option><option value="operations.">Operations</option><option value="database.">Database changes</option></select><label className="sr-only" htmlFor="audit-resource">Filter by resource</label><input id="audit-resource" value={resource} onChange={(event) => changeResource(event.target.value)} placeholder="Exact resource, e.g. people.persons" className={`${input} min-w-56 flex-1`} /><span className="ml-auto text-xs text-zinc-500">{data.total} entries</span></div>
      {error && <p role="alert" className="rounded-lg border border-rose-900/50 bg-rose-950/20 p-3 text-sm text-rose-300">{error}</p>}
      {loading ? <p className="py-8 text-center text-sm text-zinc-500">Loading activity…</p> : data.items.length === 0 ? <p className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-500">No matching activity was recorded.</p> : <div className="space-y-2">{data.items.map((item) => <article key={item.id} className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-indigo-900/60 bg-indigo-950/30 px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-indigo-300">{item.action}</span><span className="text-sm font-medium text-zinc-200">{item.resource_type ?? 'LifeHub'}</span>{item.resource_id && <code className="text-[10px] text-zinc-600">{item.resource_id}</code>}</div><time className="text-xs text-zinc-500">{new Date(item.created_at).toLocaleString()}</time></div><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500"><span>By {item.actor}</span>{item.ip_address && <span>From {item.ip_address}</span>}</div>{item.details && Object.keys(item.details).length > 0 && <details className="mt-3"><summary className="cursor-pointer text-xs text-zinc-500">Details</summary><pre className="mt-2 overflow-x-auto rounded-lg bg-zinc-900 p-3 text-[11px] text-zinc-400">{JSON.stringify(item.details, null, 2)}</pre></details>}</article>)}</div>}
      <nav aria-label="Activity pages" className="flex items-center justify-between border-t border-zinc-800 pt-4"><button type="button" disabled={offset === 0 || loading} onClick={() => setOffset((value) => Math.max(0, value - pageSize))} className="rounded-lg border border-zinc-800 px-3 py-2 text-xs text-zinc-300 disabled:opacity-40">Previous</button><span className="text-xs text-zinc-500">{data.total ? `${offset + 1}–${Math.min(offset + data.items.length, data.total)} of ${data.total}` : '0 entries'}</span><button type="button" disabled={offset + pageSize >= data.total || loading} onClick={() => setOffset((value) => value + pageSize)} className="rounded-lg border border-zinc-800 px-3 py-2 text-xs text-zinc-300 disabled:opacity-40">Next</button></nav>
    </section>
  </div>
}
