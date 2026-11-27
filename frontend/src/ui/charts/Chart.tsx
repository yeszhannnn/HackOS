/** Owner: UI. Renders a ChartSpec with ECharts in the Qala light theme (no animation). Signature is shared — keep it stable. */
import { memo, useMemo } from 'react'
import ReactEChartsCore from 'echarts-for-react/lib/core'
import * as echarts from 'echarts/core'
import {
  LineChart,
  BarChart,
  PieChart,
  ScatterChart,
  HeatmapChart,
  GaugeChart,
  RadarChart,
  SankeyChart,
} from 'echarts/charts'
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  MarkLineComponent,
  MarkAreaComponent,
  RadarComponent,
  GraphicComponent,
} from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { ChartSpec, Tone } from '@/types/contracts'
import { cn } from '@/lib/utils'
import { buildOption, hasData } from './options'

echarts.use([
  LineChart,
  BarChart,
  PieChart,
  ScatterChart,
  HeatmapChart,
  GaugeChart,
  RadarChart,
  SankeyChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  MarkLineComponent,
  MarkAreaComponent,
  RadarComponent,
  GraphicComponent,
  CanvasRenderer,
])

export interface ChartMark {
  value: number | string
  label: string
  tone?: Tone
}

export interface ChartProps {
  spec: ChartSpec
  height?: number
  compact?: boolean // small inline version (chat bubbles, map callouts)
  className?: string
  /** optional vertical markers (e.g. p10/p50/p90 on a histogram) — additive, optional */
  marks?: ChartMark[]
  /** hide the DOM title row (when the parent already shows it) */
  hideHeader?: boolean
}

function Chart({ spec, height, compact = false, className, marks, hideHeader }: ChartProps) {
  const base = height ?? (compact ? 150 : 240)
  // horizontal bar charts (few long category names) need a row per category
  const xs = spec.x ?? []
  const avgLen = xs.length ? xs.reduce<number>((acc, v) => acc + String(v).length, 0) / xs.length : 0
  const horizontal = spec.kind === 'bar' && xs.length > 0 && xs.length <= 10 && avgLen > 9
  const h = horizontal ? Math.max(base, xs.length * (compact ? 26 : 34) + 24) : base
  const option = useMemo(
    () => buildOption(spec, { compact, marks }),
    [spec, compact, marks],
  )
  const ok = hasData(spec)

  return (
    <figure className={cn('relative flex min-w-0 flex-col', className)}>
      {!hideHeader && (spec.title || spec.subtitle) && (
        <figcaption className={cn('flex flex-col gap-0.5', compact ? 'mb-1' : 'mb-2')}>
          {spec.title && (
            <span className={cn('text-ink', compact ? 'text-label' : 'text-h2')}>
              {spec.title}
              {spec.unit && !compact && <span className="ml-1.5 text-body font-normal text-ink-45">{spec.unit}</span>}
            </span>
          )}
          {spec.subtitle && !compact && <span className="text-caption text-ink-70">{spec.subtitle}</span>}
        </figcaption>
      )}
      {ok ? (
        <ReactEChartsCore
          echarts={echarts}
          option={option}
          notMerge
          lazyUpdate
          style={{ height: h, width: '100%' }}
          opts={{ renderer: 'canvas' }}
        />
      ) : (
        <div
          className="flex items-center justify-center rounded-md border border-dashed border-line-strong text-body text-ink-45"
          style={{ height: h }}
        >
          Нет данных для графика
        </div>
      )}
      {spec.source && (
        <span
          className={cn(
            'mt-2 truncate text-caption text-ink-45',
          )}
          title={spec.source}
        >
          источник: {spec.source}
        </span>
      )}
    </figure>
  )
}

export default memo(Chart)
