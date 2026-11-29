export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <g stroke="#2d2dd0" strokeWidth="3" strokeLinecap="round">
        <path d="M5 13v6" /><path d="M10 8v16" /><path d="M16 3v26" /><path d="M22 9v14" /><path d="M27 13v6" />
      </g>
    </svg>
  )
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 750, fontSize: size * 0.85, letterSpacing: '-0.02em', color: 'var(--text)' }}>
      <LogoMark size={size} />
      SummyAI
    </span>
  )
}
