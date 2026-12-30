export default function ExplainButton({
  loading = false,
  onClick,
  label = 'Explain',
}: {
  loading?: boolean
  onClick: () => void
  label?: string
}) {
  return (
    <button
      type="button"
      data-explain-btn="true"
      onClick={onClick}
      disabled={loading}
      className="group relative inline-flex items-center justify-center overflow-hidden rounded-full border border-sky-400/25 bg-slate-950 px-3 py-0.5 text-[11px] font-medium text-sky-100 transition hover:border-sky-300/50 disabled:opacity-60"
    >
      {/* Cosmic nebula cloud layers */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-2 -top-2 h-7 w-7 rounded-full bg-sky-500/45 blur-md transition-transform duration-700 group-hover:translate-x-1.5 group-hover:scale-125"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-2 -right-2 h-7 w-8 rounded-full bg-indigo-500/50 blur-md transition-transform duration-700 group-hover:-translate-x-1.5 group-hover:scale-125"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,_rgba(56,189,248,0.28),_transparent_60%),radial-gradient(circle_at_75%_70%,_rgba(139,92,246,0.28),_transparent_60%)]"
      />
      {/* Subtle star dust */}
      <span aria-hidden="true" className="pointer-events-none absolute left-2 top-1 h-0.5 w-0.5 rounded-full bg-white/80" />
      <span aria-hidden="true" className="pointer-events-none absolute right-2.5 bottom-1 h-0.5 w-0.5 rounded-full bg-sky-200/80" />
      <span className="relative z-10 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
        {loading ? '…' : label}
      </span>
    </button>
  )
}
