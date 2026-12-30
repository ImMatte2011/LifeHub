import { FormEvent, useEffect, useState } from 'react'
import { api } from '../core/api'
import { useAuth, User } from '../core/auth/AuthContext'
import { readTheme, saveTheme, ThemePreference } from '../core/theme'
import AdminPanel from '../components/AdminPanel'
import { WORLD_THEMES } from '../themes/worldThemes'
import { WorldThemeId } from '../themes/types'

const input = 'w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none'
const button = 'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50'
type SessionInfo = { id: string; created_at: string; last_seen_at: string; expires_at: string; user_agent: string | null; ip_address: string | null; current: boolean }
type MfaSetup = { secret: string; otpauth_uri: string }
type BackupSettings = { interval_hours: number; retention_days: number; attachment_types: string[]; max_attachment_size_mb: number; last_success: string | null; database_file: string | null; uploads_file: string | null; attachment_count: number | null }
const backupCategories = [
  { key: 'images', label: 'Photos and images' }, { key: 'pdf', label: 'PDF files' },
  { key: 'videos', label: 'Videos' }, { key: 'documents', label: 'Documents' },
  { key: 'audio', label: 'Audio' }, { key: 'archives', label: 'Archives' },
  { key: 'other', label: 'Other formats' },
]
const themePresets: (ThemePreference & { id: string; label: string })[] = [
  { id: 'midnight', label: 'Midnight', mode: 'dark', background: '#11131a', accent: '#818cf8' },
  { id: 'paper', label: 'Paper', mode: 'light', background: '#f4f4f5', accent: '#4f46e5' },
  { id: 'ocean', label: 'Ocean', mode: 'custom', background: '#0b1921', accent: '#41c7b5' },
  { id: 'forest', label: 'Forest', mode: 'custom', background: '#111c17', accent: '#91c788' },
  { id: 'ember', label: 'Ember', mode: 'custom', background: '#201714', accent: '#f0a16f' },
  { id: 'violet', label: 'Violet', mode: 'custom', background: '#1b1724', accent: '#c4a0f4' },
  { id: 'custom', label: 'Custom colors', mode: 'custom', background: '#11131a', accent: '#818cf8' },
]

