import { lazy, Suspense, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../core/api'

const ForceGraph3D = lazy(() => import('react-force-graph-3d'))

type GraphNode = { id: string; label: string; module: string; color: string; entity_type?: string }
type GraphLink = { source: string; target: string; label: string }

export default function ConstellationPage() {
  const navigate = useNavigate()
  const [data, setData] = useState<{ nodes: GraphNode[]; links: GraphLink[] }>({ nodes: [], links: [] })
  const [filterModule, setFilterModule] = useState('')
  const [viewMode, setViewMode] = useState<'3d' | 'list'>('3d')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get<{ nodes: GraphNode[]; links: GraphLink[] }>('/graph')
      .then(setData)
      .catch(() => setData({ nodes: [], links: [] }))
      .finally(() => setLoading(false))
  }, [])

  const visibleNodes = filterModule ? data.nodes.filter((n) => n.module === filterModule) : data.nodes
  const visibleIds = new Set(visibleNodes.map((n) => n.id))
  const visibleLinks = data.links.filter((l) => visibleIds.has(l.source) && visibleIds.has(l.target))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-indigo-400">Ecosistema</p>
          <h1 className="mt-2 text-3xl font-semibold text-zinc-100">Costellazione 3D</h1>
          <p className="mt-1 text-sm text-zinc-500">Ogni record è un punto di luce, ogni collegamento una linea.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={filterModule} onChange={(e) => setFilterModule(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-200">
            <option value="">Tutti i moduli</option>
            <option value="people">People</option>
            <option value="places">Places</option>
            <option value="events">Events</option>
            <option value="knowledge">Knowledge</option>
          </select>
          <button type="button" onClick={() => setViewMode((m) => (m === '3d' ? 'list' : '3d'))} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-900">
            {viewMode === '3d' ? 'Vista Elenco (2D)' : 'Vista Costellazione (3D)'}
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-zinc-500">Caricamento costellazione…</p>
      ) : viewMode === '3d' ? (
        <div className="h-[65vh] overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950">
          <Suspense fallback={<p className="p-6 text-sm text-zinc-500">Caricamento motore 3D…</p>}>
            <ForceGraph3D
              graphData={{ nodes: visibleNodes, links: visibleLinks }}
              nodeLabel={(node: any) => `${node.label} (${node.module})`}
              nodeColor={(node: any) => node.color || '#818CF8'}
              linkColor={() => 'rgba(34, 211, 238, 0.35)'}
              backgroundColor="#0C0E1A"
              onNodeClick={(node: any) => navigate(`/modules/${node.module}`)}
            />
          </Suspense>
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {visibleNodes.map((n) => (
            <button key={n.id} type="button" onClick={() => navigate(`/modules/${n.module}`)} className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-left hover:border-indigo-500">
              <span className="truncate text-sm text-zinc-100">{n.label}</span>
              <span className="ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase" style={{ backgroundColor: `${n.color}22`, color: n.color }}>{n.module}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
