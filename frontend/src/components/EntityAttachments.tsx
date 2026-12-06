import { ChangeEvent, useEffect, useRef, useState } from 'react'
import { api } from '../core/api'

type Attachment = { id: string; filename: string; mime_type: string | null; size_bytes: number }
const control = 'rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 hover:border-zinc-500 disabled:opacity-50'

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function EntityAttachments({ entityId }: { entityId: string }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Attachment[]>([])
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const urls = useRef<string[]>([])
  const fileInput = useRef<HTMLInputElement>(null)

  async function load() {
    setLoading(true)
    setMessage('')
    try {
      const files = await api.get<Attachment[]>(`/entities/${entityId}/files`)
      setItems(files)
      urls.current.forEach((url) => URL.revokeObjectURL(url))
      urls.current = []
      const imageFiles = files.filter((file) => file.mime_type?.startsWith('image/'))
      const imageResults = await Promise.all(imageFiles.map(async (file) => {
        try {
          const url = URL.createObjectURL(await api.download(`/files/${file.id}`))
          urls.current.push(url)
          return [file.id, url] as const
        } catch { return [file.id, ''] as const }
      }))
      setPreviews(Object.fromEntries(imageResults.filter(([, url]) => Boolean(url))))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load attachments')
    } finally { setLoading(false) }
  }

  useEffect(() => { if (open) void load() }, [open, entityId])
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), [])

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setBusy(true); setMessage('')
    try {
      const form = new FormData()
      form.append('upload', file)
      await api.upload<Attachment>(`/entities/${entityId}/files`, form)
      setOpen(true)
      await load()
      setMessage('Attachment added.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not upload this file') }
    finally { setBusy(false); event.target.value = '' }
  }

  async function remove(file: Attachment) {
    if (!window.confirm(`Remove “${file.filename}” from this record?`)) return
    setBusy(true); setMessage('')
    try {
      await api.delete(`/entities/${entityId}/files/${file.id}`)
      await load()
      setMessage('Attachment removed.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not remove this file') }
    finally { setBusy(false) }
  }

  async function saveCopy(file: Attachment) {
    try {
      const blob = await api.download(`/files/${file.id}`)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url; link.download = file.filename; link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not download this file') }
  }

  return <section className="mt-4 border-t border-zinc-800 pt-3">
    <div className="flex items-center justify-between gap-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-zinc-100">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9 12.5 6.4-6.4a3.2 3.2 0 0 1 4.5 4.5l-8.5 8.5a5 5 0 0 1-7.1-7.1l8.5-8.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>
        {open ? 'Hide files' : `Files${items.length > 0 ? ` · ${items.length}` : ''}`}
      </button>
      <input ref={fileInput} type="file" className="hidden" onChange={(event) => void upload(event)} />
      <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className={control}>{busy ? 'Working…' : '+ Add file'}</button>
    </div>
    {open && <div className="mt-3 space-y-3">
      <p className="text-[11px] text-zinc-600">Photos, PDFs, videos, and other files · up to 25 MB each.</p>
      {loading ? <p className="text-xs text-zinc-500">Loading attachments…</p> : items.length === 0 ? <p className="rounded-lg border border-dashed border-zinc-800 px-3 py-4 text-center text-xs text-zinc-600">No files attached yet.</p> : <div className="grid gap-2 sm:grid-cols-2">{items.map((file) => <div key={file.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950/50 p-2.5">
        {previews[file.id] ? <img src={previews[file.id]} alt={file.filename} className="h-14 w-14 shrink-0 rounded-lg bg-zinc-900 object-cover" /> : <div aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-[10px] font-semibold uppercase text-indigo-300">{file.mime_type?.includes('pdf') ? 'PDF' : file.mime_type?.split('/')[0] ?? 'FILE'}</div>}
        <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium text-zinc-200" title={file.filename}>{file.filename}</p><p className="mt-1 text-[10px] text-zinc-600">{file.mime_type || 'Unknown format'} · {formatBytes(file.size_bytes)}</p><div className="mt-2 flex gap-3"><button type="button" onClick={() => void saveCopy(file)} className="text-[10px] text-indigo-400 hover:text-indigo-300">Download</button><button type="button" disabled={busy} onClick={() => void remove(file)} className="text-[10px] text-rose-400 hover:text-rose-300">Remove</button></div></div>
      </div>)}</div>}
      {message && <p role="status" className="text-xs text-zinc-400">{message}</p>}
    </div>}
  </section>
}
