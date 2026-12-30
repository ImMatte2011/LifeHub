import { useState } from 'react'
import { api } from '../core/api'

export type EditableField = {
  name: string
  label: string
  data_type: string
  required: boolean
  description?: string | null
  enum_values?: string[] | null
  validation_regex?: string | null
}

type CheckResult = {
  valid: boolean
  checked_count: number
  invalid_records: { id: string; title: string; value: unknown; error: string }[]
  updated: boolean
}

export default function FieldEditorModal({
  endpoint,
  field,
  onClose,
  onSaved,
}: {
  endpoint: string
  field: EditableField
  onClose: () => void
  onSaved: () => void
}) {
  const [label, setLabel] = useState(field.label)
  const [dataType, setDataType] = useState(field.data_type)
  const [regex, setRegex] = useState(field.validation_regex || '')
  const [required, setRequired] = useState(field.required)
  const [description, setDescription] = useState(field.description || '')
  const [enumOptions, setEnumOptions] = useState((field.enum_values || []).join(', '))
  const [check, setCheck] = useState<CheckResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function buildPayload(dryRun: boolean, force = false) {
    return {
      label,
      data_type: dataType,
      validation_regex: regex.trim(),
      required,
      description: description.trim() || null,
      enum_values: dataType === 'enum' ? enumOptions.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
      dry_run: dryRun,
      force,
    }
  }

  async function verifyAndSave(force = false) {
    setBusy(true)
    setError('')
    try {
      const res = await api.patch<CheckResult>(endpoint, buildPayload(false, force))
      setCheck(res)
      if (res.updated) {
        onSaved()
        onClose()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore aggiornamento campo')
    } finally {
      setBusy(false)
    }
  }

  async function dryRun() {
    setBusy(true)
    setError('')
    try {
      setCheck(await api.patch<CheckResult>(endpoint, buildPayload(true, false)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore verifica dati')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-zinc-100">Modifica campo: {field.label}</h3>
          <button type="button" onClick={onClose} className="text-zinc-500 hover:text-zinc-100">×</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-zinc-400">
            Etichetta
            <input value={label} onChange={(e) => setLabel(e.target.value)} className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100" />
          </label>
          <label className="space-y-1 text-xs text-zinc-400">
            Data type
            <select value={dataType} onChange={(e) => setDataType(e.target.value)} className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100">
              <option value="string">Short text</option>
              <option value="text">Long text</option>
              <option value="integer">Whole number</option>
              <option value="number">Decimal number</option>
              <option value="boolean">Yes / no</option>
              <option value="date">Date</option>
              <option value="file_path">File path</option>
              <option value="enum">Choice list</option>
            </select>
          </label>
          <label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">
            Regex di validazione (opzionale)
            <input value={regex} onChange={(e) => setRegex(e.target.value)} placeholder="es. ^[A-Z]{2}[0-9]{3}[A-Z]{2}$" className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100" />
          </label>
          {dataType === 'enum' && (
            <label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">
              Opzioni (separate da virgola)
              <input value={enumOptions} onChange={(e) => setEnumOptions(e.target.value)} className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100" />
            </label>
          )}
          <label className="space-y-1 text-xs text-zinc-400 sm:col-span-2">
            Descrizione / Help text
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100" />
          </label>
          <label className="flex items-center gap-2 text-xs text-zinc-400 sm:col-span-2">
            <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} className="accent-indigo-500" />
            Obbligatorio
          </label>
        </div>

        {error && <p className="text-xs text-rose-400">{error}</p>}

        {check && (
          <div className={`rounded-xl border p-3 text-xs ${check.valid ? 'border-emerald-800 bg-emerald-950/30 text-emerald-300' : 'border-amber-800 bg-amber-950/30 text-amber-200'}`}>
            <p>Verificati {check.checked_count} record esistenti: {check.invalid_records.length} non conformi.</p>
            {check.invalid_records.length > 0 && (
              <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-amber-300">
                {check.invalid_records.map((r) => (
                  <li key={r.id}>• <strong>{r.title}</strong>: valore <code>{String(r.value)}</code> ({r.error})</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => void dryRun()} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:bg-zinc-900">
            Verifica dati esistenti
          </button>
          {check && check.invalid_records.length > 0 && (
            <button type="button" disabled={busy} onClick={() => void verifyAndSave(true)} className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white hover:bg-amber-500">
              Forza salvataggio comunque
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => void verifyAndSave(false)} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500">
            Salva modifiche
          </button>
        </div>
      </div>
    </div>
  )
}
