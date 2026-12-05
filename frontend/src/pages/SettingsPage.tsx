import { FormEvent, useEffect, useState } from 'react'
import { api } from '../core/api'
import { useAuth, User } from '../core/auth/AuthContext'
import { readTheme, saveTheme, ThemeMode } from '../core/theme'

const input = 'w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none'
const button = 'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50'
type SessionInfo = { id: string; created_at: string; last_seen_at: string; expires_at: string; user_agent: string | null; ip_address: string | null; current: boolean }
type MfaSetup = { secret: string; otpauth_uri: string }
type BackupSettings = { interval_hours: number; retention_days: number; last_success: string | null; database_file: string | null; uploads_file: string | null }

export default function SettingsPage() {
  const { user, updateUser } = useAuth()
  const [message, setMessage] = useState('')
  const [schemaName, setSchemaName] = useState('')
  const [databaseSchemas, setDatabaseSchemas] = useState<string[]>([])
  const [displayName, setDisplayName] = useState(user?.display_name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [theme, setTheme] = useState(() => user ? readTheme(user.id) : { mode: 'dark' as ThemeMode, background: '#11131a', accent: '#818cf8' })
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [mfaSetup, setMfaSetup] = useState<MfaSetup | null>(null)
  const [mfaPassword, setMfaPassword] = useState('')
  const [mfaCode, setMfaCode] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [recoveryCodesSaved, setRecoveryCodesSaved] = useState(false)
  const [backupSettings, setBackupSettings] = useState<BackupSettings>({ interval_hours: 24, retention_days: 14, last_success: null, database_file: null, uploads_file: null })

  useEffect(() => {
    if (user) {
      setTheme(readTheme(user.id)); setDisplayName(user.display_name ?? ''); setEmail(user.email ?? '')
      void loadSessions()
    }
  }, [user?.id])
  useEffect(() => { if (user?.is_system_admin) { void loadSchemas(); void loadBackupSettings() } }, [user?.id, user?.is_system_admin])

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
      const saved = await api.put<{ interval_hours: number; retention_days: number }>('/core/operations/backup-settings', { interval_hours: backupSettings.interval_hours, retention_days: backupSettings.retention_days })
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

  function changeTheme(next: typeof theme) {
    setTheme(next)
    if (user) saveTheme(user.id, next)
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
    <header><p className="text-xs uppercase tracking-widest text-indigo-400">LifeHub</p><h1 className="mt-2 text-3xl font-semibold text-zinc-100">Settings</h1><p className="mt-2 text-sm text-zinc-500">Account, security, appearance, and database options.</p></header>

    <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div><h2 className="text-lg font-medium">Account</h2><p className="mt-1 text-sm text-zinc-500">Username: <span className="text-zinc-300">{user?.username}</span></p></div>
      <form onSubmit={updateAccount} className="grid gap-4 sm:grid-cols-2"><label className="space-y-1 text-xs text-zinc-400">Display name<input name="display_name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} className={input} /></label><label className="space-y-1 text-xs text-zinc-400">Email<input name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} className={input} /></label><div className="space-y-3 rounded-xl border border-zinc-800 p-4 sm:col-span-2"><h3 className="text-sm font-medium text-zinc-200">Change password</h3><p className="text-xs text-zinc-500">Leave these fields blank to keep your current password. New passwords need at least 12 characters.</p><div className="grid gap-3 sm:grid-cols-3"><input name="current_password" type="password" autoComplete="current-password" placeholder="Current password" className={input} /><input name="new_password" type="password" autoComplete="new-password" minLength={12} placeholder="New password" className={input} /><input name="confirm_password" type="password" autoComplete="new-password" minLength={12} placeholder="Confirm new password" className={input} /></div></div><div className="sm:col-span-2"><button className={button}>Save account</button></div></form>
    </section>

    <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div><h2 className="text-lg font-medium">Two-factor authentication</h2><p className="mt-1 text-sm text-zinc-500">Use a time-based code from an authenticator app, with single-use recovery codes.</p></div>
      <p className="text-sm text-zinc-300">Status: {user?.mfa_enabled ? 'Enabled' : 'Off'}</p>
      {!user?.mfa_enabled && !mfaSetup && <div className="flex flex-wrap gap-2"><input value={mfaPassword} onChange={(event) => setMfaPassword(event.target.value)} type="password" autoComplete="current-password" placeholder="Confirm current password" className={`${input} max-w-sm`} /><button className={button} type="button" disabled={!mfaPassword} onClick={() => void startMfa()}>Set up authenticator</button></div>}
      {mfaSetup && <div className="space-y-3 rounded-xl border border-zinc-800 p-4"><p className="text-sm text-zinc-300">Add this account manually in your authenticator app, or open the setup link on a device with one installed.</p><p className="break-all rounded bg-zinc-950 p-3 font-mono text-sm text-indigo-300">{mfaSetup.secret}</p><a className="text-sm text-indigo-400 underline" href={mfaSetup.otpauth_uri}>Open authenticator setup link</a><form onSubmit={confirmMfa} className="flex flex-wrap gap-2"><input required minLength={6} maxLength={6} inputMode="numeric" autoComplete="one-time-code" value={mfaCode} onChange={(event) => setMfaCode(event.target.value)} placeholder="6-digit confirmation code" className={`${input} max-w-xs`} /><button className={button}>Confirm and enable</button></form></div>}
      {user?.mfa_enabled && <form onSubmit={disableMfa} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><input required type="password" name="current_password" autoComplete="current-password" placeholder="Current password" className={input} /><input required name="code" autoComplete="one-time-code" placeholder="Authenticator or recovery code" className={input} /><button className={button}>Turn off MFA</button></form>}
      {recoveryCodes.length > 0 && <div className="space-y-3 rounded-xl border border-amber-700/60 bg-amber-950/20 p-4"><h3 className="font-medium text-amber-200">Save your recovery codes now</h3><p className="text-xs text-amber-100/70">Each code works once. Keep them somewhere private; they cannot be shown again.</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{recoveryCodes.map((code) => <code key={code} className="rounded bg-zinc-950 p-2 text-center text-xs text-zinc-100">{code}</code>)}</div><label className="flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={recoveryCodesSaved} onChange={(event) => setRecoveryCodesSaved(event.target.checked)} />I saved these codes</label><button type="button" disabled={!recoveryCodesSaved} className={button} onClick={() => setRecoveryCodes([])}>Done</button></div>}
    </section>

    <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div><h2 className="text-lg font-medium">Signed-in sessions</h2><p className="mt-1 text-sm text-zinc-500">Revoke sessions you no longer recognize or use.</p></div><div className="space-y-2">{sessions.map((session) => <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800 p-3"><div><p className="text-sm text-zinc-200">{session.current ? 'This device' : (session.user_agent || 'Other device').slice(0, 100)}{session.current && <span className="ml-2 text-xs text-indigo-400">current</span>}</p><p className="text-xs text-zinc-500">Last used {new Date(session.last_seen_at).toLocaleString()}{session.ip_address ? ` · ${session.ip_address}` : ''}</p></div><button type="button" onClick={() => void revokeSession(session.id)} className={button}>Revoke</button></div>)}</div></section>

    <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div><h2 className="text-lg font-medium">Appearance</h2><p className="mt-1 text-sm text-zinc-500">Theme preferences are saved for this account on this browser.</p></div><label className="block max-w-sm space-y-1 text-xs text-zinc-400">Theme<select className={input} value={theme.mode} onChange={(event) => changeTheme({ ...theme, mode: event.target.value as ThemeMode })}><option value="dark">Dark</option><option value="light">Light</option><option value="custom">Custom colors</option></select></label>{theme.mode === 'custom' && <div className="flex flex-wrap gap-5"><label className="flex items-center gap-3 text-xs text-zinc-400">Background<input aria-label="Custom background color" type="color" value={theme.background} onChange={(event) => changeTheme({ ...theme, background: event.target.value })} /></label><label className="flex items-center gap-3 text-xs text-zinc-400">Accent color<input aria-label="Custom accent color" type="color" value={theme.accent} onChange={(event) => changeTheme({ ...theme, accent: event.target.value })} /></label></div>}</section>

    {user?.is_system_admin && <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div><h2 className="text-lg font-medium">PostgreSQL schemas</h2><p className="mt-1 text-sm text-zinc-500">A schema is a namespace inside the database. Creating one does not create tables or activate a LifeHub module.</p></div><form onSubmit={addDatabaseSchema} className="flex flex-wrap gap-2"><input value={schemaName} onChange={(event) => setSchemaName(event.target.value)} placeholder="e.g. finance" className={`${input} min-w-48 flex-1`} /><button className={button}>Add database schema</button></form><div className="flex flex-wrap gap-2">{databaseSchemas.map((name) => <span key={name} className="rounded-full border border-zinc-800 px-3 py-1 text-xs text-zinc-400">{name}</span>)}</div></section>}
    {user?.is_system_admin && <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7"><div><h2 className="text-lg font-medium">Automatic backups</h2><p className="mt-1 text-sm text-zinc-500">LifeHub saves a verified PostgreSQL dump and a separate archive of uploaded files. Old copies are removed after the retention period.</p></div><form onSubmit={saveBackupSettings} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><label className="space-y-1 text-xs text-zinc-400">Run every (hours)<input type="number" min={1} max={720} required value={backupSettings.interval_hours} onChange={(event) => setBackupSettings({ ...backupSettings, interval_hours: Number(event.target.value) })} className={input} /></label><label className="space-y-1 text-xs text-zinc-400">Keep backups (days)<input type="number" min={1} max={365} required value={backupSettings.retention_days} onChange={(event) => setBackupSettings({ ...backupSettings, retention_days: Number(event.target.value) })} className={input} /></label><button className={button}>Save schedule</button></form><div className="rounded-xl border border-zinc-800 p-4 text-sm"><p className="text-zinc-300">Last verified automatic backup: <span className="text-zinc-100">{backupSettings.last_success ? new Date(backupSettings.last_success).toLocaleString() : 'No backup recorded yet'}</span></p>{backupSettings.database_file && <p className="mt-2 break-all text-xs text-zinc-500">Database: {backupSettings.database_file}<br />Uploaded files: {backupSettings.uploads_file}</p>}<p className="mt-3 text-xs text-zinc-500">Copies are stored in the project’s <code>backups</code> folder. Copy them to another device for protection if the Raspberry Pi’s disk fails.</p></div></section>}
    {message && <p className="text-sm text-zinc-400" role="status">{message}</p>}
  </div>
}