export default function SettingsPage({ section = 'personal' }: { section?: 'personal' | 'administration' }) {
  const { user, updateUser, logout } = useAuth()
  const [explainDismiss, setExplainDismiss] = useState(() => localStorage.getItem('lifehub_help_dismiss_mode') || 'blur')
  const [message, setMessage] = useState('')
  const [schemaName, setSchemaName] = useState('')
  const [databaseSchemas, setDatabaseSchemas] = useState<string[]>([])
  const [displayName, setDisplayName] = useState(user?.display_name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [theme, setTheme] = useState<ThemePreference>(() => user ? readTheme(user.id) : { mode: 'dark', background: '#11131a', accent: '#818cf8', preset: 'midnight' })
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [mfaSetup, setMfaSetup] = useState<MfaSetup | null>(null)
  const [mfaPassword, setMfaPassword] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [recoveryCodesSaved, setRecoveryCodesSaved] = useState(false)
  const [backupSettings, setBackupSettings] = useState<BackupSettings>({ interval_hours: 24, retention_days: 14, attachment_types: backupCategories.map((item) => item.key), max_attachment_size_mb: 0, last_success: null, database_file: null, uploads_file: null, attachment_count: null })

  useEffect(() => {
    if (user) {
      setTheme(readTheme(user.id)); setDisplayName(user.display_name ?? ''); setEmail(user.email ?? '')
      if (section === 'administration') void loadSessions()
    }
  }, [user?.id, section])
  useEffect(() => { if (section === 'administration' && user?.is_system_admin) { void loadSchemas(); void loadBackupSettings() } }, [section, user?.id, user?.is_system_admin])

  async function loadSchemas() {
    try { setDatabaseSchemas(await api.get<string[]>('/core/database/schemas')) }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load database schemas') }
  }
  async function loadSessions() {
    try { setSessions(await api.get<SessionInfo[]>('/core/auth/sessions')) }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load sessions') }
  }
  async function loadBackupSettings() {
    try { setBackupSettings(await api.get<BackupSettings>('/core/operations/backup-settings')) }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load backup settings') }
  }
  async function saveBackupSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const saved = await api.put<{ interval_hours: number; retention_days: number; attachment_types: string[]; max_attachment_size_mb: number }>('/core/operations/backup-settings', { interval_hours: backupSettings.interval_hours, retention_days: backupSettings.retention_days, attachment_types: backupSettings.attachment_types, max_attachment_size_mb: backupSettings.max_attachment_size_mb })
      setBackupSettings((current) => ({ ...current, ...saved }))
      setMessage('Automatic backup schedule saved. The backup service will use it for the next run.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save backup settings') }
  }

  async function updateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const currentPassword = String(form.get('current_password') || '')
    const newPassword = String(form.get('new_password') || '')
    if (newPassword && newPassword !== String(form.get('confirm_password') || '')) return setMessage('The new passwords do not match.')
    try {
      const updated = await api.patch<User>('/core/auth/account', { display_name: form.get('display_name') || null, email: form.get('email') || null, ...(newPassword ? { current_password: currentPassword, new_password: newPassword } : {}) })
      updateUser(updated); setDisplayName(updated.display_name ?? ''); setEmail(updated.email ?? ''); formElement.reset(); setMessage('Account settings saved.'); await loadSessions()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save account settings') }
  }

  function changeTheme(next: ThemePreference) {
    setTheme(next)
    if (user) saveTheme(user.id, next)
  }

  function toggleBackupCategory(category: string) {
    setBackupSettings((current) => ({ ...current, attachment_types: current.attachment_types.includes(category) ? current.attachment_types.filter((item) => item !== category) : [...current.attachment_types, category] }))
  }

  async function startMfa() {
    try {
      const setup = await api.post<MfaSetup>('/core/auth/mfa/totp/setup', { current_password: mfaPassword })
      setMfaSetup(setup); setMfaCode(''); setMfaPassword(''); setMessage('Scan or enter the setup key in your authenticator app, then confirm with its current code.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not start MFA setup') }
  }

  async function confirmMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const result = await api.post<{ enabled: boolean; recovery_codes: string[] }>('/core/auth/mfa/totp/confirm', { code: mfaCode })
      setRecoveryCodes(result.recovery_codes); setRecoveryCodesSaved(false); setMfaSetup(null); setMfaCode('')
      if (user) updateUser({ ...user, mfa_enabled: true })
      setMessage('MFA is enabled. Save these recovery codes now; they are shown only once.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not enable MFA') }
  }

  async function disableMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    try {
      await api.post('/core/auth/mfa/totp/disable', { current_password: form.get('current_password'), code: form.get('code') })
      if (user) updateUser({ ...user, mfa_enabled: false })
      setMessage('MFA disabled. Other sign-in sessions were revoked.'); setMfaCode(''); formElement.reset(); await loadSessions()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not disable MFA') }
  }

  async function revokeSession(id: string) {
    try { await api.delete(`/core/auth/sessions/${id}`); await loadSessions(); setMessage('Session revoked.') }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not revoke session') }
  }

  async function addDatabaseSchema(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = schemaName.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
    if (!/^[a-z][a-z0-9_]{0,62}$/.test(name)) return setMessage('Use a name that starts with a letter and contains only letters, numbers, or underscores.')
    try { await api.post('/core/database/schemas', { name }); setSchemaName(''); await loadSchemas(); setMessage(`PostgreSQL schema “${name}” created.`) }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not create database schema') }
  }

  return <div className="space-y-8">
    <header><p className="text-xs uppercase tracking-widest text-indigo-400">LifeHub</p><h1 className="mt-2 text-3xl font-semibold text-zinc-100">{section === 'administration' ? 'Administration' : 'Settings'}</h1><p className="mt-2 text-sm text-zinc-500">{section === 'administration' ? 'Accounts, access, security, and backups.' : 'Account details and appearance.'}</p></header>

    {section === 'administration' && user?.is_system_admin && <AdminPanel />}
    {section === 'administration' && user?.is_system_admin && <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><h2 className="text-lg font-medium">System</h2><dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2"><div><dt className="text-xs text-zinc-500">Signed in as</dt><dd className="mt-1 text-zinc-200">{user.username} · Administrator</dd></div><div><dt className="text-xs text-zinc-500">API documentation</dt><dd className="mt-1"><a href="/api/docs" target="_blank" rel="noreferrer" className="text-indigo-400 hover:text-indigo-300">Open API docs ↗</a></dd></div></dl></section>}

    {section === 'personal' && <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-medium">Account</h2><p className="mt-1 text-sm text-zinc-500">Username: <span className="text-zinc-300">{user?.username}</span></p></div><button type="button" onClick={logout} className="rounded-lg border border-rose-800/60 bg-rose-950/30 px-4 py-2 text-xs font-medium text-rose-300 hover:bg-rose-950/60">Sign out</button></div>
      <label className="block max-w-sm space-y-1 text-xs text-zinc-400">Chiusura automatica suggerimenti "Explain" nei campi<select className={input} value={explainDismiss} onChange={(e) => { setExplainDismiss(e.target.value); localStorage.setItem('lifehub_help_dismiss_mode', e.target.value); setMessage('Preferenza Explain salvata.') }}><option value="blur">Quando passo a un altro campo</option><option value="click">Quando clicco un altro bottone</option><option value="timer">Dopo 8 secondi</option></select></label>
      <form onSubmit={updateAccount} className="grid gap-4 sm:grid-cols-2"><label className="space-y-1 text-xs text-zinc-400">Display name<input name="display_name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} className={input} /></label><label className="space-y-1 text-xs text-zinc-400">Email<input name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} className={input} /></label><div className="space-y-3 rounded-xl border border-zinc-800 p-4 sm:col-span-2"><h3 className="text-sm font-medium text-zinc-200">Change password</h3><p className="text-xs text-zinc-500">Leave these fields blank to keep your current password. New passwords need at least 12 characters.</p><div className="grid gap-3 sm:grid-cols-3"><input name="current_password" type="password" autoComplete="current-password" placeholder="Current password" className={input} /><input name="new_password" type="password" autoComplete="new-password" minLength={12} placeholder="New password" className={input} /><input name="confirm_password" type="password" autoComplete="new-password" minLength={12} placeholder="Confirm new password" className={input} /></div></div><div className="sm:col-span-2"><button className={button}>Save account</button></div></form>
    </section>}

    {section === 'administration' && <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div><h2 className="text-lg font-medium">Security and backups</h2><p className="mt-1 text-sm text-zinc-500">Secure your account with an authenticator and manage signed-in sessions.</p></div>
      <h3 className="pt-2 text-sm font-medium text-zinc-200">Two-factor authentication</h3>
      <p className="text-sm text-zinc-300">Status: {user?.mfa_enabled ? 'Enabled' : 'Off'}</p>
      {!user?.mfa_enabled && !mfaSetup && <div className="flex flex-wrap gap-2"><input value={mfaPassword} onChange={(event) => setMfaPassword(event.target.value)} type="password" autoComplete="current-password" placeholder="Confirm current password" className={`${input} max-w-sm`} /><button className={button} type="button" disabled={!mfaPassword} onClick={() => void startMfa()}>Set up authenticator</button></div>}
      {mfaSetup && <div className="space-y-3 rounded-xl border border-zinc-800 p-4"><p className="text-sm text-zinc-300">Add this account manually in your authenticator app, or open the setup link on a device with one installed.</p><p className="break-all rounded bg-zinc-950 p-3 font-mono text-sm text-indigo-300">{mfaSetup.secret}</p><a className="text-sm text-indigo-400 underline" href={mfaSetup.otpauth_uri}>Open authenticator setup link</a><form onSubmit={confirmMfa} className="flex flex-wrap gap-2"><input required minLength={6} maxLength={6} inputMode="numeric" autoComplete="one-time-code" value={mfaCode} onChange={(event) => setMfaCode(event.target.value)} placeholder="6-digit confirmation code" className={`${input} max-w-xs`} /><button className={button}>Confirm and enable</button></form></div>}
      {user?.mfa_enabled && <form onSubmit={disableMfa} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><input required type="password" name="current_password" autoComplete="current-password" placeholder="Current password" className={input} /><input required name="code" autoComplete="one-time-code" placeholder="Authenticator or recovery code" className={input} /><button className={button}>Turn off MFA</button></form>}
      {recoveryCodes.length > 0 && <div className="space-y-3 rounded-xl border border-amber-700/60 bg-amber-950/20 p-4"><h3 className="font-medium text-amber-200">Save your recovery codes now</h3><p className="text-xs text-amber-100/70">Each code works once. Keep them somewhere private; they cannot be shown again.</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{recoveryCodes.map((code) => <code key={code} className="rounded bg-zinc-950 p-2 text-center text-xs text-zinc-100">{code}</code>)}</div><label className="flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={recoveryCodesSaved} onChange={(event) => setRecoveryCodesSaved(event.target.checked)} />I saved these codes</label><button type="button" disabled={!recoveryCodesSaved} className={button} onClick={() => setRecoveryCodes([])}>Done</button></div>}
    </section>}

    {section === 'administration' && <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div><h2 className="text-lg font-medium">Signed-in sessions</h2><p className="mt-1 text-sm text-zinc-500">Revoke sessions you no longer recognize or use.</p></div><div className="space-y-2">{sessions.map((session) => <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 p-3"><div><p className="text-sm text-zinc-200">{session.current ? 'This device' : (session.user_agent || 'Other device').slice(0, 100)}{session.current && <span className="ml-2 text-xs text-indigo-400">current</span>}</p><p className="text-xs text-zinc-500">Last used {new Date(session.last_seen_at).toLocaleString()}{session.ip_address ? ` · ${session.ip_address}` : ''}</p></div><button type="button" onClick={() => void revokeSession(session.id)} className={button}>Revoke</button></div>)}</div></section>}

    {section === 'personal' && <section className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7">
      <div><h2 className="text-lg font-medium">Mondi e Aspetto</h2><p className="mt-1 text-sm text-zinc-500">Scegli il mondo grafico di LifeHub o personalizza i colori.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(Object.values(WORLD_THEMES)).map((w) => {
          const active = theme.worldTheme === w.id
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => changeTheme({ mode: w.mode, background: w.bg, accent: w.action, preset: w.id, worldTheme: w.id as WorldThemeId })}
              className={`rounded-xl border p-3 text-left transition ${active ? 'border-indigo-500 bg-indigo-950/30' : 'border-zinc-800 bg-zinc-950/50 hover:border-zinc-700'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-zinc-100">{w.name}</span>
                <span className="flex gap-1">
                  <span className="h-3 w-3 rounded-full border border-white/20" style={{ background: w.bg }} />
                  <span className="h-3 w-3 rounded-full border border-white/20" style={{ background: w.action }} />
                  <span className="h-3 w-3 rounded-full border border-white/20" style={{ background: w.accent }} />
                </span>
              </div>
              <p className="mt-1 text-xs text-zinc-500">{w.tagline}</p>
            </button>
          )
        })}
      </div>
      <label className="block max-w-sm space-y-1 text-xs text-zinc-400">Preset classici<select className={input} value={theme.preset ?? theme.mode} onChange={(event) => { const preset = themePresets.find((item) => item.id === event.target.value); if (preset) changeTheme({ mode: preset.mode, background: preset.background, accent: preset.accent, preset: preset.id, worldTheme: undefined }) }} >{themePresets.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}</select></label>{theme.preset === 'custom' && <div className="flex flex-wrap gap-5 rounded-xl border border-zinc-800 p-4"><label className="flex items-center gap-3 text-xs text-zinc-400">Background<input aria-label="Custom background color" type="color" value={theme.background} onChange={(event) => changeTheme({ ...theme, preset: 'custom', worldTheme: undefined, background: event.target.value })} /></label><label className="flex items-center gap-3 text-xs text-zinc-400">Accent color<input aria-label="Custom accent color" type="color" value={theme.accent} onChange={(event) => changeTheme({ ...theme, preset: 'custom', worldTheme: undefined, accent: event.target.value })} /></label></div>}</section>}

    {section === 'administration' && user?.is_system_admin && <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div><h2 className="text-lg font-medium">PostgreSQL schemas</h2><p className="mt-1 text-sm text-zinc-500">A schema is a namespace inside the database. Creating one does not create tables or activate a LifeHub module.</p></div><form onSubmit={addDatabaseSchema} className="flex flex-wrap gap-2"><input value={schemaName} onChange={(event) => setSchemaName(event.target.value)} placeholder="e.g. finance" className={`${input} min-w-48 flex-1`} /><button className={button}>Add database schema</button></form><div className="flex flex-wrap gap-2">{databaseSchemas.map((name) => <span key={name} className="rounded-full border border-zinc-800 px-3 py-1 text-xs text-zinc-400">{name}</span>)}</div></section>}
    {section === 'administration' && user?.is_system_admin && <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div><h2 className="text-lg font-medium">Automatic backups</h2><p className="mt-1 text-sm text-zinc-500">LifeHub saves a verified database dump and a separate archive of selected file attachments. Files excluded by these rules will not be available after restoring that backup, while their database records remain.</p></div><form onSubmit={saveBackupSettings} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><label className="space-y-1 text-xs text-zinc-400">Run every (hours)<input type="number" min={1} max={720} required value={backupSettings.interval_hours} onChange={(event) => setBackupSettings({ ...backupSettings, interval_hours: Number(event.target.value) })} className={input} /></label><label className="space-y-1 text-xs text-zinc-400">Keep backups (days)<input type="number" min={1} max={365} required value={backupSettings.retention_days} onChange={(event) => setBackupSettings({ ...backupSettings, retention_days: Number(event.target.value) })} className={input} /></label><fieldset className="space-y-3 rounded-xl border border-zinc-800 p-4 sm:col-span-3"><legend className="px-1 text-xs font-medium text-zinc-300">Attachment formats included</legend><p className="text-xs text-zinc-500">Choose what the file archive contains. The database backup always includes records and file metadata.</p><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{backupCategories.map((category) => <label key={category.key} className="flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={backupSettings.attachment_types.includes(category.key)} onChange={() => toggleBackupCategory(category.key)} className="accent-indigo-500" />{category.label}</label>)}</div></fieldset><label className="space-y-1 text-xs text-zinc-400">Max attachment size (MB)<input type="number" min={0} max={10240} value={backupSettings.max_attachment_size_mb} onChange={(event) => setBackupSettings({ ...backupSettings, max_attachment_size_mb: Number(event.target.value) })} className={input} /><span className="block text-zinc-600">0 means no size limit.</span></label><button className={button}>Save schedule</button></form><div className="rounded-xl border border-zinc-800 p-4 text-sm"><p className="text-zinc-300">Last verified automatic backup: <span className="text-zinc-100">{backupSettings.last_success ? new Date(backupSettings.last_success).toLocaleString() : 'No backup recorded yet'}</span>{backupSettings.attachment_count !== null && backupSettings.attachment_count !== undefined ? ' · ' + backupSettings.attachment_count + ' attachments included' : ''}</p>{backupSettings.database_file && <p className="mt-2 break-all text-xs text-zinc-500">Database: {backupSettings.database_file}<br />Uploaded files: {backupSettings.uploads_file}</p>}<p className="mt-3 text-xs text-zinc-500">Copies are stored in the project’s <code>backups</code> folder. Copy them to another device for protection if the Raspberry Pi’s disk fails.</p></div></section>}
    {message && <p className="text-sm text-zinc-400" role="status">{message}</p>}
  </div>
}
