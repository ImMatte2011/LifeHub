import { FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../core/api'
import { useAuth, User } from '../core/auth/AuthContext'

const input = 'w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none'
const button = 'rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50'

export default function AccountPage() {
  const { user, updateUser, logout } = useAuth()
  const [displayName, setDisplayName] = useState(user?.display_name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [message, setMessage] = useState('')

  async function updateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const newPassword = String(form.get('new_password') || '')
    const confirmPassword = String(form.get('confirm_password') || '')
    if (newPassword && newPassword !== confirmPassword) {
      setMessage('Le password non coincidono.')
      return
    }
    try {
      const updated = await api.patch<User>('/core/auth/account', {
        display_name: displayName || null,
        email: email || null,
        ...(newPassword ? { current_password: form.get('current_password'), new_password: newPassword } : {}),
      })
      updateUser(updated)
      formElement.reset()
      setMessage('Account aggiornato.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Errore aggiornamento account')
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-indigo-400">Profilo</p>
          <h1 className="mt-2 text-3xl font-semibold text-zinc-100">Account</h1>
          <p className="mt-1 text-sm text-zinc-500">Gestisci credenziali, ruolo e sessione corrente.</p>
        </div>
        <button
          type="button"
          onClick={logout}
          className="rounded-lg border border-rose-800/60 bg-rose-950/30 px-4 py-2 text-xs font-medium text-rose-300 hover:bg-rose-950/60"
        >
          Sign out
        </button>
      </div>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-7 space-y-4">
        <div className="flex flex-wrap gap-6 text-sm">
          <div>
            <span className="block text-xs text-zinc-500">Username</span>
            <span className="font-medium text-zinc-100">{user?.username}</span>
          </div>
          <div>
            <span className="block text-xs text-zinc-500">Ruolo</span>
            <span className="font-medium text-zinc-100">{user?.is_system_admin ? 'System Admin' : 'Standard User'}</span>
          </div>
          <div>
            <span className="block text-xs text-zinc-500">2FA / MFA</span>
            <span className="font-medium text-zinc-100">{user?.mfa_enabled ? 'Attivo' : 'Disattivo'}</span>
          </div>
        </div>

        <form onSubmit={updateAccount} autoComplete="off" className="grid gap-4 border-t border-zinc-800 pt-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-zinc-400">
            Display name
            <input name="display_name" autoComplete="name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="es. Matteo" className={input} />
          </label>
          <label className="space-y-1 text-xs text-zinc-400">
            Email
            <input name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@esempio.it" className={input} />
          </label>
          <div className="space-y-3 rounded-xl border border-zinc-800 p-4 sm:col-span-2">
            <h3 className="text-sm font-medium text-zinc-200">Cambia password</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <input name="current_password" type="password" autoComplete="current-password" placeholder="Password attuale" className={input} />
              <input name="new_password" type="password" autoComplete="new-password" minLength={12} placeholder="Nuova password (min 12)" className={input} />
              <input name="confirm_password" type="password" autoComplete="new-password" minLength={12} placeholder="Conferma password" className={input} />
            </div>
          </div>
          <div className="flex items-center gap-3 sm:col-span-2">
            <button className={button}>Salva profilo</button>
            <Link to="/settings" className="text-xs text-indigo-400 hover:underline">Vai a Impostazioni App & Tema →</Link>
          </div>
        </form>
        {message && <p className="text-sm text-zinc-400" role="status">{message}</p>}
      </section>
    </div>
  )
}
