/** Owner: UI. Renders a ChartSpec with ECharts in the Qala theme. Signature is shared — keep it stable. */
import type { ChartSpec } from '@/types/contracts'

export interface ChartProps {
  spec: ChartSpec
  height?: number
  compact?: boolean // small inline version (chat bubbles, map callouts)
  className?: string
}

export default function Chart({ spec, height = 220, className }: ChartProps) {
  return (
    <div className={className} style={{ height }}>
      {spec.title}
    </div>
  )
}
