import { useState } from 'react'
import { api } from '../core/api'
import { GlobeIcon } from './Icons'

export default function TranslateButton({ row }: { row: Record<string, unknown> }) {
  const [lang, setLang] = useState('en')
  const [translated, setTranslated] = useState('')
  const [busy, setBusy] = useState(false)

  async function translate() {
    const parts = [row.title ?? row.display_name ?? row.name, row.description, row.notes].filter(Boolean).map(String)
    if (parts.length === 0) return
    setBusy(true)
    try {
      const res = await api.post<{ translated_text: string }>('/ai/translate', {
        text: parts.join('\n'),
        target_lang: lang,
      })
      setTranslated(res.translated_text)
    } catch (err) {
      setTranslated(err instanceof Error ? err.message : 'Errore traduzione')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-2">
      <div className="flex items-center gap-1.5">
        <select value={lang} onChange={(e) => setLang(e.target.value)} className="rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 text-[11px] text-zinc-400">
          <option value="en">EN</option>
          <option value="it">IT</option>
          <option value="es">ES</option>
          <option value="fr">FR</option>
          <option value="de">DE</option>
        </select>
        <button type="button" disabled={busy} onClick={() => void translate()} className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300">
          <GlobeIcon /><span>{busy ? 'Traduco…' : 'Traduci'}</span>
        </button>
      </div>
      {translated && (
        <p className="mt-1.5 whitespace-pre-wrap rounded-lg border border-indigo-800/40 bg-indigo-950/20 p-2 text-xs text-indigo-200">
          {translated}
        </p>
      )}
    </div>
  )
}
