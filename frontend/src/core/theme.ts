export type ThemeMode = 'dark' | 'light' | 'custom'
export type ThemePreference = { mode: ThemeMode; background: string; accent: string; preset?: string }

const defaults: ThemePreference = { mode: 'dark', background: '#11131a', accent: '#818cf8', preset: 'midnight' }
const keyFor = (userId: string) => `lifehub_preferences_${userId}`

export function readTheme(userId: string): ThemePreference {
  try {
    const saved = localStorage.getItem(keyFor(userId))
    if (!saved) return defaults
    const value = JSON.parse(saved) as Partial<ThemePreference>
    return { ...defaults, ...value, preset: value.preset ?? (value.mode === 'light' ? 'paper' : value.mode === 'custom' ? 'custom' : 'midnight') }
  } catch { return defaults }
}

export function saveTheme(userId: string, value: ThemePreference) {
  localStorage.setItem(keyFor(userId), JSON.stringify(value))
  applyTheme(value)
  window.dispatchEvent(new Event('lifehub-theme-change'))
}

export function applyTheme(value: ThemePreference) {
  const root = document.documentElement
  root.dataset.theme = value.mode
  root.style.setProperty('--lifehub-background', value.background)
  root.style.setProperty('--lifehub-accent', value.accent)
}
