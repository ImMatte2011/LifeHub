import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '../api'
import { useAuth } from './AuthContext'
import BrandMark from '../../components/BrandMark'
import DbSwitcher from '../../components/DbSwitcher'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [otpCode, setOtpCode] = useState('')
  const [needsMfa, setNeedsMfa] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await login(username, password, needsMfa ? otpCode : undefined)
      navigate('/', { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.message === 'MFA_REQUIRED') {
        setNeedsMfa(true)
        setError('Enter the code from your authenticator app or one of your recovery codes.')
      } else setError(err instanceof ApiError ? err.message : 'Connection error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center px-4 relative">
      <div className="fixed right-4 top-4 z-40">
        <DbSwitcher allowAdd={false} />
      </div>
      <div className="w-full max-w-sm">
        {/* Logo/wordmark */}
        <div className="mb-10 flex flex-col items-center gap-3 text-center">
          <BrandMark size={62} />
          <span className="text-2xl font-semibold tracking-tight text-zinc-100">
            Life<span className="text-indigo-400">Hub</span>
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-zinc-400 uppercase tracking-widest">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-zinc-100
                         placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500
                         transition-colors"
              placeholder="admin"
              required
              autoFocus
              autoComplete="username"
            />
          </div>

          {needsMfa && <div className="space-y-1"><label className="block text-xs font-medium uppercase tracking-widest text-zinc-400">Authenticator or recovery code</label><input autoFocus required value={otpCode} onChange={(event) => setOtpCode(event.target.value)} className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none" autoComplete="one-time-code" inputMode="numeric" /></div>}

          <div className="space-y-1">
            <label className="block text-xs font-medium text-zinc-400 uppercase tracking-widest">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2.5 text-sm text-zinc-100
                         placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500
                         transition-colors"
              required
              autoComplete="current-password"
            />
          </div>

          {error && (
            <div className="bg-red-950/50 border border-red-800/60 text-red-300 text-sm rounded-lg px-3 py-2.5">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white
                       rounded-lg px-4 py-2.5 text-sm font-medium transition-colors mt-2"
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  )
}
