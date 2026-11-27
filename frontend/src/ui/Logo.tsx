/** Owner: UI. Qala AI mark — "dawn over the city": a sun with the city skyline cut out of it (also reads as a bar chart). */
import { useId } from 'react'

export default function Logo({ size = 32, color = 'currentColor', className }: { size?: number; color?: string; className?: string }) {
  const id = useId()
  return (
    <svg aria-hidden viewBox="60 60 280 280" width={size} height={size} className={className} style={{ color: 'var(--color-green)' }}>
      <mask id={id}>
        <rect x="0" y="0" width="400" height="400" fill="#fff" />
        <rect x="120" y="214" width="44" height="240" rx="12" fill="#000" />
        <rect x="178" y="146" width="44" height="300" rx="12" fill="#000" />
        <rect x="236" y="244" width="44" height="220" rx="12" fill="#000" />
      </mask>
      <circle cx="200" cy="200" r="140" fill={color} mask={`url(#${id})`} />
    </svg>
  )
}
