/**
 * Client HTTP minimale per le API di LifeHub.
 *
 * Il token viene letto da sessionStorage ad ogni richiesta.
 * ApiError espone il codice HTTP per distinguere 401 da 403.
 */

const DEFAULT_API_BASE = '/api'
const TOKEN_KEY = 'lifehub_token'
const PROFILES_KEY = 'lifehub_profiles'
const ACTIVE_PROFILE_KEY = 'lifehub_active_profile'

export type DbProfile = {
  id: string
  name: string
  apiBase: string
  token: string | null
}

export function getDbProfiles(): DbProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as DbProfile[]
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    }
  } catch { /* ignore */ }
  return [{ id: 'default', name: 'Locale (Default)', apiBase: DEFAULT_API_BASE, token: localStorage.getItem(TOKEN_KEY) }]
}

export function getActiveProfileId(): string {
  return localStorage.getItem(ACTIVE_PROFILE_KEY) || 'default'
}

export function getActiveProfile(): DbProfile {
  const profiles = getDbProfiles()
  const activeId = getActiveProfileId()
  return profiles.find((p) => p.id === activeId) || profiles[0]
}

export function saveDbProfiles(profiles: DbProfile[]): void {
  localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles))
}

export function switchDbProfile(id: string): void {
  localStorage.setItem(ACTIVE_PROFILE_KEY, id)
  const profile = getDbProfiles().find((p) => p.id === id)
  if (profile?.token) localStorage.setItem(TOKEN_KEY, profile.token)
  else localStorage.removeItem(TOKEN_KEY)
  window.location.reload()
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export function getStoredToken(): string | null {
  return getActiveProfile().token || localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
  const profiles = getDbProfiles()
  const activeId = getActiveProfileId()
  const updated = profiles.map((p) => (p.id === activeId ? { ...p, token } : p))
  saveDbProfiles(updated)
}

export function clearStoredToken(): void {
  localStorage.removeItem(TOKEN_KEY)
  const profiles = getDbProfiles()
  const activeId = getActiveProfileId()
  const updated = profiles.map((p) => (p.id === activeId ? { ...p, token: null } : p))
  saveDbProfiles(updated)
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken()

  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string>),
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  let response: Response
  try {
    response = await fetch(`${getActiveProfile().apiBase.replace(/\/$/, '')}${path}`, { ...options, headers })
  } catch {
    throw new ApiError(0, `Impossibile raggiungere il server (${getActiveProfile().apiBase}). Verifica l'URL nelle impostazioni DB.`)
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: 'Unknown error' }))
    throw new ApiError(response.status, body.detail ?? 'Request failed')
  }

  if (response.status === 204) {
    return undefined as T
  }

  return response.json() as Promise<T>
}

async function download(path: string): Promise<Blob> {
  const token = getStoredToken()
  const response = await fetch(`${getActiveProfile().apiBase.replace(/\/$/, '')}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  if (!response.ok) {
    const body = await response.json().catch(() => ({ detail: 'Download failed' }))
    throw new ApiError(response.status, body.detail ?? 'Download failed')
  }
  return response.blob()
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: 'GET' }),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  upload: <T>(path: string, body: FormData) =>
    request<T>(path, { method: 'POST', body }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  download,
}
