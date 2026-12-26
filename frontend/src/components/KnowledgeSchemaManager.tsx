import { FormEvent, useEffect, useState } from 'react'
import { api } from '../core/api'
import FieldEditorModal, { EditableField } from './FieldEditorModal'

type Field = EditableField
type KnowledgeType = { name: string; label: string; properties: Field[] }
const input = 'w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none'
const button = 'rounded-lg bg-zinc-800 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-700'

function keyFromLabel(label: string) {
  const key = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return /^[a-z]/.test(key) ? key : `type_${key}`
}

export default function KnowledgeSchemaManager() {
  const [types, setTypes] = useState<KnowledgeType[]>([])
  const [typeLabel, setTypeLabel] = useState('')
  const [addingType, setAddingType] = useState(false)
  const [fieldFor, setFieldFor] = useState<string | null>(null)
  const [fieldType, setFieldType] = useState('string')
  const [editingField, setEditingField] = useState<{ typeName: string; field: Field } | null>(null)
  const [message, setMessage] = useState('')

  async function load() {
    try { setTypes(await api.get<KnowledgeType[]>('/knowledge/types')) }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load types') }
  }
  useEffect(() => { void load() }, [])

  async function addType() {
    const label = typeLabel.trim()
    if (!keyFromLabel(label)) return setMessage('Enter a type name.')
    try {
      const created = await api.post<KnowledgeType>('/knowledge/types', { name: keyFromLabel(label), label })
      await load(); window.dispatchEvent(new Event('lifehub-knowledge-types-change')); setTypeLabel(''); setAddingType(false); setMessage(`Type “${created.label}” added`)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not add type') }
  }

  async function addField(typeName: string, event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const label = String(form.get('label') || '').trim()
    const enumValues = fieldType === 'enum' ? String(form.get('options') || '').split(',').map((item) => item.trim()).filter(Boolean) : undefined
    try {
      await api.post(`/knowledge/types/${typeName}/fields`, { name: keyFromLabel(label), label, data_type: fieldType, required: form.get('required') === 'on', description: String(form.get('description') || '').trim() || null, enum_values: enumValues, validation_regex: String(form.get('validation_regex') || '').trim() || null })
      await load(); window.dispatchEvent(new Event('lifehub-knowledge-types-change')); setFieldFor(null); setFieldType('string'); setMessage(`Field “${label}” added`)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not add field') }
  }

  return <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7">
    <div><h2 className="text-lg font-medium text-zinc-100">Knowledge types</h2><p className="mt-1 text-sm text-zinc-500">Knowledge is a LifeHub module backed by the PostgreSQL <code>knowledge</code> schema. Add types here; each type has its own fields.</p></div>
    <div className="flex flex-wrap gap-2"><button type="button" className={button} onClick={() => setAddingType((value) => !value)}>+ Add type</button>{addingType && <><input autoFocus className={`${input} min-w-52 flex-1`} value={typeLabel} onChange={(event) => setTypeLabel(event.target.value)} placeholder="e.g. Football formation" onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void addType() } }} /><button type="button" className={button} onClick={() => void addType()}>Create type</button></>}</div>
    <div className="grid gap-3 sm:grid-cols-2">{types.map((type) => <article key={type.name} className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-4"><div className="flex items-start justify-between gap-2"><div><h3 className="font-medium text-zinc-100">{type.label}</h3><p className="text-xs text-zinc-600">Type · {type.name}</p></div><button type="button" className="shrink-0 text-xs text-indigo-400 hover:text-indigo-300" onClick={() => setFieldFor((current) => current === type.name ? null : type.name)}>+ Add field to this type</button></div>{type.properties.length > 0 && <div className="flex flex-wrap gap-2">{type.properties.map((field) => <button type="button" key={field.name} onClick={() => setEditingField({ typeName: type.name, field })} title={field.description || 'Clicca per modificare tipo o regex'} className="rounded-full border border-zinc-800 px-3 py-1 text-xs text-zinc-400 hover:border-indigo-500 hover:text-zinc-200">{field.label}{field.required ? ' · required' : ''}{field.validation_regex ? ' · regex' : ''}</button>)}</div>}{fieldFor === type.name && <form onSubmit={(event) => void addField(type.name, event)} className="grid gap-3 border-t border-zinc-800 pt-3"><label className="space-y-1 text-xs text-zinc-400">Field name<input required autoFocus name="label" className={input} placeholder="e.g. Formation" /></label><label className="space-y-1 text-xs text-zinc-400">Data type<select className={input} value={fieldType} onChange={(event) => setFieldType(event.target.value)}><option value="string">Short text</option><option value="text">Long text</option><option value="integer">Whole number</option><option value="number">Decimal number</option><option value="boolean">Yes / no</option><option value="date">Date</option><option value="file_path">File path</option><option value="enum">Choice list</option></select></label>{fieldType === 'file_path' && <p className="text-xs text-zinc-500">Stores a path or reference as text. Use Files on a record card to upload an actual attachment.</p>}{fieldType === 'enum' && <label className="space-y-1 text-xs text-zinc-400">Options separated by commas<input required name="options" className={input} placeholder="e.g. 4-4-2, 4-3-3" /></label>}<label className="space-y-1 text-xs text-zinc-400">Regex (opzionale)<input name="validation_regex" className={input} placeholder="e.g. ^[A-Z]{2}[0-9]{3}[A-Z]{2}$" /></label><label className="space-y-1 text-xs text-zinc-400">Help text<textarea name="description" rows={2} className={input} placeholder="Explain what to enter in this field" /></label><label className="flex items-center gap-2 text-xs text-zinc-400"><input name="required" type="checkbox" className="accent-indigo-500" />Required when adding an item</label><button className={button}>Create field</button></form>}</article>)}</div>
    {editingField && <FieldEditorModal endpoint={`/knowledge/types/${editingField.typeName}/fields/${editingField.field.name}`} field={editingField.field} onClose={() => setEditingField(null)} onSaved={() => { void load(); window.dispatchEvent(new Event('lifehub-knowledge-types-change')) }} />}
    {message && <p className="text-sm text-zinc-400" role="status">{message}</p>}
  </section>
}
