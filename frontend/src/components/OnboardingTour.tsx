import { useEffect, useState } from 'react'
import ExplainButton from './ExplainButton'
import { DbIcon, GlobeIcon, MicIcon, UserIcon } from './Icons'

const TOUR_KEY = 'lifehub_tour_done'

const schemaDetails: Record<string, { title: string; desc: string; tables: string[] }> = {
  people: {
    title: 'People',
    desc: 'Tutto ciò che riguarda le persone: info personali, alberi genealogici, relazioni, scuole, lavori e veicoli collegati.',
    tables: ['persons', 'contacts', 'relationships', 'family_trees'],
  },
  places: {
    title: 'Places',
    desc: 'Posti salvati con coordinate PostGIS e gruppi (urbex, favs, useful, houses), collegabili a persone ed eventi.',
    tables: ['places', 'visits'],
  },
  events: {
    title: 'Events',
    desc: 'Eventi con countdown, sveglie, feed .ics / Google Calendar, checklist assegnabili, promemoria e divisione spese.',
    tables: ['events', 'participants', 'reminders', 'checklists', 'expenses'],
  },
  knowledge: {
    title: 'Knowledge',
    desc: 'Archivio flessibile per libri, ricette, articoli (con riassunto AI da URL), progetti, software e altro.',
    tables: ['items (Books, Recipes, Articles, Projects, …)'],
  },
}

