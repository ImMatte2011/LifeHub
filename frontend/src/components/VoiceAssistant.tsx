import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from '../core/api'
import { MicIcon } from './Icons'

type VoiceResult = {
  action: 'navigate' | 'search' | 'prefill'
  target: string
  fields: Record<string, string>
  reply: string
  source?: string
}

export default function VoiceAssistant() {
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) window.dispatchEvent(new CustomEvent('lifehub-close-overlays', { detail: { source: 'voice' } }))
  }, [open])

  useEffect(() => {
    const onClose = (e: Event) => {
      if ((e as CustomEvent<{ source?: string }>).detail?.source !== 'voice') setOpen(false)
    }
    window.addEventListener('lifehub-close-overlays', onClose)
    return () => window.removeEventListener('lifehub-close-overlays', onClose)
  }, [])

  async function runCommand(text: string) {
    if (!text.trim()) return
    setBusy(true)
    setStatus('Elaborazione…')
    try {
      const currentModule = location.pathname.startsWith('/modules/') ? location.pathname.split('/')[2] : null
      const res = await api.post<VoiceResult>('/ai/voice-command', { transcript: text, current_module: currentModule })
      setStatus(res.reply)
      if (res.action === 'navigate' && res.target) {
        navigate(res.target)
      } else if (res.action === 'search' && res.target) {
        navigate('/')
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('lifehub-voice-search', { detail: { query: res.target } }))
        }, 100)
      } else if (res.action === 'prefill' && res.target) {
        const [mod, subType] = res.target.split(':')
        navigate(`/modules/${mod}`)
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('lifehub-voice-prefill', { detail: { module: mod, entityType: subType, fields: res.fields || {} } }))
        }, 150)
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Errore comando vocale')
    } finally {
      setBusy(false)
    }
  }

  function startListening() {
    const SpeechRec = (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition
    if (!SpeechRec) {
      setStatus('Riconoscimento vocale non supportato in questo browser. Scrivi il comando qui sotto.')
      return
    }
    const recognition = new SpeechRec()
    recognition.lang = 'it-IT'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    setListening(true)
    setStatus('In ascolto…')
    recognition.onresult = (event: any) => {
      const spoken = String(event.results?.[0]?.[0]?.transcript || '')
      setTranscript(spoken)
      setListening(false)
      void runCommand(spoken)
    }
    recognition.onerror = () => {
      setListening(false)
      setStatus('Errore microfono o permesso negato.')
    }
    recognition.onend = () => setListening(false)
    recognition.start()
  }

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2">
      {open && (
        <div className="animate-zoom-in w-80 rounded-2xl border border-zinc-700 bg-zinc-950 p-4 shadow-2xl shadow-black/60">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">Assistente Vocale AI</p>
            <button type="button" onClick={() => setOpen(false)} className="text-zinc-500 hover:text-zinc-100">×</button>
          </div>
          <p className="mt-1 text-xs text-zinc-500">Es: "Apri persone", "Aggiungi persona Marco Rossi", "Cerca bollo"</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={startListening}
              disabled={listening || busy}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-medium text-white ${listening ? 'bg-rose-600 animate-pulse' : 'bg-indigo-600 hover:bg-indigo-500'}`}
            >
              {listening ? 'Sto ascoltando…' : 'Parla ora'}
            </button>
          </div>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void runCommand(transcript)
            }}
          >
            <input
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Oppure scrivi comando…"
              className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100"
            />
            <button disabled={busy} className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700">Vai</button>
          </form>
          {status && <p className="mt-2 text-xs text-zinc-300">{status}</p>}
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Assistente Vocale AI (Locale)"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600 text-lg text-white shadow-lg shadow-indigo-950/60 hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400"
      >
        <MicIcon size={20} />
      </button>
    </div>
  )
}
