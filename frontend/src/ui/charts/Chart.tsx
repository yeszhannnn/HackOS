/** Owner: UI. Renders a ChartSpec with ECharts in the Qala "Aurora Steppe" theme. Signature is shared — keep it stable. */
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

const reduceMotion =
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function Chart({ spec, height, compact = false, className, marks, hideHeader }: ChartProps) {
  const h = height ?? (compact ? 150 : 240)
  const option = useMemo(
    () => buildOption(spec, { compact, marks, animate: !reduceMotion }),
    [spec, compact, marks],
  )
  const ok = hasData(spec)

  return (
    <figure className={cn('relative flex min-w-0 flex-col', className)}>
      {!hideHeader && (spec.title || spec.subtitle) && (
        <figcaption className={cn('flex flex-col gap-0.5', compact ? 'mb-1' : 'mb-2')}>
          {spec.title && (
            <span className={cn('font-medium text-ink-100', compact ? 'text-[13px] leading-tight' : 'text-[15px]')}>
              {spec.title}
              {spec.unit && !compact && <span className="ml-1.5 text-ink-300 font-normal">· {spec.unit}</span>}
            </span>
          )}
          {spec.subtitle && !compact && <span className="text-[13px] text-ink-300">{spec.subtitle}</span>}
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
          className="flex items-center justify-center rounded-2xl border border-dashed border-ink-600/60 text-[14px] text-ink-300"
          style={{ height: h }}
        >
          Нет данных для графика
        </div>
      )}
      {spec.source && (
        <span
          className={cn(
            'mt-1.5 truncate font-mono text-ink-400',
            compact ? 'text-[10.5px]' : 'text-[11.5px]',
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
