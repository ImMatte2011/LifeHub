import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../core/api'
import { useAuth } from '../core/auth/AuthContext'
import BrandMark from './BrandMark'
import GlobalSearch from './GlobalSearch'
import VoiceAssistant from './VoiceAssistant'
import DbSwitcher from './DbSwitcher'
import OnboardingTour from './OnboardingTour'
import WorldBackground from '../themes/WorldBackground'
import { HeadphonesIcon, UserIcon } from './Icons'

interface LayoutProps { children: React.ReactNode }
type ActiveModule = { name: string; display_name: string | null }

const shortcutRows = [
  ['Ctrl/⌘ + K', 'Open global search'],
  ['G, then H', 'Go to Home'],
  ['G, then P', 'Go to People'],
  ['G, then L', 'Go to Places'],
  ['G, then E', 'Go to Events'],
  ['G, then K', 'Go to Knowledge'],
  ['G, then T', 'Open the event timeline'],
  ['?', 'Show or hide this shortcut guide'],
]

export default function Layout({ children }: LayoutProps) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [modules, setModules] = useState<ActiveModule[]>([])
  const menuRef = useRef<HTMLDivElement>(null)
  const goPrefix = useRef(false)

  useEffect(() => {
    api.get<ActiveModule[]>('/core/modules/active').then(setModules).catch(() => setModules([]))
  }, [])

  useEffect(() => {
    if (menuOpen) window.dispatchEvent(new CustomEvent('lifehub-close-overlays', { detail: { source: 'menu' } }))
  }, [menuOpen])

  useEffect(() => {
    const onClose = (e: Event) => {
      if ((e as CustomEvent<{ source?: string }>).detail?.source !== 'menu') setMenuOpen(false)
    }
    window.addEventListener('lifehub-close-overlays', onClose)
    return () => window.removeEventListener('lifehub-close-overlays', onClose)
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const typing = target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '')
      if (event.key === 'Escape') { setMenuOpen(false); setShortcutsOpen(false); goPrefix.current = false; return }
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === '?' ) { event.preventDefault(); setShortcutsOpen((open) => !open); return }
      const key = event.key.toLowerCase()
      if (goPrefix.current) {
        goPrefix.current = false
        const destinations: Record<string, string> = { h: '/', t: '/timeline' }
        const moduleKeys: Record<string, string> = { p: 'people', l: 'places', e: 'events', k: 'knowledge' }
        if (destinations[key]) navigate(destinations[key])
        else if (moduleKeys[key] && modules.some((module) => module.name === moduleKeys[key])) navigate(`/modules/${moduleKeys[key]}`)
        return
      }
      if (key === 'g') goPrefix.current = true
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [modules, navigate])

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [])

  return <div className="min-h-screen bg-zinc-950 flex flex-col relative">
    <WorldBackground />
    <header className="sticky top-0 z-30 border-b border-zinc-800/70 bg-zinc-950/90 backdrop-blur-xl">
      <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-400" aria-label="LifeHub home">
          <BrandMark size={39} />
          <span className="text-lg font-semibold tracking-tight text-zinc-100">Life<span className="text-indigo-400">Hub</span></span>
        </Link>
        <div className="flex items-center gap-2.5">
          <Link to="/account" title="Account" className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:border-indigo-500/70 hover:text-zinc-100">
            <UserIcon className="text-indigo-400" />
            <span>{user?.username}</span>
          </Link>
          <DbSwitcher />
          <GlobalSearch />
          <div className="relative" ref={menuRef}>
            <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-haspopup="menu" className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-900/80 text-zinc-300 transition hover:border-indigo-500/70 hover:bg-zinc-800 hover:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-400">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
            </button>
            {menuOpen && <nav role="menu" aria-label="Main navigation" className="animate-zoom-in absolute right-0 top-[calc(100%+0.65rem)] z-40 max-h-[80vh] overflow-y-auto w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-zinc-700/80 bg-zinc-950 p-3 shadow-2xl shadow-black/50">
              <div className="px-3 pb-2 pt-1"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">Workspace</p></div>
              <Link role="menuitem" to="/" onClick={() => setMenuOpen(false)} className="menu-link"><span>Home</span><kbd>G H</kbd></Link>
              {modules.map((module) => <Link key={module.name} role="menuitem" to={`/modules/${module.name}`} onClick={() => setMenuOpen(false)} className="menu-link"><span>{module.display_name || (module.name[0].toUpperCase() + module.name.slice(1))}</span><kbd>{module.name === 'people' ? 'G P' : module.name === 'places' ? 'G L' : module.name === 'events' ? 'G E' : module.name === 'knowledge' ? 'G K' : ''}</kbd></Link>)}
              {modules.some((module) => module.name === 'events') && <Link role="menuitem" to="/timeline" onClick={() => setMenuOpen(false)} className="menu-link"><span>Event timeline</span><kbd>G T</kbd></Link>}
              <Link role="menuitem" to="/constellation" onClick={() => setMenuOpen(false)} className="menu-link"><span>Costellazione 3D</span><span className="text-xs text-zinc-600">3D</span></Link>
              <div className="my-2 border-t border-zinc-800" />
              <a role="menuitem" href={`${window.location.protocol}//${window.location.hostname}:5174`} target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)} className="menu-link"><span className="inline-flex items-center gap-2"><HeadphonesIcon className="text-emerald-400" /><span>HeadphOnes (Spotify)</span></span><span className="text-xs text-zinc-600">↗</span></a>
              <div className="my-3 border-t border-zinc-800" />
              <div className="px-3 pb-2"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">Account & instance</p></div>
              <Link role="menuitem" to="/settings" onClick={() => setMenuOpen(false)} className="menu-link"><span>Settings</span><span className="text-xs text-zinc-600">Account & theme</span></Link>
              <Link role="menuitem" to="/administration" onClick={() => setMenuOpen(false)} className="menu-link"><span>Administration</span><span className="text-xs text-zinc-600">Security & backups</span></Link>
              {user?.is_system_admin && <Link role="menuitem" to="/admin/audit" onClick={() => setMenuOpen(false)} className="menu-link"><span>Activity log</span><span className="text-xs text-zinc-600">Recent changes</span></Link>}
              <button role="menuitem" type="button" onClick={() => { setMenuOpen(false); window.dispatchEvent(new Event('lifehub-start-tour')) }} className="menu-link w-full text-left"><span>Guida interattiva</span><span className="text-xs text-zinc-600">Tour</span></button>
              <button role="menuitem" type="button" onClick={() => { setMenuOpen(false); setShortcutsOpen(true) }} className="menu-link w-full text-left"><span>Keyboard shortcuts</span><kbd>?</kbd></button>
              <div className="my-3 border-t border-zinc-800" />
              <button type="button" onClick={logout} className="menu-link w-full text-left text-rose-300 hover:bg-rose-950/30 hover:text-rose-200"><span>Sign out</span><span aria-hidden="true">↗</span></button>
            </nav>}
          </div>
        </div>
      </div>
    </header>

    <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-4 py-9 sm:px-6 sm:py-10">{children}</main>
    <OnboardingTour />
    <VoiceAssistant />

    {shortcutsOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setShortcutsOpen(false) }}>
      <section role="dialog" aria-modal="true" aria-labelledby="shortcut-title" className="w-full max-w-lg rounded-2xl border border-zinc-700 bg-zinc-950 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-400">Quick navigation</p><h2 id="shortcut-title" className="mt-2 text-xl font-semibold text-zinc-100">Keyboard shortcuts</h2><p className="mt-1 text-sm text-zinc-500">Use these from anywhere in LifeHub. For a two-key shortcut, press G, release it, then press the second key.</p></div><button type="button" onClick={() => setShortcutsOpen(false)} aria-label="Close shortcuts" className="rounded-lg px-2 py-1 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-100">×</button></div>
        <dl className="mt-6 space-y-1">{shortcutRows.map(([keys, label]) => <div key={keys} className="flex items-center justify-between gap-4 rounded-lg px-2 py-2.5 even:bg-zinc-900/60"><dt className="text-sm text-zinc-300">{label}</dt><dd><kbd className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-200">{keys}</kbd></dd></div>)}</dl>
      </section>
    </div>}
  </div>
}
