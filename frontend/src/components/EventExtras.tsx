import { FormEvent, useEffect, useState } from 'react'
import { api } from '../core/api'

type Participant = { person_id: string; display_name: string; role: string | null }
type PersonBrief = { id: string; display_name: string }

function formatRemaining(ms: number) {
  if (ms <= 0) return 'Scaduto / Ora!'
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return `${d}g ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`
}

export default function EventExtras({
  event,
  people,
  onUpdated,
}: {
  event: Record<string, unknown>
  people: PersonBrief[]
  onUpdated: () => void
}) {
  const id = String(event.id)
  const title = String(event.title || '')
  const startsAt = String(event.starts_at || '')
  const endsAt = event.ends_at ? String(event.ends_at) : ''
  const countdownEnabled = Boolean(event.countdown_enabled)
  const alarmAt = event.alarm_at ? String(event.alarm_at) : ''
  const location = String(event.location_text || event.place_address || event.place_name || '')
  const participants = (event.participants as Participant[] | undefined) ?? []

  const [now, setNow] = useState(Date.now())
  const [personId, setPersonId] = useState('')
  const [role, setRole] = useState('Ospite')
  const [alarmFired, setAlarmFired] = useState(false)

  useEffect(() => {
    if (!countdownEnabled && !alarmAt) return
    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (alarmAt && !alarmFired && current >= new Date(alarmAt).getTime() && current - new Date(alarmAt).getTime() < 60_000) {
        setAlarmFired(true)
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(`Sveglia LifeHub: ${title}`, { body: `Evento alle ${new Date(startsAt).toLocaleTimeString()}` })
        }
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [countdownEnabled, alarmAt, alarmFired, title, startsAt])

  const gcalDates = () => {
    const fmt = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
    const start = fmt(startsAt)
    const end = endsAt ? fmt(endsAt) : fmt(new Date(new Date(startsAt).getTime() + 3600_000).toISOString())
    return `${start}/${end}`
  }

  const gcalUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${gcalDates()}&details=${encodeURIComponent(String(event.description || ''))}&location=${encodeURIComponent(location)}`

  async function addParticipant(e: FormEvent) {
    e.preventDefault()
    if (!personId) return
    await api.post(`/events/${id}/participants?person_id=${encodeURIComponent(personId)}&role=${encodeURIComponent(role)}`, {})
    setPersonId('')
    onUpdated()
  }

  async function removeParticipant(pid: string) {
    await api.delete(`/events/${id}/participants/${pid}`)
    onUpdated()
  }

  async function downloadIcs() {
    const blob = await api.download(`/events/${id}/ics`)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="mt-3 space-y-2 border-t border-zinc-800/80 pt-2 text-xs">
      {location && <p className="text-zinc-400">📍 {location}</p>}
      {countdownEnabled && (
        <p className="inline-block rounded-full border border-indigo-700/60 bg-indigo-950/50 px-2.5 py-1 font-mono text-indigo-300">
          ⏳ {formatRemaining(new Date(startsAt).getTime() - now)}
        </p>
      )}
      {alarmAt && (
        <p className="text-amber-300">
          ⏰ Sveglia: {new Date(alarmAt).toLocaleString()}{' '}
          {'Notification' in window && Notification.permission !== 'granted' && (
            <button type="button" onClick={() => void Notification.requestPermission()} className="underline">Abilita notifiche</button>
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <a href={gcalUrl} target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline">📅 Aggiungi a Google Calendar</a>
        <button type="button" onClick={() => void downloadIcs()} className="text-indigo-400 hover:underline">⬇ Scarica .ics</button>
      </div>
      <div className="space-y-1">
        <p className="text-zinc-500">Partecipanti ({participants.length})</p>
        {participants.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {participants.map((pt) => (
              <span key={pt.person_id} className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-950 px-2 py-0.5 text-zinc-300">
                {pt.display_name}{pt.role ? ` · ${pt.role}` : ''}
                <button type="button" onClick={() => void removeParticipant(pt.person_id)} className="text-rose-400 hover:text-rose-300">×</button>
              </span>
            ))}
          </div>
        )}
        <form onSubmit={(e) => void addParticipant(e)} className="flex flex-wrap gap-1.5 pt-1">
          <select value={personId} onChange={(e) => setPersonId(e.target.value)} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200">
            <option value="">+ Persona presente…</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
          </select>
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Ruolo (es. Organizzatore)" className="w-32 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200" />
          <button className="rounded bg-zinc-800 px-2 py-1 text-zinc-200 hover:bg-zinc-700">Aggiungi</button>
        </form>
      </div>
    </div>
  )
}
