import { useEffect, useState } from 'react'
import { WorldThemeId } from './types'

export default function WorldBackground() {
  const [world, setWorld] = useState<WorldThemeId | 'custom'>(
    () => (document.documentElement.dataset.world as WorldThemeId) || 'costellazione',
  )

  useEffect(() => {
    const sync = () => setWorld((document.documentElement.dataset.world as WorldThemeId) || 'costellazione')
    window.addEventListener('lifehub-theme-change', sync)
    return () => window.removeEventListener('lifehub-theme-change', sync)
  }, [])

  if (world === 'quercia') {
    return (
      <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 h-full w-full opacity-[0.06]" preserveAspectRatio="none" viewBox="0 0 800 600">
        <path d="M0 120 Q 200 90 400 130 T 800 110 M0 260 Q 250 290 500 245 T 800 270 M0 420 Q 180 390 420 430 T 800 410" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    )
  }

  if (world === 'corallo') {
    return (
      <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 h-full w-full opacity-[0.08]" preserveAspectRatio="none" viewBox="0 0 800 600">
        <polygon points="120,0 220,0 320,600 160,600" fill="url(#ray)" />
        <polygon points="420,0 520,0 640,600 480,600" fill="url(#ray)" />
        <defs>
          <linearGradient id="ray" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#4FE0C8" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#4FE0C8" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
    )
  }

  if (world === 'mareggiata') {
    return (
      <svg aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-0 h-44 w-full opacity-20" preserveAspectRatio="none" viewBox="0 0 1200 160">
        <path d="M0 60 Q 300 10 600 60 T 1200 60 L 1200 0 L 0 0 Z" fill="#0A7E8C" fillOpacity="0.35" />
        <path d="M0 95 Q 300 45 600 95 T 1200 95 L 1200 0 L 0 0 Z" fill="#0A7E8C" fillOpacity="0.2" />
        <path d="M0 125 Q 300 85 600 125 T 1200 125 L 1200 0 L 0 0 Z" fill="#F4623A" fillOpacity="0.15" />
      </svg>
    )
  }

  if (world === 'alta-quota') {
    return (
      <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 h-full w-full opacity-[0.07]" preserveAspectRatio="none" viewBox="0 0 800 600">
        <ellipse cx="400" cy="300" rx="340" ry="210" fill="none" stroke="#2F5D7C" strokeWidth="1.5" />
        <ellipse cx="400" cy="300" rx="250" ry="150" fill="none" stroke="#2F5D7C" strokeWidth="1.5" />
        <ellipse cx="400" cy="300" rx="160" ry="90" fill="none" stroke="#2F5D7C" strokeWidth="1.5" />
      </svg>
    )
  }

  return null
}
