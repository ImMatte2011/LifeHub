import { FormEvent, lazy, Suspense, useEffect, useState } from 'react'
import { api } from '../core/api'

const FamilyTreeFlow = lazy(() => import('./FamilyTreeFlow'))

type PersonBrief = { id: string; display_name: string }
type TreeMember = { person_id: string; display_name: string; role: string | null; generation: number; parent_person_id: string | null }
type FamilyTree = { id: string; name: string; description: string | null; mode: 'tree' | 'relationships' | 'both'; members: TreeMember[] }

const input = 'w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100'
const btn = 'rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-500'

export default function FamilyTreePanel({
  people,
  relativesFilter,
  onRelativesFilterChange,
}: {
  people: PersonBrief[]
  relativesFilter: string
  onRelativesFilterChange: (personId: string) => void
}) {
  const [trees, setTrees] = useState<FamilyTree[]>([])
  const [open, setOpen] = useState(false)
  const [treeName, setTreeName] = useState('')
  const [treeMode, setTreeMode] = useState<'tree' | 'relationships' | 'both'>('both')
  const [relA, setRelA] = useState('')
  const [relB, setRelB] = useState('')
  const [relType, setRelType] = useState('genitore')
  const [graphTreeId, setGraphTreeId] = useState<string | null>(null)
  const [msg, setMsg] = useState('')

  async function loadTrees() {
    try {
      setTrees(await api.get<FamilyTree[]>('/family-trees'))
    } catch { /* ignore */ }
  }

  useEffect(() => { void loadTrees() }, [])

  async function createTree(e: FormEvent) {
    e.preventDefault()
    if (!treeName.trim()) return
    await api.post('/family-trees', { name: treeName.trim(), mode: treeMode })
    setTreeName('')
    setMsg('Albero genealogico creato')
    await loadTrees()
  }

  async function addMember(treeId: string, e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const personId = String(fd.get('person_id') || '')
    if (!personId) return
    await api.post(`/family-trees/${treeId}/members`, {
      person_id: personId,
      role: String(fd.get('role') || '').trim() || null,
      generation: Number(fd.get('generation') || 0),
      parent_person_id: String(fd.get('parent_person_id') || '') || null,
    })
    await loadTrees()
  }

  async function addDirectRel(e: FormEvent) {
    e.preventDefault()
    if (!relA || !relB || relA === relB) return
    await api.post(`/people/${relA}/relationships`, { related_person_id: relB, relationship_type: relType })
    setMsg('Relazione aggiunta')
  }

  return (
    <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium text-zinc-100">Alberi genealogici & Relazioni</h2>
          <p className="mt-1 text-xs text-zinc-500">Scegli per ogni gruppo se usare l'albero genealogico, le relazioni dirette tra due persone, o entrambi.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtro parenti di"
            value={relativesFilter}
            onChange={(e) => onRelativesFilterChange(e.target.value)}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-200"
          >
            <option value="">Filtro: Parenti di…</option>
            {people.map((p) => <option key={p.id} value={p.id}>Parenti di {p.display_name}</option>)}
          </select>
          <button type="button" onClick={() => setOpen((v) => !v)} className={btn}>
            {open ? 'Chiudi gestione' : 'Gestisci alberi e relazioni'}
          </button>
        </div>
      </div>

      {open && (
        <div className="space-y-6 border-t border-zinc-800 pt-4">
          <form onSubmit={(e) => void addDirectRel(e)} className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:grid-cols-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400 sm:col-span-4">Relazione diretta tra due persone</p>
            <select value={relA} onChange={(e) => setRelA(e.target.value)} className={input} required>
              <option value="">Persona 1…</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
            </select>
            <input value={relType} onChange={(e) => setRelType(e.target.value)} placeholder="es. genitore, fratello, coniuge" className={input} required />
            <select value={relB} onChange={(e) => setRelB(e.target.value)} className={input} required>
              <option value="">Persona 2…</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
            </select>
            <button className={btn}>Collega</button>
          </form>

          <form onSubmit={(e) => void createTree(e)} className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:grid-cols-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400 sm:col-span-3">Nuovo albero genealogico</p>
            <input value={treeName} onChange={(e) => setTreeName(e.target.value)} placeholder="Nome albero (es. Famiglia Rossi)" className={input} required />
            <select value={treeMode} onChange={(e) => setTreeMode(e.target.value as 'tree' | 'relationships' | 'both')} className={input}>
              <option value="tree">Modalità: Albero</option>
              <option value="relationships">Modalità: Relazioni</option>
              <option value="both">Modalità: Entrambi</option>
            </select>
            <button className={btn}>+ Crea albero</button>
          </form>

          <div className="grid gap-4 md:grid-cols-2">
            {trees.map((tree) => (
              <div key={tree.id} className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-medium text-zinc-100">{tree.name}</h3>
                    <span className="text-xs text-indigo-400">Modalità: {tree.mode}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setGraphTreeId((cur) => cur === tree.id ? null : tree.id)} className="text-xs text-indigo-400 hover:underline">
                      {graphTreeId === tree.id ? 'Vista elenco' : 'Grafo 2D'}
                    </button>
                    <button type="button" onClick={() => void api.delete(`/family-trees/${tree.id}`).then(loadTrees)} className="text-xs text-rose-400 hover:underline">Elimina</button>
                  </div>
                </div>
                {graphTreeId === tree.id ? (
                  <Suspense fallback={<p className="text-xs text-zinc-500">Caricamento grafo…</p>}>
                    <FamilyTreeFlow members={tree.members} />
                  </Suspense>
                ) : (
                <ul className="space-y-1 text-xs text-zinc-300">
                  {tree.members.sort((a, b) => a.generation - b.generation).map((m) => (
                    <li key={m.person_id} className="flex items-center justify-between rounded bg-zinc-900 px-2 py-1">
                      <span>Gen {m.generation} · <strong>{m.display_name}</strong>{m.role ? ` (${m.role})` : ''}</span>
                      <button type="button" onClick={() => void api.delete(`/family-trees/${tree.id}/members/${m.person_id}`).then(loadTrees)} className="text-rose-400">×</button>
                    </li>
                  ))}
                </ul>
                )}
                <form onSubmit={(e) => void addMember(tree.id, e)} className="grid gap-2 border-t border-zinc-800 pt-2 sm:grid-cols-2">
                  <select name="person_id" className={input} required>
                    <option value="">Aggiungi persona…</option>
                    {people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
                  </select>
                  <input name="role" placeholder="Ruolo (es. Nonno, Figlio)" className={input} />
                  <input name="generation" type="number" defaultValue={0} placeholder="Generazione (0, 1, -1)" className={input} />
                  <button className={btn}>Aggiungi membro</button>
                </form>
              </div>
            ))}
          </div>
          {msg && <p className="text-xs text-emerald-400">{msg}</p>}
        </div>
      )}
    </section>
  )
}
