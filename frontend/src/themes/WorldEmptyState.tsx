import { WORLD_THEMES } from './worldThemes'
import { WorldThemeId } from './types'

export default function WorldEmptyState({
  message,
  actionLabel,
  onAction,
}: {
  message?: string
  actionLabel?: string
  onAction?: () => void
}) {
  const worldId = ((document.documentElement.dataset.world as WorldThemeId) || 'costellazione')
  const theme = WORLD_THEMES[worldId] ?? WORLD_THEMES.costellazione

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 p-10 text-center">
      <svg width="48" height="48" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.75" className="mb-3 text-indigo-400" aria-hidden="true">
        {worldId === 'quercia' ? (
          <path d="M24 40V22m0 0c0-8 8-12 14-10-1 7-6 12-14 10Zm0 0c0-7-7-11-12-9 1 6 5 10 12 9Z" />
        ) : worldId === 'corallo' ? (
          <path d="M10 34c2-10 8-16 14-16s12 6 14 16H10Zm7 0c1-6 4-10 7-10s6 4 7 10" />
        ) : worldId === 'mareggiata' ? (
          <path d="M24 8c5 7 6 18 3 28H21c-3-10-2-21 3-28ZM10 38c6-2 22-2 28 0" />
        ) : worldId === 'alta-quota' ? (
          <path d="M8 38 20 14l8 12 5-7 7 19H8Z" />
        ) : (
          <>
            <circle cx="12" cy="30" r="2.5" />
            <circle cx="24" cy="14" r="3" />
            <circle cx="36" cy="26" r="2.5" />
            <path d="M14 28 22 16m4 0 8 8" />
          </>
        )}
      </svg>
      <p className="text-sm text-zinc-300">{message || theme.emptyLabel}</p>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500">
          {actionLabel}
        </button>
      )}
    </div>
  )
}
