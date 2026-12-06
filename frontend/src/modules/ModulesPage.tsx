import { FormEvent, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../core/api'
import MapView from './MapView'
import KnowledgeSchemaManager from '../components/KnowledgeSchemaManager'
import EntityAttachments from '../components/EntityAttachments'

type Row = Record<string, unknown>
type Definition = { name: string; label: string; data_type: string; required: boolean; description?: string | null; enum_values?: string[] | null }
type KnowledgeType = { name: string; label: string; properties: Definition[] }
type FilterRule = { id: number; field: string; operator: 'contains' | 'is' | 'is_not' | 'empty' | 'not_empty'; value: string }

const inputClass = 'w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none'
const buttonClass = 'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50'

export default function ModulesPage() {
  const { module = '' } = useParams()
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

  async function refresh(typeFilter = filterType) {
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
        setRows(await api.get<Row[]>(`${endpoint}${query ? `?q=${encodeURIComponent(query)}` : ''}`))
        if (module === 'places') setExtensions(await api.get<Row[]>('/core/extensions'))
      }
      setMessage('')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load data') }
    finally { setLoading(false) }
  }

  useEffect(() => { void refresh() }, [module])
  useEffect(() => { setSortField(module === 'people' ? 'display_name' : module === 'places' || module === 'buildings' ? 'name' : module === 'events' ? 'starts_at' : 'title') }, [module])
  useEffect(() => {
    const syncTypes = () => { if (module === 'knowledge') void refresh() }
    window.addEventListener('lifehub-knowledge-types-change', syncTypes)
    return () => window.removeEventListener('lifehub-knowledge-types-change', syncTypes)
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
      const field = { name, label, data_type: fieldType, required: data.get('field_required') === 'on', description: String(data.get('field_description') || '').trim() || null, enum_values: enumValues }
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
    const data = new FormData(event.currentTarget)
    const activeFields = module === 'knowledge' ? (types.find((item) => item.name === selectedType)?.properties ?? []) : domainFields
    const properties = Object.fromEntries(activeFields.map((property) => {
      const raw = data.get(`property:${property.name}`)
      if (raw === null || raw === '') return [property.name, null]
      const value = String(raw)
      return [property.name, property.data_type === 'integer' ? Number.parseInt(value, 10) : property.data_type === 'number' ? Number(value) : property.data_type === 'boolean' ? value === 'true' : value]
    }).filter(([, value]) => value !== null))
    try {
      if (module === 'people') await api.post('/people', { display_name: data.get('display_name'), first_name: data.get('first_name') || null, last_name: data.get('last_name') || null, notes: data.get('notes') || null, properties })
      if (module === 'places') await api.post('/places', { name: data.get('name'), description: data.get('description') || null, address: data.get('address') || null, latitude: latitude ? Number(latitude) : null, longitude: longitude ? Number(longitude) : null, properties })
      if (module === 'events') await api.post('/events', { title: data.get('title'), description: data.get('description') || null, starts_at: new Date(String(data.get('starts_at'))).toISOString(), ends_at: data.get('ends_at') ? new Date(String(data.get('ends_at'))).toISOString() : null, properties })
      if (module === 'buildings') await api.post('/buildings', { name: data.get('name'), address: data.get('address') || null, properties })
      if (module === 'knowledge') {
        await api.post('/knowledge', { entity_type: selectedType, title: data.get('title'), description: data.get('description') || null, notes: data.get('notes') || null, properties })
      }
      event.currentTarget.reset()
      if (module === 'places') {
        setLatitude('')
        setLongitude('')
      }
      setMessage('Saved')
      await refresh()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save') }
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
  function renderPropertyInput(property: Definition) {
    const common = { name: `property:${property.name}`, required: property.required, className: inputClass }
    return <label key={property.name} className="space-y-1 text-xs text-zinc-400">{property.label}{property.required && <span className="text-rose-400"> *</span>}{property.data_type === 'enum' ? <select {...common}><option value="">Select…</option>{property.enum_values?.map((value) => <option key={value}>{value}</option>)}</select> : property.data_type === 'boolean' ? <select {...common}><option value="">Select…</option><option value="true">Yes</option><option value="false">No</option></select> : property.data_type === 'text' ? <textarea {...common} rows={2} /> : <input {...common} type={property.data_type === 'integer' || property.data_type === 'number' ? 'number' : property.data_type === 'date' ? 'date' : 'text'} step={property.data_type === 'number' ? 'any' : undefined} placeholder={property.data_type === 'file_path' ? 'e.g. Documents/photo.jpg' : undefined} />}{property.description && <span className="block text-zinc-500">{property.description}</span>}{property.data_type === 'file_path' && <span className="block text-zinc-500">Stores a path as text. Use Files on a record card to upload an actual attachment.</span>}</label>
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
    {module === 'knowledge' && <KnowledgeSchemaManager />}
    {module !== 'knowledge' && <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-medium">{title} fields</h2><p className="mt-1 text-sm text-zinc-500">Add fields to this module schema. New fields appear when adding records and in filters.</p></div><button type="button" className={buttonClass} onClick={() => setAddingField((value) => !value)}>{addingField ? 'Cancel' : '+ Add field to this schema'}</button></div>{domainFields.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{domainFields.map((field) => <span key={field.name} title={field.description || undefined} className="rounded-full border border-zinc-800 px-3 py-1 text-xs text-zinc-400">{field.label}{field.required ? ' · required' : ''}</span>)}</div>}{addingField && <form onSubmit={createField} className="mt-4 grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:grid-cols-2"><label className="space-y-1 text-xs text-zinc-400">Field name<input required autoFocus name="field_label" value={fieldLabel} onChange={(event) => setFieldLabel(event.target.value)} placeholder="e.g. Phone number" className={inputClass} /><span className="block text-zinc-600">A short name; its key is generated automatically.</span></label><label className="space-y-1 text-xs text-zinc-400">Data type<select className={inputClass} value={fieldType} onChange={(event) => setFieldType(event.target.value)}><option value="string">Short text</option><option value="text">Long text</option><option value="integer">Whole number</option><option value="number">Decimal number</option><option value="boolean">Yes / no</option><option value="date">Date</option><option value="file_path">File path</option><option value="enum">Choice list</option></select></label>{fieldType === 'file_path' && <p className="text-xs text-zinc-500 sm:col-span-2">Stores a path or reference as text. Use Files on a record card to upload an actual attachment.</p>}{fieldType === 'enum' && <label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Options, separated by commas<input required name="field_options" placeholder="e.g. family, friend, colleague" className={inputClass} /></label>}<label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Help text<textarea name="field_description" rows={2} placeholder="Explain what this field means or how to fill it in" className={inputClass} /></label><label className="flex items-center gap-2 text-xs text-zinc-400 sm:col-span-2"><input name="field_required" type="checkbox" className="accent-indigo-500" />Required when adding an item</label><div className="sm:col-span-2"><button className={buttonClass}>Add field</button></div></form>}</section>}

    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7">
      <h2 className="mb-5 text-lg font-medium">Add {module === 'knowledge' ? 'an item' : module === 'events' ? 'an event' : module === 'places' ? 'a place' : module === 'buildings' ? 'a building' : 'a person'}</h2>
      <p className="mb-4 text-xs text-zinc-500">To attach a photo or file, save the item first. Then use <span className="font-medium text-zinc-300">+ Add file</span> on its card in Records below.</p>
      <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
        {module === 'people' && <><label className="space-y-1 text-xs text-zinc-400">Display name<input required name="display_name" className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400">First name<input name="first_name" className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400">Last name<input name="last_name" className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Notes<textarea name="notes" className={inputClass} rows={2} /></label></>}
        {(module === 'places' || module === 'buildings') && <><label className="space-y-1 text-xs text-zinc-400">Name<input required name="name" className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400">Address<input name="address" className={inputClass} /></label>{module === 'places' && <><label className="space-y-1 text-xs text-zinc-400">Latitude<input name="latitude" type="number" step="any" value={latitude} onChange={(event) => setLatitude(event.target.value)} className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400">Longitude<input name="longitude" type="number" step="any" value={longitude} onChange={(event) => setLongitude(event.target.value)} className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Description<textarea name="description" className={inputClass} rows={2} /></label></>}</>}
        {module === 'events' && <><label className="space-y-1 text-xs text-zinc-400">Title<input required name="title" className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400">Starts<input required name="starts_at" type="datetime-local" className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400">Ends<input name="ends_at" type="datetime-local" className={inputClass} /></label><label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Description<textarea name="description" className={inputClass} rows={2} /></label></>}
        {module !== 'knowledge' && domainFields.map(renderPropertyInput)}
        {module === 'knowledge' && <><div className="space-y-2"><label className="block space-y-1 text-xs text-zinc-400">Type<select className={inputClass} value={selectedType} onChange={(e) => setSelectedType(e.target.value)}>{types.map((type) => <option key={type.name} value={type.name}>{type.label}</option>)}</select></label><div className="flex flex-wrap gap-4"><button type="button" className="text-xs font-medium text-indigo-400 hover:text-indigo-300" onClick={() => setAddingType((current) => !current)}>{addingType ? 'Cancel' : '+ Add type'}</button>{selectedType && <button type="button" className="text-xs font-medium text-indigo-400 hover:text-indigo-300" onClick={() => setAddingField((current) => !current)}>{addingField ? 'Cancel' : '+ Add field to this type'}</button>}</div>{addingType && <div className="flex gap-2"><input autoFocus value={newTypeLabel} onChange={(event) => setNewTypeLabel(event.target.value)} placeholder="For example: Football formation" className={inputClass} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void createType() } }} /><button type="button" className={buttonClass} onClick={() => void createType()}>Add type</button></div>}{addingField && <form onSubmit={createField} className="grid gap-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 sm:grid-cols-2"><p className="text-sm font-medium text-zinc-200 sm:col-span-2">New field for {types.find((type) => type.name === selectedType)?.label}</p><label className="space-y-1 text-xs text-zinc-400">Field name<input required autoFocus name="field_label" value={fieldLabel} onChange={(event) => setFieldLabel(event.target.value)} placeholder="e.g. Caliber" className={inputClass} /><span className="block text-zinc-600">A short name; its key is generated automatically.</span></label><label className="space-y-1 text-xs text-zinc-400">Data type<select className={inputClass} value={fieldType} onChange={(event) => setFieldType(event.target.value)}><option value="string">Short text</option><option value="text">Long text</option><option value="integer">Whole number</option><option value="number">Decimal number</option><option value="boolean">Yes / no</option><option value="date">Date</option><option value="file_path">File path</option><option value="enum">Choice list</option></select></label>{fieldType === 'file_path' && <p className="text-xs text-zinc-500 sm:col-span-2">Stores a path or reference as text. Use Files on a record card to upload an actual attachment.</p>}{fieldType === 'enum' && <label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Options, separated by commas<input required name="field_options" placeholder="e.g. 9mm, .45 ACP, .308" className={inputClass} /></label>}<label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Help text<textarea name="field_description" rows={2} placeholder="Explain what this field means or how to fill it in" className={inputClass} /></label><label className="flex items-center gap-2 text-xs text-zinc-400 sm:col-span-2"><input name="field_required" type="checkbox" className="accent-indigo-500" />Required when adding an item</label><div className="sm:col-span-2"><button className={buttonClass}>Add field</button></div></form>}</div><label className="space-y-1 text-xs text-zinc-400">Title<input required name="title" className={inputClass} /></label>{types.find((type) => type.name === selectedType)?.properties.map((property) => <label key={property.name} className="space-y-1 text-xs text-zinc-400">{property.label}{property.required && <span className="text-rose-400"> *</span>}{property.data_type === 'enum' ? <select required={property.required} name={`property:${property.name}`} className={inputClass}><option value="">Select…</option>{property.enum_values?.map((value) => <option key={value}>{value}</option>)}</select> : property.data_type === 'boolean' ? <select required={property.required} name={`property:${property.name}`} className={inputClass}><option value="">Select…</option><option value="true">Yes</option><option value="false">No</option></select> : property.data_type === 'text' ? <textarea required={property.required} name={`property:${property.name}`} className={inputClass} rows={2} /> : <input required={property.required} name={`property:${property.name}`} type={property.data_type === 'integer' || property.data_type === 'number' ? 'number' : property.data_type === 'date' ? 'date' : 'text'} step={property.data_type === 'number' ? 'any' : undefined} className={inputClass} />}{property.description && <span className="block text-zinc-500">{property.description}</span>}</label>)}<label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Description<textarea name="description" className={inputClass} rows={2} /></label><label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">Notes<textarea name="notes" className={inputClass} rows={2} /></label></>}
        <div className="flex items-center gap-3 sm:col-span-2"><button disabled={loading} className={buttonClass}>Save</button>{message && <span className="text-sm text-zinc-400" role="status">{message}</span>}</div>
      </form>
    </section>

    <section><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xs font-medium uppercase tracking-widest text-zinc-500">Records</h2><div className="flex items-center gap-3">{module === 'knowledge' && <select aria-label="Filter by type" className={`${inputClass} w-auto min-w-36`} value={filterType} onChange={(event) => { const value = event.target.value; setFilterType(value); void refresh(value) }}><option value="">All types</option>{types.map((type) => <option key={type.name} value={type.name}>{type.label}</option>)}</select>}<button type="button" className={buttonClass} onClick={() => setFiltersOpen((value) => !value)}>{filtersOpen ? 'Hide filters' : `Filter & sort${filterRules.length ? ` · ${filterRules.length}` : ''}`}</button><span className="text-xs text-zinc-600">{visibleRows.length} / {rows.length}</span></div></div>
      {filtersOpen && <div className="mb-4 space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4"><div className="flex flex-wrap items-end gap-3"><label className="min-w-40 flex-1 space-y-1 text-xs text-zinc-400">Sort by<select className={inputClass} value={sortField} onChange={(event) => setSortField(event.target.value)}>{filterFields.map((field) => <option key={field.key} value={field.key}>{field.label}</option>)}</select></label><label className="space-y-1 text-xs text-zinc-400">Order<select className={inputClass} value={sortDirection} onChange={(event) => setSortDirection(event.target.value as 'asc' | 'desc')}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label><button type="button" className={buttonClass} onClick={() => { setFilterRules((current) => [...current, { id: nextFilterId, field: filterFields[0]?.key ?? 'title', operator: 'contains', value: '' }]); setNextFilterId((value) => value + 1) }}>+ Add condition</button><button type="button" className="text-xs text-zinc-400 hover:text-white" onClick={() => setFilterRules([])}>Clear filters</button></div>{filterRules.map((rule) => <div key={rule.id} className="grid gap-2 sm:grid-cols-[1fr_0.8fr_1fr_auto]"><select aria-label="Filter field" className={inputClass} value={rule.field} onChange={(event) => setFilterRules((current) => current.map((item) => item.id === rule.id ? { ...item, field: event.target.value } : item))}>{filterFields.map((field) => <option key={field.key} value={field.key}>{field.label}</option>)}</select><select aria-label="Filter comparison" className={inputClass} value={rule.operator} onChange={(event) => setFilterRules((current) => current.map((item) => item.id === rule.id ? { ...item, operator: event.target.value as FilterRule['operator'] } : item))}><option value="contains">Contains</option><option value="is">Is</option><option value="is_not">Is not</option><option value="empty">Is empty</option><option value="not_empty">Is not empty</option></select><input aria-label="Filter value" className={inputClass} value={rule.value} disabled={rule.operator === 'empty' || rule.operator === 'not_empty'} onChange={(event) => setFilterRules((current) => current.map((item) => item.id === rule.id ? { ...item, value: event.target.value } : item))} placeholder="Value" /><button type="button" aria-label="Remove condition" className="px-2 text-zinc-500 hover:text-rose-400" onClick={() => setFilterRules((current) => current.filter((item) => item.id !== rule.id))}>×</button></div>)}{filterRules.length > 1 && <p className="text-xs text-zinc-600">All conditions must match.</p>}</div>}
      {loading ? <p className="text-sm text-zinc-500">Loading…</p> : visibleRows.length === 0 ? <div className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-sm text-zinc-500">No records match these filters.</div> : <div className="grid gap-3 md:grid-cols-2">{visibleRows.map((row) => <article key={String(row.id)} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4"><h3 className="font-medium text-zinc-100">{String(row.title ?? row.display_name ?? row.name ?? 'Record')}</h3>{Boolean(row.entity_type) && <p className="mt-1 text-xs uppercase tracking-wide text-indigo-400">{types.find((type) => type.name === String(row.entity_type))?.label ?? String(row.entity_type)}</p>}{Boolean(row.description) && <p className="mt-1 text-sm text-zinc-400">{String(row.description)}</p>}{Boolean(row.notes) && <p className="mt-1 text-sm text-zinc-400">{String(row.notes)}</p>}{Object.entries((row.properties as Record<string, unknown> | undefined) ?? {}).map(([key, value]) => <p key={key} className="mt-1 text-xs text-zinc-500">{(module === 'knowledge' ? types.flatMap((type) => type.properties) : domainFields).find((field) => field.name === key)?.label ?? key}: {String(value)}</p>)}<p className="mt-3 text-xs text-zinc-600">{row.starts_at ? new Date(String(row.starts_at)).toLocaleString() : row.address ? String(row.address) : ''}</p><EntityAttachments entityId={String(row.id)} /></article>)}</div>}</section>
  </div>
}
