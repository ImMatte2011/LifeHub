export default function BrandMark({ size = 36 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true" className="shrink-0 drop-shadow-md">
    <defs>
      <linearGradient id={`lifehub-mark-${size}`} x1="5" y1="4" x2="43" y2="45" gradientUnits="userSpaceOnUse"><stop stopColor="#818CF8" /><stop offset="1" stopColor="#22D3EE" /></linearGradient>
      <linearGradient id={`lifehub-core-${size}`} x1="16" y1="14" x2="34" y2="35" gradientUnits="userSpaceOnUse"><stop stopColor="#FFFFFF" /><stop offset="1" stopColor="#C7D2FE" /></linearGradient>
    </defs>
    <rect x="2" y="2" width="44" height="44" rx="15" fill={`url(#lifehub-mark-${size})`} />
    <path d="M14 15.5 22 22m12-6.5L26 22m-4 4-8 6.5m12-6.5 8 6.5" stroke="white" strokeOpacity=".72" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="13" cy="14" r="4" fill="white" fillOpacity=".95" /><circle cx="35" cy="14" r="4" fill="white" fillOpacity=".95" />
    <circle cx="13" cy="34" r="4" fill="white" fillOpacity=".95" /><circle cx="35" cy="34" r="4" fill="white" fillOpacity=".95" />
    <circle cx="24" cy="24" r="8" fill="#3730A3" fillOpacity=".8" /><path d="M20 24h8m-4-4v8" stroke={`url(#lifehub-core-${size})`} strokeWidth="2.4" strokeLinecap="round" />
  </svg>
}
