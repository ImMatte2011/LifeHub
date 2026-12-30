import { FormEvent, useEffect, useState } from 'react'
import { api } from '../core/api'
import { BellIcon, CalendarIcon, ClockIcon, DownloadIcon, MapPinIcon } from './Icons'

type Participant = { person_id: string; display_name: string; role: string | null }
type PersonBrief = { id: string; display_name: string }
type Reminder = { id: string; remind_at: string; channel: string; message: string | null; sent: boolean }
type ChecklistItem = { id: string; title: string; done: boolean; assigned_person_id: string | null }
type ExpenseItem = { id: string; description: string; amount: number; currency: string; paid_by_person_id: string | null; split_with: string[]; settled: boolean }
type ExpenseSummary = { items: ExpenseItem[]; total: number; balances: Record<string, number> }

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
  const [activeTab, setActiveTab] = useState<'none' | 'reminders' | 'checklists' | 'expenses'>('none')

  const [reminders, setReminders] = useState<Reminder[]>([])
  const [checklists, setChecklists] = useState<ChecklistItem[]>([])
  const [expenses, setExpenses] = useState<ExpenseSummary>({ items: [], total: 0, balances: {} })

  const [remAt, setRemAt] = useState('')
  const [remMsg, setRemMsg] = useState('')
  const [checkTitle, setCheckTitle] = useState('')
  const [checkPerson, setCheckPerson] = useState('')
  const [expDesc, setExpDesc] = useState('')
  const [expAmount, setExpAmount] = useState('')
  const [expPayer, setExpPayer] = useState('')
  const [expSplit, setExpSplit] = useState<string[]>([])
  const [payNotice, setPayNotice] = useState('')

  async function loadExtras(tab: 'reminders' | 'checklists' | 'expenses') {
    if (tab === 'reminders') setReminders(await api.get<Reminder[]>(`/events/${id}/reminders`))
    if (tab === 'checklists') setChecklists(await api.get<ChecklistItem[]>(`/events/${id}/checklists`))
    if (tab === 'expenses') setExpenses(await api.get<ExpenseSummary>(`/events/${id}/expenses`))
  }

  useEffect(() => {
    if (activeTab !== 'none') void loadExtras(activeTab)
  }, [activeTab])

  useEffect(() => {
    if (!countdownEnabled && !alarmAt && reminders.length === 0) return
    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (alarmAt && !alarmFired && current >= new Date(alarmAt).getTime() && current - new Date(alarmAt).getTime() < 60_000) {
        setAlarmFired(true)
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(`Sveglia LifeHub: ${title}`, { body: `Evento alle ${new Date(startsAt).toLocaleTimeString()}` })
        }
      }
      for (const r of reminders) {
        if (!r.sent && current >= new Date(r.remind_at).getTime()) {
          void api.patch(`/events/${id}/reminders/${r.id}?sent=true`, {}).then(() => loadExtras('reminders'))
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification(`Promemoria: ${title}`, { body: r.message || 'Promemoria evento LifeHub' })
          }
        }
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [countdownEnabled, alarmAt, alarmFired, title, startsAt, reminders, id])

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

  function personName(pid: string | null) {
    if (!pid) return 'Nessuno'
    return people.find((p) => p.id === pid)?.display_name || pid.slice(0, 6)
  }

  return (
    <div className="mt-3 space-y-2 border-t border-zinc-800/80 pt-2 text-xs">
      {location && <p className="flex items-center gap-1.5 text-zinc-400"><MapPinIcon /><span>{location}</span></p>}
      {countdownEnabled && (
        <p className="inline-flex items-center gap-1.5 rounded-full border border-indigo-700/60 bg-indigo-950/50 px-2.5 py-1 font-mono text-indigo-300">
          <ClockIcon /><span>{formatRemaining(new Date(startsAt).getTime() - now)}</span>
        </p>
      )}
      {alarmAt && (
        <p className="flex items-center gap-1.5 text-amber-300">
          <BellIcon /><span>Sveglia: {new Date(alarmAt).toLocaleString()}</span>{' '}
          {'Notification' in window && Notification.permission !== 'granted' && (
            <button type="button" onClick={() => void Notification.requestPermission()} className="underline">Abilita notifiche</button>
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <a href={gcalUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-400 hover:underline"><CalendarIcon /><span>Aggiungi a Google Calendar</span></a>
        <button type="button" onClick={() => void downloadIcs()} className="inline-flex items-center gap-1 text-indigo-400 hover:underline"><DownloadIcon /><span>Scarica .ics</span></button>
      </div>

      <div className="flex flex-wrap gap-1.5 pt-1">
        {(['reminders', 'checklists', 'expenses'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab((cur) => (cur === tab ? 'none' : tab))}
            className={`rounded-lg border px-2.5 py-1 text-[11px] ${activeTab === tab ? 'border-indigo-500 bg-indigo-950/40 text-indigo-200' : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'}`}
          >
            {tab === 'reminders' ? 'Promemoria' : tab === 'checklists' ? 'Checklist' : 'Spese & Budget'}
          </button>
        ))}
      </div>

      {activeTab === 'reminders' && (
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
          <form onSubmit={async (e) => { e.preventDefault(); if (!remAt) return; await api.post(`/events/${id}/reminders`, { remind_at: new Date(remAt).toISOString(), channel: 'browser', message: remMsg || null }); setRemAt(''); setRemMsg(''); await loadExtras('reminders') }} className="flex flex-wrap gap-1.5">
            <input type="datetime-local" value={remAt} onChange={(e) => setRemAt(e.target.value)} required className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-200" />
            <input value={remMsg} onChange={(e) => setRemMsg(e.target.value)} placeholder="Messaggio promemoria" className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-200" />
            <button className="rounded bg-indigo-600 px-2.5 py-1 text-white">Aggiungi</button>
          </form>
          {reminders.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 text-zinc-300">
              <span>{new Date(r.remind_at).toLocaleString()} {r.message ? `· ${r.message}` : ''} {r.sent ? '(Inviato)' : ''}</span>
              <button type="button" onClick={() => void api.delete(`/events/${id}/reminders/${r.id}`).then(() => loadExtras('reminders'))} className="text-rose-400">×</button>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'checklists' && (
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
          <form onSubmit={async (e) => { e.preventDefault(); if (!checkTitle.trim()) return; await api.post(`/events/${id}/checklists`, { title: checkTitle.trim(), assigned_person_id: checkPerson || null }); setCheckTitle(''); await loadExtras('checklists') }} className="flex flex-wrap gap-1.5">
            <input value={checkTitle} onChange={(e) => setCheckTitle(e.target.value)} placeholder="Cosa fare / portare…" required className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-200" />
            <select value={checkPerson} onChange={(e) => setCheckPerson(e.target.value)} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-200">
              <option value="">Chiunque</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
            </select>
            <button className="rounded bg-indigo-600 px-2.5 py-1 text-white">Aggiungi</button>
          </form>
          {checklists.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-zinc-300">
                <input type="checkbox" checked={c.done} onChange={() => void api.patch(`/events/${id}/checklists/${c.id}`, { done: !c.done }).then(() => loadExtras('checklists'))} className="accent-indigo-500" />
                <span className={c.done ? 'line-through text-zinc-500' : ''}>{c.title}</span>
                {c.assigned_person_id && <span className="text-[10px] text-indigo-400">({personName(c.assigned_person_id)})</span>}
              </label>
              <button type="button" onClick={() => void api.delete(`/events/${id}/checklists/${c.id}`).then(() => loadExtras('checklists'))} className="text-rose-400">×</button>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'expenses' && (
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
          <form onSubmit={async (e) => { e.preventDefault(); if (!expDesc.trim() || !expAmount) return; await api.post(`/events/${id}/expenses`, { description: expDesc.trim(), amount: Number(expAmount), paid_by_person_id: expPayer || null, split_with: expSplit }); setExpDesc(''); setExpAmount(''); await loadExtras('expenses') }} className="grid gap-1.5 sm:grid-cols-3">
            <input value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Descrizione spesa" required className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-200" />
            <input value={expAmount} onChange={(e) => setExpAmount(e.target.value)} type="number" step="0.01" min="0.01" placeholder="Importo €" required className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-200" />
            <select value={expPayer} onChange={(e) => setExpPayer(e.target.value)} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-200">
              <option value="">Pagato da…</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
            </select>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
              <span className="text-zinc-500">Dividi tra:</span>
              {people.slice(0, 8).map((p) => (
                <label key={p.id} className="flex items-center gap-1 text-[11px] text-zinc-300">
                  <input type="checkbox" checked={expSplit.includes(p.id)} onChange={(e) => setExpSplit((prev) => e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id))} />
                  {p.display_name}
                </label>
              ))}
              <button className="ml-auto rounded bg-indigo-600 px-2.5 py-1 text-white">Aggiungi spesa</button>
            </div>
          </form>
          <p className="font-medium text-zinc-200">Totale evento: {expenses.total.toFixed(2)} €</p>
          {Object.entries(expenses.balances).length > 0 && (
            <div className="space-y-1 rounded border border-zinc-800 bg-zinc-900/60 p-2">
              {Object.entries(expenses.balances).map(([pid, bal]) => (
                <p key={pid} className={bal >= 0 ? 'text-emerald-300' : 'text-amber-300'}>
                  {personName(pid === 'unassigned' ? null : pid)}: {bal >= 0 ? `deve ricevere +${bal.toFixed(2)} €` : `deve dare ${bal.toFixed(2)} €`}
                </p>
              ))}
              <button
                type="button"
                onClick={() => {
                  const summary = Object.entries(expenses.balances).map(([pid, bal]) => `${personName(pid === 'unassigned' ? null : pid)}: ${bal.toFixed(2)} EUR`).join(' | ')
                  void navigator.clipboard?.writeText(`LifeHub Spese "${title}": ${summary}`)
                  setPayNotice('Riepilogo quote copiato (pronto per Satispay / chat)!')
                }}
                className="mt-1 rounded border border-indigo-700/60 px-2 py-0.5 text-[11px] text-indigo-300 hover:bg-indigo-950/40"
              >
                Copia riepilogo quote (Satispay / Chat)
              </button>
              {payNotice && <p className="text-[11px] text-emerald-400">{payNotice}</p>}
            </div>
          )}
          {expenses.items.map((ex) => (
            <div key={ex.id} className="flex items-center justify-between gap-2 text-zinc-300">
              <span className={ex.settled ? 'line-through text-zinc-500' : ''}>{ex.description} · {ex.amount.toFixed(2)} € ({personName(ex.paid_by_person_id)})</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => void api.patch(`/events/${id}/expenses/${ex.id}?settled=${!ex.settled}`, {}).then(() => loadExtras('expenses'))} className="text-indigo-400">{ex.settled ? 'Riapri' : 'Salda'}</button>
                <button type="button" onClick={() => void api.delete(`/events/${id}/expenses/${ex.id}`).then(() => loadExtras('expenses'))} className="text-rose-400">×</button>
              </div>
            </div>
          ))}
        </div>
      )}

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
