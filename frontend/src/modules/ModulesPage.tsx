import { FormEvent, useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { api } from '../core/api'
import MapView from './MapView'
import KnowledgeSchemaManager from '../components/KnowledgeSchemaManager'
import EntityAttachments from '../components/EntityAttachments'
import EntityLinksPanel from '../components/EntityLinksPanel'
import FieldEditorModal, { EditableField } from '../components/FieldEditorModal'
import FamilyTreePanel from '../components/FamilyTreePanel'
import EventExtras from '../components/EventExtras'
import TranslateButton from '../components/TranslateButton'
import ExplainButton from '../components/ExplainButton'
import WorldEmptyState from '../themes/WorldEmptyState'
import { BriefcaseIcon, DownloadIcon, HomeIcon } from '../components/Icons'

type Row = Record<string, unknown>
type Definition = EditableField
type KnowledgeType = { name: string; label: string; properties: Definition[] }
type FilterRule = { id: number; field: string; operator: 'contains' | 'is' | 'is_not' | 'empty' | 'not_empty'; value: string }

const inputClass = 'w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none'
const buttonClass = 'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50'

// <input type="datetime-local"> expects local time, while the API returns UTC.
function toLocalInput(iso: string) {
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export default function ModulesPage() {
  const { module = '' } = useParams()
  const [searchParams] = useSearchParams()
  const urlType = searchParams.get('type') || ''
  const recordId = searchParams.get('record')
  const [rows, setRows] = useState<Row[]>([])
  const [types, setTypes] = useState<KnowledgeType[]>([])
  const [domainFields, setDomainFields] = useState<Definition[]>([])
  const [selectedType, setSelectedType] = useState('book')
  const [filterType, setFilterType] = useState('')
  const [newTypeLabel, setNewTypeLabel] = useState('')
  const [addingType, setAddingType] = useState(false)
  const [addingField, setAddingField] = useState(false)
  const [fieldLabel, setFieldLabel] = useState('')
  const [fieldType, setFieldType] = useState('string')
  const [extensions, setExtensions] = useState<Row[]>([])
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filterRules, setFilterRules] = useState<FilterRule[]>([])
  const [nextFilterId, setNextFilterId] = useState(1)
  const [sortField, setSortField] = useState('title')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')
  const [placesList, setPlacesList] = useState<{ id: string; name: string; address?: string | null }[]>([])
  const [peopleList, setPeopleList] = useState<{ id: string; display_name: string }[]>([])
  const [relativesFilter, setRelativesFilter] = useState('')
  const [placeGroupFilter, setPlaceGroupFilter] = useState('')
  const [editingDomainField, setEditingDomainField] = useState<Definition | null>(null)
  const [aiFieldHelp, setAiFieldHelp] = useState<Record<string, string>>({})
  const [aiLoading, setAiLoading] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [editingRow, setEditingRow] = useState<Row | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (!recordId || !rows.some((row) => String(row.id) === recordId)) return
    setExpandedId(recordId)
    setTimeout(() => document.querySelector(`[data-record="${CSS.escape(recordId)}"]`)?.scrollIntoView({ block: 'center' }), 50)
  }, [recordId, rows])

  async function refresh(typeFilter = filterType, relFilter = relativesFilter, grpFilter = placeGroupFilter) {
    setLoading(true)
    try {
      if (module === 'knowledge') {
        const available = await api.get<KnowledgeType[]>('/knowledge/types')
        setTypes(available)
        if (available.length && !available.some((item) => item.name === selectedType)) setSelectedType(available[0].name)
        const params = new URLSearchParams()
        if (query) params.set('q', query)
        if (typeFilter) params.set('entity_type', typeFilter)
        setRows(await api.get<Row[]>(`/knowledge${params.size ? `?${params}` : ''}`))
      } else {
        setDomainFields(await api.get<Definition[]>(`/domain-schemas/${module}/fields`))
        const endpoint = module === 'people' ? '/people' : module === 'places' ? '/places' : module === 'buildings' ? '/buildings' : '/events'
        const params = new URLSearchParams()
        if (query) params.set('q', query)
        if (module === 'people' && relFilter) params.set('relatives_of', relFilter)
        if (module === 'places' && grpFilter) params.set('group_name', grpFilter)
        setRows(await api.get<Row[]>(`${endpoint}${params.size ? `?${params}` : ''}`))
        if (module === 'places') setExtensions(await api.get<Row[]>('/core/extensions'))
        if (module === 'people' || module === 'events') {
          api.get<{ id: string; name: string; address?: string | null }[]>('/places').then(setPlacesList).catch(() => {})
        }
        if (module === 'events') {
          api.get<{ id: string; display_name: string }[]>('/people').then(setPeopleList).catch(() => {})
        }
      }
      setMessage('')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load data') }
    finally { setLoading(false) }
  }

  useEffect(() => {
    setRelativesFilter('')
    setPlaceGroupFilter('')
    if (module === 'knowledge' && urlType) {
      setSelectedType(urlType)
      setFilterType(urlType)
      void refresh(urlType, '', '')
    } else {
      if (module === 'knowledge') setFilterType('')
      void refresh('', '', '')
    }
  }, [module, urlType])

  useEffect(() => {
    const onClose = (e: Event) => {
      if ((e as CustomEvent<{ source?: string }>).detail?.source !== 'module-form') {
        setAddingField(false)
        setAddingType(false)
      }
    }
    window.addEventListener('lifehub-close-overlays', onClose)
    return () => window.removeEventListener('lifehub-close-overlays', onClose)
  }, [])

  useEffect(() => {
    const mode = localStorage.getItem('lifehub_help_dismiss_mode') || 'blur'
    if (Object.keys(aiFieldHelp).length === 0) return
    if (mode === 'timer') {
      const t = setTimeout(() => setAiFieldHelp({}), 8000)
      return () => clearTimeout(t)
    }
    if (mode === 'click') {
      const onClick = (e: MouseEvent) => {
        const target = e.target as HTMLElement | null
        if (target?.closest('button') && !target.closest('[data-explain-btn]')) {
          setAiFieldHelp({})
        }
      }
      window.addEventListener('click', onClick)
      return () => window.removeEventListener('click', onClick)
    }
  }, [aiFieldHelp])
  useEffect(() => { setSortField(module === 'people' ? 'display_name' : module === 'places' || module === 'buildings' ? 'name' : module === 'events' ? 'starts_at' : 'title') }, [module])
  useEffect(() => {
    const syncTypes = () => { if (module === 'knowledge') void refresh() }
    window.addEventListener('lifehub-knowledge-types-change', syncTypes)
    return () => window.removeEventListener('lifehub-knowledge-types-change', syncTypes)
  }, [module])
  useEffect(() => {
    const onVoicePrefill = (e: Event) => {
      const detail = (e as CustomEvent<{ module: string; entityType?: string; fields: Record<string, string> }>).detail
      if (!detail || detail.module !== module) return
      if (detail.entityType) setSelectedType(detail.entityType)
      setTimeout(() => {
        const form = formRef.current
        if (!form) return
        for (const [k, v] of Object.entries(detail.fields || {})) {
          const el = form.elements.namedItem(k) || form.elements.namedItem(`property:${k}`)
          if (el && 'value' in el) (el as unknown as HTMLInputElement).value = String(v)
        }
      }, 100)
    }
    window.addEventListener('lifehub-voice-prefill', onVoicePrefill)
    return () => window.removeEventListener('lifehub-voice-prefill', onVoicePrefill)
  }, [module])

  function chooseCoordinates(lat: number, lon: number) {
    setLatitude(lat.toFixed(6))
    setLongitude(lon.toFixed(6))
  }

  async function createType() {
    const label = newTypeLabel.trim()
    const rawName = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    const name = /^[a-z]/.test(rawName) ? rawName : `schema_${rawName}`
    if (!name) {
      setMessage('Enter a type name using letters or numbers.')
      return
    }
    try {
      const created = await api.post<KnowledgeType>('/knowledge/types', { name, label })
      setTypes((current) => [...current, created].sort((a, b) => a.label.localeCompare(b.label)))
      setSelectedType(created.name)
      setNewTypeLabel('')
      setAddingType(false)
      setMessage(`Type “${created.label}” added`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not add type')
    }
  }

  async function createField(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const label = String(data.get('field_label') || '').trim()
    const rawName = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    const name = /^[a-z]/.test(rawName) ? rawName : `field_${rawName}`
    const enumValues = fieldType === 'enum' ? String(data.get('field_options') || '').split(',').map((value) => value.trim()).filter(Boolean) : undefined
    try {
      const field = { name, label, data_type: fieldType, required: data.get('field_required') === 'on', description: String(data.get('field_description') || '').trim() || null, enum_values: enumValues, validation_regex: String(data.get('field_regex') || '').trim() || null }
      if (module === 'knowledge') {
        await api.post(`/knowledge/types/${selectedType}/fields`, field)
        setTypes(await api.get<KnowledgeType[]>('/knowledge/types'))
      } else {
        await api.post(`/domain-schemas/${module}/fields`, field)
        setDomainFields(await api.get<Definition[]>(`/domain-schemas/${module}/fields`))
      }
      setFieldLabel('')
      setFieldType('string')
      setAddingField(false)
      setMessage(`Field “${label}” added to ${types.find((type) => type.name === selectedType)?.label ?? selectedType}`)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not add field') }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    const data = new FormData(event.currentTarget)
    const activeFields = module === 'knowledge' ? (types.find((item) => item.name === selectedType)?.properties ?? []) : domainFields
    const properties = Object.fromEntries(activeFields.map((property) => {
      const raw = data.get(`property:${property.name}`)
      if (raw === null || raw === '') return [property.name, null]
      const value = String(raw)
      return [property.name, property.data_type === 'integer' ? Number.parseInt(value, 10) : property.data_type === 'number' ? Number(value) : property.data_type === 'boolean' ? value === 'true' : value]
    }).filter(([, value]) => value !== null))
    try {
      const targetEndpoint = editingRow ? (module === 'people' ? `/people/${editingRow.id}` : module === 'places' ? `/places/${editingRow.id}` : module === 'events' ? `/events/${editingRow.id}` : `/knowledge/${editingRow.id}`) : null
      if (module === 'people') {
        const payload = { display_name: data.get('display_name'), first_name: data.get('first_name') || null, last_name: data.get('last_name') || null, birthday: data.get('birthday') ? `${data.get('birthday')}T00:00:00Z` : null, notes: data.get('notes') || null, home_place_id: data.get('home_place_id') || null, work_place_id: data.get('work_place_id') || null, properties }
        if (targetEndpoint) await api.put(targetEndpoint, payload); else await api.post('/people', payload)
      }
      if (module === 'places') {
        const payload = { name: data.get('name'), description: data.get('description') || null, address: data.get('address') || null, group_name: String(data.get('group_name') || '').trim() || null, latitude: latitude ? Number(latitude) : null, longitude: longitude ? Number(longitude) : null, properties }
        if (targetEndpoint) await api.put(targetEndpoint, payload); else await api.post('/places', payload)
      }
      if (module === 'events') {
        const payload = { title: data.get('title'), description: data.get('description') || null, starts_at: new Date(String(data.get('starts_at'))).toISOString(), ends_at: data.get('ends_at') ? new Date(String(data.get('ends_at'))).toISOString() : null, place_id: data.get('place_id') || null, location_text: data.get('location_text') || null, countdown_enabled: data.get('countdown_enabled') === 'on', alarm_at: data.get('alarm_at') ? new Date(String(data.get('alarm_at'))).toISOString() : null, properties }
        if (targetEndpoint) await api.put(targetEndpoint, payload); else await api.post('/events', payload)
      }
      if (module === 'buildings') await api.post('/buildings', { name: data.get('name'), address: data.get('address') || null, properties })
      if (module === 'knowledge') {
        const payload = { entity_type: selectedType, title: data.get('title'), description: data.get('description') || null, notes: data.get('notes') || null, properties }
        if (targetEndpoint) await api.put(targetEndpoint, payload); else await api.post('/knowledge', payload)
      }
      formRef.current?.reset()
      if (module === 'places') {
        setLatitude('')
        setLongitude('')
      }
      setEditingRow(null)
      setShowAddForm(false)
      setMessage('Saved')
      await refresh()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save') }
    finally { setSaving(false) }
  }

  function startEdit(row: Row) {
    setEditingRow(row)
    setShowAddForm(true)
    if (module === 'knowledge' && row.entity_type) setSelectedType(String(row.entity_type))
    if (module === 'places') {
      setLatitude(row.latitude !== null && row.latitude !== undefined ? String(row.latitude) : '')
      setLongitude(row.longitude !== null && row.longitude !== undefined ? String(row.longitude) : '')
    }
    setTimeout(() => {
      const form = formRef.current
      if (!form) return
      for (const [k, v] of Object.entries(row)) {
        if (k === 'properties' || v === null || v === undefined) continue
        const el = form.elements.namedItem(k) as unknown as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null
        if (!el) continue
        if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = Boolean(v)
        else if (el instanceof HTMLInputElement && el.type === 'datetime-local') el.value = toLocalInput(String(v))
        else if (el instanceof HTMLInputElement && el.type === 'date') el.value = String(v).slice(0, 10)
        else el.value = String(v)
      }
      const props = (row.properties as Record<string, unknown> | undefined) ?? {}
      for (const [pk, pv] of Object.entries(props)) {
        const el = form.elements.namedItem(`property:${pk}`) as unknown as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null
        if (el && pv !== null && pv !== undefined) el.value = String(pv)
      }
      form.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 60)
  }

  async function deleteRecord(rid: string) {
    const endpoint = module === 'people' ? `/people/${rid}` : module === 'places' ? `/places/${rid}` : module === 'events' ? `/events/${rid}` : `/knowledge/${rid}`
    await api.delete(endpoint)
    setConfirmDeleteId(null)
    setExpandedId(null)
    setMessage('Record deleted')
    await refresh()
  }

  const title = module.charAt(0).toUpperCase() + module.slice(1)
  const mapEnabled = extensions.some((extension) => extension.name === 'maps' && extension.available)
  const propertyFields = types.flatMap((type) => type.properties.map((property) => ({ key: `property:${property.name}`, label: `${type.label} · ${property.label}` })))
  const customFields = module === 'knowledge' ? propertyFields : domainFields.map((property) => ({ key: `property:${property.name}`, label: property.label }))
  const baseFields = module === 'people' ? [{ key: 'display_name', label: 'Name' }, { key: 'first_name', label: 'First name' }, { key: 'last_name', label: 'Last name' }, { key: 'birthday', label: 'Birthday' }] : module === 'places' || module === 'buildings' ? [{ key: 'name', label: 'Name' }, { key: 'address', label: 'Address' }] : module === 'events' ? [{ key: 'title', label: 'Title' }, { key: 'starts_at', label: 'Start date' }, { key: 'ends_at', label: 'End date' }] : [{ key: 'title', label: 'Title' }, { key: 'description', label: 'Description' }, ...types.map((type) => ({ key: 'entity_type', label: `Schema: ${type.label}` }))]
  const filterFields = [...baseFields, ...customFields.filter((field, index, list) => list.findIndex((other) => other.key === field.key) === index)]
  function fieldValue(row: Row, field: string): unknown {
    if (field.startsWith('property:')) return (row.properties as Record<string, unknown> | undefined)?.[field.slice('property:'.length)]
    return row[field]
  }
  async function requestFieldHelp(property: Definition) {
    const key = `${module}:${selectedType}:${property.name}`
    setAiLoading(key)
    try {
      const entityLabel = module === 'knowledge' ? (types.find((t) => t.name === selectedType)?.label ?? selectedType) : title
      const res = await api.post<{ help_text: string }>('/ai/field-help', {
        entity_label: entityLabel,
        field_label: property.label,
        field_name: property.name,
        data_type: property.data_type,
        validation_regex: property.validation_regex || null,
        current_description: property.description || null,
      })
      setAiFieldHelp((prev) => ({ ...prev, [key]: res.help_text }))
    } catch (err) {
      setAiFieldHelp((prev) => ({ ...prev, [key]: err instanceof Error ? err.message : 'AI non disponibile' }))
    } finally {
      setAiLoading(null)
    }
  }

  async function autoFillArticle() {
    const form = formRef.current
    if (!form) return
    const urlInput = form.elements.namedItem('property:url') as unknown as HTMLInputElement | null
    const url = urlInput?.value?.trim()
    if (!url) {
      setMessage('Inserisci prima un Link / URL per usare l’estrazione AI.')
      return
    }
    setAiLoading('article')
    try {
      const res = await api.post<{ title: string; subject: string; topic: string; authors: string; length_minutes: number; word_count: number; summary: string }>('/ai/article-extract', { url })
      const setVal = (name: string, val: string | number) => {
        const el = form.elements.namedItem(name) as unknown as HTMLInputElement | HTMLTextAreaElement | null
        if (el && val !== undefined && val !== null && String(val) !== '') el.value = String(val)
      }
      setVal('title', res.title)
      setVal('property:subject', res.subject)
      setVal('property:topic', res.topic)
      setVal('property:authors', res.authors)
      setVal('property:length_minutes', res.length_minutes)
      setVal('property:word_count', res.word_count)
      setVal('property:summary', res.summary)
      setMessage('Articolo analizzato e riassunto automaticamente!')
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Errore analisi articolo')
    } finally {
      setAiLoading(null)
    }
  }

  function renderPropertyInput(property: Definition) {
    const common = {
      name: `property:${property.name}`,
      required: property.required,
      className: inputClass,
      pattern: property.validation_regex || undefined,
      onFocus: () => {
        if ((localStorage.getItem('lifehub_help_dismiss_mode') || 'blur') === 'blur') {
          setAiFieldHelp((prev) => {
            const next = { ...prev }
            delete next[`${module}:${selectedType}:${property.name}`]
            return Object.keys(prev).length ? {} : prev
          })
        }
      },
    }
    const helpKey = `${module}:${selectedType}:${property.name}`
    return <label key={property.name} className="space-y-1 text-xs text-zinc-400">
      <span className="flex items-center justify-between gap-2">
        <span>{property.label}{property.required && <span className="text-rose-400"> *</span>}{property.validation_regex && <span className="ml-1 text-[10px] text-indigo-400">[regex]</span>}</span>
        <ExplainButton loading={aiLoading === helpKey} onClick={() => void requestFieldHelp(property)} />
      </span>
      {property.data_type === 'enum' ? <select {...common}><option value="">Select…</option>{property.enum_values?.map((value) => <option key={value}>{value}</option>)}</select> : property.data_type === 'boolean' ? <select {...common}><option value="">Select…</option><option value="true">Yes</option><option value="false">No</option></select> : property.data_type === 'text' ? <textarea {...common} rows={2} /> : <input {...common} type={property.data_type === 'integer' || property.data_type === 'number' ? 'number' : property.data_type === 'date' ? 'date' : 'text'} step={property.data_type === 'number' ? 'any' : undefined} placeholder={property.data_type === 'file_path' ? 'e.g. Documents/photo.jpg' : undefined} />}
      {property.description && <span className="block text-zinc-500">{property.description}</span>}
      {aiFieldHelp[helpKey] && <span className="block rounded-lg border border-indigo-800/50 bg-indigo-950/30 p-2 text-indigo-200">{aiFieldHelp[helpKey]}</span>}
      {property.data_type === 'file_path' && <span className="block text-zinc-500">Stores a path as text. Use Files on a record card to upload an actual attachment.</span>}
    </label>
  }
  const visibleRows = rows.filter((row) => filterRules.every((rule) => {
    const raw = fieldValue(row, rule.field)
    const value = raw === null || raw === undefined ? '' : String(raw)
    const needle = rule.value.trim().toLocaleLowerCase()
    if (rule.operator === 'empty') return value === ''
    if (rule.operator === 'not_empty') return value !== ''
    if (rule.operator === 'contains') return value.toLocaleLowerCase().includes(needle)
    if (rule.operator === 'is_not') return value.toLocaleLowerCase() !== needle
    return value.toLocaleLowerCase() === needle
  })).sort((a, b) => {
    const av = fieldValue(a, sortField); const bv = fieldValue(b, sortField)
    const left = av === null || av === undefined ? '' : String(av)
    const right = bv === null || bv === undefined ? '' : String(bv)
    const comparison = left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' })
    return sortDirection === 'asc' ? comparison : -comparison
  })

  return <div className="space-y-8">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs uppercase tracking-widest text-indigo-400">LifeHub module</p><h1 className="mt-2 text-3xl font-semibold text-zinc-100">{title}</h1></div>
      <form onSubmit={(event) => { event.preventDefault(); void refresh() }} className="flex gap-2"><input className={inputClass} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${module}`} /><button className={buttonClass}>Search</button></form>
    </div>

    {module === 'places' && <MapView places={rows} enabled={mapEnabled} onSelect={chooseCoordinates} />}
    {module === 'people' && <FamilyTreePanel people={rows.map((r) => ({ id: String(r.id), display_name: String(r.display_name || '') }))} relativesFilter={relativesFilter} onRelativesFilterChange={(pid) => { setRelativesFilter(pid); void refresh(filterType, pid, placeGroupFilter) }} />}
    {module === 'knowledge' && <KnowledgeSchemaManager />}
    {module !== 'knowledge' && <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-medium">{title} fields</h2><p className="mt-1 text-sm text-zinc-500">Add or edit fields on this module schema. Click any field pill to edit its data type or regex.</p></div><button type="button" className={buttonClass} onClick={() => setAddingField((value) => !value)}>{addingField ? 'Cancel' : '+ Add field to this schema'}</button></div>{domainFields.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{domainFields.map((field) => <button type="button" key={field.name} onClick={() => setEditingDomainField(field)} title={field.description || 'Clicca per modificare tipo o regex'} className="rounded-full border border-zinc-800 px-3 py-1 text-xs text-zinc-400 hover:border-indigo-500 hover:text-zinc-200">{field.label}{field.required ? ' · required' : ''}{field.validation_regex ? ' · regex' : ''}</button>)}</div>}{addingField && <form onSubmit={createField} className="mt-4 grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:grid-cols-2"><label className="space-y-1 text-xs text-zinc-400">Field name<input required autoFocus name="field_label" value={fieldLabel} onChange={(event) => setFieldLabel(event.target.value)} placeholder="e.g. Phone number" className={inputClass} /><span className="block text-zinc-600">A short name; its key is generated automatically.</span></label><label className="space-y-1 text-xs text-zinc-400">Data type<select className={inputClass} value={fieldType} onChange={(event) => setFieldType(event.target.value)}><option value="string">Short text</option><option value="text">Long text</option><option value="integer">Whole number</option><option value="number">Decimal number</option><option value="boolean">Yes / no</option><option value="date">Date</option><option value="file_path">File path</option><option value="enum">Choice list</option></select></label>{fieldType === 'file_path' && <p className="text-xs text-zinc-500 sm:col-span-2">Stores a path or reference as text. Use Files on a record card to upload an actual attachment.</p>}{fieldType === 'enum' && <label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Options, separated by commas<input required name="field_options" placeholder="e.g. family, friend, colleague" className={inputClass} /></label>}<label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Regex di validazione (opzionale)<input name="field_regex" placeholder="e.g. ^[A-Z]{2}[0-9]{3}[A-Z]{2}$" className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Help text<textarea name="field_description" rows={2} placeholder="Explain what this field means or how to fill it in" className={inputClass} /></label><label className="flex items-center gap-2 text-xs text-zinc-400 sm:col-span-2"><input name="field_required" type="checkbox" className="accent-indigo-500" />Required when adding an item</label><div className="sm:col-span-2"><button className={buttonClass}>Add field</button></div></form>}</section>}
    {editingDomainField && <FieldEditorModal endpoint={`/domain-schemas/${module}/fields/${editingDomainField.name}`} field={editingDomainField} onClose={() => setEditingDomainField(null)} onSaved={() => void refresh()} />}

    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-medium">Add {module === 'knowledge' ? 'an item' : module === 'events' ? 'an event' : module === 'places' ? 'a place' : module === 'buildings' ? 'a building' : 'a person'}</h2>
        <div className="flex items-center gap-2">
          {showAddForm && module === 'knowledge' && selectedType === 'article' && (
            <button type="button" onClick={() => void autoFillArticle()} disabled={aiLoading === 'article'} className="rounded-lg border border-sky-400/30 bg-[radial-gradient(ellipse_at_center,_rgba(56,189,248,0.24),_rgba(99,102,241,0.12)_70%,_transparent)] px-3 py-1.5 text-xs font-medium text-sky-200 hover:border-sky-300/60">
              {aiLoading === 'article' ? 'Analisi in corso…' : 'Auto-compila & Riassumi da URL'}
            </button>
          )}
          <button type="button" className={buttonClass} onClick={() => { if (showAddForm) setEditingRow(null); setShowAddForm((v) => !v) }}>
            {showAddForm ? 'Chiudi' : `+ Aggiungi ${module === 'knowledge' ? (types.find((t) => t.name === selectedType)?.label ?? 'elemento') : module}`}
          </button>
        </div>
      </div>
      {showAddForm && <><p className="mb-4 mt-3 text-xs text-zinc-500">To attach a photo or file, save the item first. Then click the record card below to expand it and use <span className="font-medium text-zinc-300">+ Add file</span>.</p>
      <form ref={formRef} onSubmit={create} className="grid gap-4 sm:grid-cols-2">
        {module === 'people' && <>
          <label className="space-y-1 text-xs text-zinc-400">Display name<input required name="display_name" className={inputClass} /></label>
          <label className="space-y-1 text-xs text-zinc-400">First name<input name="first_name" className={inputClass} /></label>
          <label className="space-y-1 text-xs text-zinc-400">Last name<input name="last_name" className={inputClass} /></label>
          <label className="space-y-1 text-xs text-zinc-400">Birthday<input name="birthday" type="date" className={inputClass} /></label>
          <label className="space-y-1 text-xs text-zinc-400">Luogo abitazione (Places)<select name="home_place_id" className={inputClass}><option value="">Nessuno…</option>{placesList.map((pl) => <option key={pl.id} value={pl.id}>{pl.name}{pl.address ? ` (${pl.address})` : ''}</option>)}</select></label>
          <label className="space-y-1 text-xs text-zinc-400">Luogo lavoro (Places)<select name="work_place_id" className={inputClass}><option value="">Nessuno…</option>{placesList.map((pl) => <option key={pl.id} value={pl.id}>{pl.name}{pl.address ? ` (${pl.address})` : ''}</option>)}</select></label>
          <label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Notes<textarea name="notes" className={inputClass} rows={2} /></label>
        </>}
        {(module === 'places' || module === 'buildings') && <>
          <label className="space-y-1 text-xs text-zinc-400">Name<input required name="name" className={inputClass} /></label>
          <label className="space-y-1 text-xs text-zinc-400">Address<input name="address" className={inputClass} /></label>
          {module === 'places' && <>
            <label className="space-y-1 text-xs text-zinc-400">Gruppo<input name="group_name" list="place-groups-list" placeholder="es. urbex, case, i miei posti" className={inputClass} /><datalist id="place-groups-list"><option value="urbex" /><option value="case" /><option value="i miei posti" /><option value="dentista" /><option value="barbiere" /></datalist></label>
            <label className="space-y-1 text-xs text-zinc-400">Latitude<input name="latitude" type="number" step="any" value={latitude} onChange={(event) => setLatitude(event.target.value)} className={inputClass} /></label>
            <label className="space-y-1 text-xs text-zinc-400">Longitude<input name="longitude" type="number" step="any" value={longitude} onChange={(event) => setLongitude(event.target.value)} className={inputClass} /></label>
            <label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Description<textarea name="description" className={inputClass} rows={2} /></label>
          </>}
        </>}
        {module === 'events' && <>
          <label className="space-y-1 text-xs text-zinc-400">Title<input required name="title" className={inputClass} /></label>
          <label className="space-y-1 text-xs text-zinc-400">Starts<input required name="starts_at" type="datetime-local" className={inputClass} /></label>
          <label className="space-y-1 text-xs text-zinc-400">Ends<input name="ends_at" type="datetime-local" className={inputClass} /></label>
          <label className="space-y-1 text-xs text-zinc-400">Luogo salvato (Places)<select name="place_id" className={inputClass}><option value="">Nessuno…</option>{placesList.map((pl) => <option key={pl.id} value={pl.id}>{pl.name}</option>)}</select></label>
          <label className="space-y-1 text-xs text-zinc-400">Indirizzo / Luogo libero<input name="location_text" placeholder="es. Via Roma 10, Milano" className={inputClass} /></label>
          <label className="space-y-1 text-xs text-zinc-400">Sveglia / Promemoria<input name="alarm_at" type="datetime-local" className={inputClass} /></label>
          <label className="flex items-center gap-2 text-xs text-zinc-300 sm:col-span-2"><input name="countdown_enabled" type="checkbox" className="accent-indigo-500" />Abilita countdown (visibile anche nel widget Pixel 11)</label>
          <label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Description<textarea name="description" className={inputClass} rows={2} /></label>
        </>}
        {module !== 'knowledge' && domainFields.map(renderPropertyInput)}
        {module === 'knowledge' && <><div className="space-y-2"><label className="block space-y-1 text-xs text-zinc-400">Type<select className={inputClass} value={selectedType} onChange={(e) => setSelectedType(e.target.value)}>{types.map((type) => <option key={type.name} value={type.name}>{type.label}</option>)}</select></label><div className="flex flex-wrap gap-4"><button type="button" className="text-xs font-medium text-indigo-400 hover:text-indigo-300" onClick={() => setAddingType((current) => !current)}>{addingType ? 'Cancel' : '+ Add type'}</button>{selectedType && <button type="button" className="text-xs font-medium text-indigo-400 hover:text-indigo-300" onClick={() => setAddingField((current) => !current)}>{addingField ? 'Cancel' : '+ Add field to this type'}</button>}</div>{addingType && <div className="flex gap-2"><input autoFocus value={newTypeLabel} onChange={(event) => setNewTypeLabel(event.target.value)} placeholder="For example: Football formation" className={inputClass} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void createType() } }} /><button type="button" className={buttonClass} onClick={() => void createType()}>Add type</button></div>}{addingField && <form onSubmit={createField} className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:grid-cols-2"><p className="text-sm font-medium text-zinc-200 sm:col-span-2">New field for {types.find((type) => type.name === selectedType)?.label}</p><label className="space-y-1 text-xs text-zinc-400">Field name<input required autoFocus name="field_label" value={fieldLabel} onChange={(event) => setFieldLabel(event.target.value)} placeholder="e.g. Caliber" className={inputClass} /><span className="block text-zinc-600">A short name; its key is generated automatically.</span></label><label className="space-y-1 text-xs text-zinc-400">Data type<select className={inputClass} value={fieldType} onChange={(event) => setFieldType(event.target.value)}><option value="string">Short text</option><option value="text">Long text</option><option value="integer">Whole number</option><option value="number">Decimal number</option><option value="boolean">Yes / no</option><option value="date">Date</option><option value="file_path">File path</option><option value="enum">Choice list</option></select></label>{fieldType === 'file_path' && <p className="text-xs text-zinc-500 sm:col-span-2">Stores a path or reference as text. Use Files on a record card to upload an actual attachment.</p>}{fieldType === 'enum' && <label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Options, separated by commas<input required name="field_options" placeholder="e.g. 9mm, .45 ACP, .308" className={inputClass} /></label>}<label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Regex di validazione (opzionale)<input name="field_regex" placeholder="e.g. ^[A-Z]{2}[0-9]{3}[A-Z]{2}$" className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Help text<textarea name="field_description" rows={2} placeholder="Explain what this field means or how to fill it in" className={inputClass} /></label><label className="flex items-center gap-2 text-xs text-zinc-400 sm:col-span-2"><input name="field_required" type="checkbox" className="accent-indigo-500" />Required when adding an item</label><div className="sm:col-span-2"><button className={buttonClass}>Add field</button></div></form>}</div><label className="space-y-1 text-xs text-zinc-400">Title<input required name="title" className={inputClass} /></label>{(types.find((type) => type.name === selectedType)?.properties ?? []).map(renderPropertyInput)}<label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Description<textarea name="description" className={inputClass} rows={2} /></label><label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Notes<textarea name="notes" className={inputClass} rows={2} /></label></>}
        <div className="flex items-center gap-3 sm:col-span-2"><button disabled={loading || saving} className={buttonClass}>{saving ? 'Saving…' : 'Save'}</button>{message && <span className="text-sm text-zinc-400" role="status">{message}</span>}</div>
      </form></>}
    </section>

    <section><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xs font-medium uppercase tracking-widest text-zinc-500">Records</h2><div className="flex flex-wrap items-center gap-3">
      {module === 'places' && <input aria-label="Filter by group" className={`${inputClass} w-auto min-w-36`} value={placeGroupFilter} onChange={(e) => { const v = e.target.value; setPlaceGroupFilter(v); void refresh(filterType, relativesFilter, v) }} placeholder="Filtra gruppo (es. urbex)" />}
      {module === 'events' && <button type="button" onClick={() => { void navigator.clipboard?.writeText(window.location.origin); setMessage('URL base LifeHub copiato per Widget Pixel 11!') }} className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"><DownloadIcon /><span>Copia URL Widget Pixel 11</span></button>}
      {module === 'knowledge' && <select aria-label="Filter by type" className={`${inputClass} w-auto min-w-36`} value={filterType} onChange={(event) => { const value = event.target.value; setFilterType(value); void refresh(value) }}><option value="">All types</option>{types.map((type) => <option key={type.name} value={type.name}>{type.label}</option>)}</select>}<button type="button" className={buttonClass} onClick={() => setFiltersOpen((value) => !value)}>{filtersOpen ? 'Hide filters' : `Filter & sort${filterRules.length ? ` · ${filterRules.length}` : ''}`}</button><span className="text-xs text-zinc-600">{visibleRows.length} / {rows.length}</span></div></div>
      {filtersOpen && <div className="mb-4 space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4"><div className="flex flex-wrap items-end gap-3"><label className="min-w-40 flex-1 space-y-1 text-xs text-zinc-400">Sort by<select className={inputClass} value={sortField} onChange={(event) => setSortField(event.target.value)}>{filterFields.map((field) => <option key={field.key} value={field.key}>{field.label}</option>)}</select></label><label className="space-y-1 text-xs text-zinc-400">Order<select className={inputClass} value={sortDirection} onChange={(event) => setSortDirection(event.target.value as 'asc' | 'desc')}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label><button type="button" className={buttonClass} onClick={() => { setFilterRules((current) => [...current, { id: nextFilterId, field: filterFields[0]?.key ?? 'title', operator: 'contains', value: '' }]); setNextFilterId((value) => value + 1) }}>+ Add condition</button><button type="button" className="text-xs text-zinc-400 hover:text-zinc-100" onClick={() => setFilterRules([])}>Clear filters</button></div>{filterRules.map((rule) => <div key={rule.id} className="grid gap-2 sm:grid-cols-[1fr_0.8fr_1fr_auto]"><select aria-label="Filter field" className={inputClass} value={rule.field} onChange={(event) => setFilterRules((current) => current.map((item) => item.id === rule.id ? { ...item, field: event.target.value } : item))}>{filterFields.map((field) => <option key={field.key} value={field.key}>{field.label}</option>)}</select><select aria-label="Filter comparison" className={inputClass} value={rule.operator} onChange={(event) => setFilterRules((current) => current.map((item) => item.id === rule.id ? { ...item, operator: event.target.value as FilterRule['operator'] } : item))}><option value="contains">Contains</option><option value="is">Is</option><option value="is_not">Is not</option><option value="empty">Is empty</option><option value="not_empty">Is not empty</option></select><input aria-label="Filter value" className={inputClass} value={rule.value} disabled={rule.operator === 'empty' || rule.operator === 'not_empty'} onChange={(event) => setFilterRules((current) => current.map((item) => item.id === rule.id ? { ...item, value: event.target.value } : item))} placeholder="Value" /><button type="button" aria-label="Remove condition" className="px-2 text-zinc-500 hover:text-rose-400" onClick={() => setFilterRules((current) => current.filter((item) => item.id !== rule.id))}>×</button></div>)}{filterRules.length > 1 && <p className="text-xs text-zinc-600">All conditions must match.</p>}</div>}
      {loading ? <p className="text-sm text-zinc-500">Loading…</p> : visibleRows.length === 0 ? <WorldEmptyState message="Nessun record trovato." actionLabel="+ Aggiungi" onAction={() => setShowAddForm(true)} /> : <div className="grid gap-3 md:grid-cols-2">{visibleRows.map((row) => {
        const rid = String(row.id)
        const isExpanded = expandedId === rid
        const summaryLine = row.starts_at ? new Date(String(row.starts_at)).toLocaleString() : row.address ? String(row.address) : row.entity_type ? (types.find((type) => type.name === String(row.entity_type))?.label ?? String(row.entity_type)) : ''
        return (
          <article key={rid} data-record={rid} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 transition hover:border-zinc-700">
            <button type="button" onClick={() => setExpandedId(isExpanded ? null : rid)} className="flex w-full items-start justify-between gap-3 text-left">
              <div className="min-w-0">
                <h3 className="truncate font-medium text-zinc-100">{String(row.title ?? row.display_name ?? row.name ?? 'Record')}</h3>
                <p className="mt-0.5 truncate text-xs text-zinc-500">{summaryLine}{row.group_name ? ` · ${String(row.group_name)}` : ''}</p>
              </div>
              <span className="shrink-0 text-xs text-indigo-400">{isExpanded ? 'Chiudi' : 'Dettagli'}</span>
            </button>
            {isExpanded && (
              <div className="mt-3 border-t border-zinc-800/80 pt-3">
                {Boolean(row.group_name) && <span className="mb-1 inline-block rounded-full border border-indigo-700/50 bg-indigo-950/40 px-2 py-0.5 text-[11px] text-indigo-300">{String(row.group_name)}</span>}
                {Boolean(row.description) && <p className="mt-1 text-sm text-zinc-400">{String(row.description)}</p>}
                {Boolean(row.notes) && <p className="mt-1 text-sm text-zinc-400">{String(row.notes)}</p>}
                {Boolean(row.home_place) && <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400"><HomeIcon /><span>Abitazione: {(row.home_place as { name: string }).name}</span></p>}
                {Boolean(row.work_place) && <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400"><BriefcaseIcon /><span>Lavoro: {(row.work_place as { name: string }).name}</span></p>}
                {Object.entries((row.properties as Record<string, unknown> | undefined) ?? {}).map(([key, value]) => <p key={key} className="mt-1 text-xs text-zinc-500">{(module === 'knowledge' ? types.flatMap((type) => type.properties) : domainFields).find((field) => field.name === key)?.label ?? key}: {String(value)}</p>)}
                <TranslateButton row={row} />
                {module !== 'buildings' && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-zinc-800/60 pt-2">
                    <button type="button" onClick={() => startEdit(row)} className="rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-200 hover:border-indigo-500">Modifica</button>
                    {confirmDeleteId === rid ? (
                      <>
                        <button type="button" onClick={() => void deleteRecord(rid)} className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-500">Conferma elimina</button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)} className="text-xs text-zinc-400 hover:text-zinc-100">Annulla</button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setConfirmDeleteId(rid)} className="rounded-lg border border-rose-900/60 px-2.5 py-1 text-xs text-rose-400 hover:bg-rose-950/30">Elimina</button>
                    )}
                  </div>
                )}
                {module === 'events' && <EventExtras event={row} people={peopleList} onUpdated={() => void refresh()} />}
                <EntityAttachments entityId={rid} />
                <EntityLinksPanel entityId={rid} entityKind={module === 'people' ? 'person' : module === 'places' ? 'place' : module === 'events' ? 'event' : 'knowledge'} />
              </div>
            )}
          </article>
        )
      })}</div>}</section>
  </div>
}
