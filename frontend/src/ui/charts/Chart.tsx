import { lazy, Suspense } from 'react'
import { cn } from '@/lib/utils'
import type { ChartProps } from './ChartRenderer'

export type { ChartMark, ChartProps } from './ChartRenderer'

const ChartRenderer = lazy(() => import('./ChartRenderer'))

export default function Chart(props: ChartProps) {
  const height = props.height ?? (props.compact ? 150 : 240)
  return (
    <Suspense fallback={<div aria-busy="true" className={cn('rounded-md bg-paper', props.className)} style={{ height }} />}>
      <ChartRenderer {...props} />
    </Suspense>
  )
}