export default function OnboardingTour() {
  const [open, setOpen] = useState(() => !localStorage.getItem(TOUR_KEY))
  const [step, setStep] = useState(0)

  // Interactive sandbox states
  const [activeSchema, setActiveSchema] = useState<keyof typeof schemaDetails>('people')
  const [demoExplain, setDemoExplain] = useState(false)
  const [demoPlate, setDemoPlate] = useState('AB123CD')
  const [demoChecks, setDemoChecks] = useState([
    { id: 1, text: 'Imposta countdown evento', done: true },
    { id: 2, text: 'Aggiungi partecipante', done: false },
    { id: 3, text: 'Dividi spesa cena', done: false },
  ])
  const [demoLang, setDemoLang] = useState<'it' | 'en'>('it')

  useEffect(() => {
    const onStart = () => {
      setStep(0)
      setOpen(true)
    }
    window.addEventListener('lifehub-start-tour', onStart)
    return () => window.removeEventListener('lifehub-start-tour', onStart)
  }, [])

  function finish() {
    localStorage.setItem(TOUR_KEY, '1')
    setOpen(false)
  }

  if (!open) return null

  const plateValid = /^[A-Z]{2}[0-9]{3}[A-Z]{2}$/.test(demoPlate.trim())

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="animate-zoom-in w-full max-w-xl rounded-3xl border border-zinc-700/80 bg-zinc-950 p-6 sm:p-7 shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
            Esplora LifeHub · {step + 1} / 4
          </span>
          <button type="button" onClick={finish} className="text-xs text-zinc-500 hover:text-zinc-100">Salta</button>
        </div>

        {step === 0 && (
          <div className="mt-4 space-y-4">
            <div>
              <h2 className="text-xl font-semibold text-zinc-100">I 4 schemi del tuo ecosistema</h2>
              <p className="mt-1 text-sm text-zinc-400">Tocca uno schema qui sotto per provare come sono organizzati i dati.</p>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {(Object.keys(schemaDetails) as (keyof typeof schemaDetails)[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveSchema(key)}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${activeSchema === key ? 'border-indigo-500 bg-indigo-950/50 text-indigo-200' : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100'}`}
                >
                  {schemaDetails[key].title}
                </button>
              ))}
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-2">
              <p className="text-sm font-medium text-zinc-100">{schemaDetails[activeSchema].title}</p>
              <p className="text-xs leading-relaxed text-zinc-400">{schemaDetails[activeSchema].desc}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {schemaDetails[activeSchema].tables.map((t) => (
                  <span key={t} className="rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-0.5 font-mono text-[11px] text-indigo-300">{t}</span>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="mt-4 space-y-4">
            <div>
              <h2 className="text-xl font-semibold text-zinc-100">Prova Explain & Validazione Regex</h2>
              <p className="mt-1 text-sm text-zinc-400">Premi <strong>Explain</strong> sulla nebulosa o prova a modificare la targa qui sotto.</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-300">Targa veicolo <span className="text-[10px] text-indigo-400">[regex]</span></span>
                <ExplainButton onClick={() => setDemoExplain((v) => !v)} />
              </div>
              <input
                value={demoPlate}
                onChange={(e) => setDemoPlate(e.target.value.toUpperCase())}
                className={`w-full rounded-lg border bg-zinc-950 px-3 py-2 font-mono text-sm outline-none ${plateValid ? 'border-emerald-600/70 text-emerald-300' : 'border-rose-600/70 text-rose-300'}`}
              />
              <p className={`text-xs ${plateValid ? 'text-emerald-400' : 'text-rose-400'}`}>
                {plateValid ? 'Formato targa valido (es. AB123CD)' : 'Formato non valido: usa 2 lettere, 3 cifre, 2 lettere'}
              </p>
              {demoExplain && (
                <div className="animate-slide-down rounded-xl border border-sky-500/30 bg-sky-950/30 p-3 text-xs text-sky-200">
                  Inserisci la targa italiana senza spazi (es. <code>AB123CD</code>). In Settings puoi scegliere quando far scomparire questo riquadro.
                </div>
              )}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-4 space-y-4">
            <div>
              <h2 className="text-xl font-semibold text-zinc-100">Eventi: Checklist, Spese & Account</h2>
              <p className="mt-1 text-sm text-zinc-400">Spunta i task di prova qui sotto e controlla la barra superiore.</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-2">
              {demoChecks.map((item) => (
                <label key={item.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg bg-zinc-950 px-3 py-2 text-xs text-zinc-200">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={() => setDemoChecks((prev) => prev.map((x) => x.id === item.id ? { ...x, done: !x.done } : x))}
                    className="accent-indigo-500"
                  />
                  <span className={item.done ? 'line-through text-zinc-500' : ''}>{item.text}</span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 text-xs text-zinc-300">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1"><UserIcon className="text-indigo-400" /> Account (/account)</span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1"><DbIcon className="text-indigo-400" /> Multi-DB</span>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-4 space-y-4">
            <div>
              <h2 className="text-xl font-semibold text-zinc-100">AI Locale, Voce & Traduzione</h2>
              <p className="mt-1 text-sm text-zinc-400">Prova a cambiare lingua qui sotto per simulare la traduzione AI delle schede.</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setDemoLang((l) => (l === 'it' ? 'en' : 'it'))}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-indigo-300 hover:border-indigo-500"
                >
                  <GlobeIcon />
                  <span>{demoLang === 'it' ? 'Traduci in Inglese' : 'Torna in Italiano'}</span>
                </button>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-white"><MicIcon size={16} /></span>
              </div>
              <p className="text-xs text-zinc-300">
                {demoLang === 'it'
                  ? '“Riunione di progetto alle 18:00 con tutto il team.”'
                  : '“Project meeting at 6:00 PM with the whole team.”'}
              </p>
            </div>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between">
          <div className="flex gap-1.5">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-6 bg-indigo-500' : 'w-1.5 bg-zinc-700'}`} />
            ))}
          </div>
          <div className="flex gap-2">
            {step > 0 && (
              <button type="button" onClick={() => setStep((s) => s - 1)} className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900">
                Indietro
              </button>
            )}
            {step < 3 ? (
              <button type="button" onClick={() => setStep((s) => s + 1)} className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500">
                Avanti
              </button>
            ) : (
              <button type="button" onClick={finish} className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500">
                Fine
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
