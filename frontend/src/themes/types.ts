export type WorldThemeId = 'costellazione' | 'quercia' | 'corallo' | 'mareggiata' | 'alta-quota'

export interface WorldThemeTokens {
  id: WorldThemeId
  name: string
  tagline: string
  mode: 'dark' | 'light'
  bg: string
  surface: string
  text: string
  action: string
  accent: string
  aiLabel: string
  emptyLabel: string
}
