import { WORLD_THEMES } from '../themes/worldThemes'
import { WorldThemeId } from '../themes/types'
import { buildPalette, luminance, mix, rgb } from './palette'

export type ThemeMode = 'dark' | 'light' | 'custom'
export type ThemePreference = { mode: ThemeMode; background: string; accent: string; preset?: string; worldTheme?: WorldThemeId }

const defaults: ThemePreference = { mode: 'dark', background: '#0C0E1A', accent: '#818CF8', preset: 'costellazione', worldTheme: 'costellazione' }
const keyFor = (userId: string) => `lifehub_preferences_${userId}`

export function readTheme(userId: string): ThemePreference {
  try {
    const saved = localStorage.getItem(keyFor(userId))
    if (!saved) return defaults
    const value = JSON.parse(saved) as Partial<ThemePreference>
    // Classic and custom themes have no world: do not fall back to the default one.
    const worldTheme = value.worldTheme ?? (value.preset && !(value.preset in WORLD_THEMES) ? undefined : value.mode && value.mode !== 'dark' ? undefined : value.preset ? undefined : defaults.worldTheme)
    return { ...defaults, ...value, worldTheme, preset: value.preset ?? (value.mode === 'light' ? 'paper' : value.mode === 'custom' ? 'custom' : 'costellazione') }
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
  const bg = world?.bg ?? value.background
  const light = luminance(bg) > 0.4
  const text = world?.text ?? (light ? '#18181B' : '#F4F4F5')
  const surface = world?.surface ?? mix(bg, '#FFFFFF', light ? 0.7 : 0.08)
  const action = world?.action ?? value.accent
  root.dataset.theme = light ? 'light' : 'dark'
  root.dataset.world = world ? world.id : 'custom'
  for (const [name, color] of Object.entries(buildPalette(bg, surface, text, action))) {
    root.style.setProperty(name, rgb(color).join(' '))
  }
}
