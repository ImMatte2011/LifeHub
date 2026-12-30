import { WORLD_THEMES } from '../themes/worldThemes'
import { WorldThemeId } from '../themes/types'

export type ThemeMode = 'dark' | 'light' | 'custom'
export type ThemePreference = { mode: ThemeMode; background: string; accent: string; preset?: string; worldTheme?: WorldThemeId }

const defaults: ThemePreference = { mode: 'dark', background: '#0C0E1A', accent: '#818CF8', preset: 'costellazione', worldTheme: 'costellazione' }
const keyFor = (userId: string) => `lifehub_preferences_${userId}`

export function readTheme(userId: string): ThemePreference {
  try {
    const saved = localStorage.getItem(keyFor(userId))
    if (!saved) return defaults
    const value = JSON.parse(saved) as Partial<ThemePreference>
    return { ...defaults, ...value, preset: value.preset ?? (value.mode === 'light' ? 'paper' : value.mode === 'custom' ? 'custom' : 'costellazione') }
  } catch { return defaults }
}

export function saveTheme(userId: string, value: ThemePreference) {
  localStorage.setItem(keyFor(userId), JSON.stringify(value))
  applyTheme(value)
  window.dispatchEvent(new Event('lifehub-theme-change'))
}

export function applyTheme(value: ThemePreference) {
  const root = document.documentElement
  const world = value.worldTheme ? WORLD_THEMES[value.worldTheme] : undefined
  root.dataset.theme = world ? world.mode : value.mode
  root.dataset.world = world ? world.id : 'custom'
  root.style.setProperty('--lifehub-background', world ? world.bg : value.background)
  root.style.setProperty('--lifehub-accent', world ? world.action : value.accent)
  root.style.setProperty('--lh-bg', world ? world.bg : value.background)
  root.style.setProperty('--lh-surface', world ? world.surface : '#161A2B')
  root.style.setProperty('--lh-text', world ? world.text : '#EEF0FA')
  root.style.setProperty('--lh-action', world ? world.action : value.accent)
  root.style.setProperty('--lh-accent', world ? world.accent : '#22D3EE')
}
