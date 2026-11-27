/** Owner: UI. ChartSpec → ECharts option, Qala dark theme. Pure functions, no React. */
import * as echarts from 'echarts/core'
import type { ChartSeries, ChartSpec, Tone } from '@/types/contracts'
import { INK, SERIES_ORDER, TONE, TONE_SOFT, alpha } from '../tokens'
import { fmtNum } from '../format'

type Opt = Record<string, any>
interface BuildCtx {
  compact: boolean
  animate: boolean
  marks?: { value: number | string; label: string; tone?: Tone }[]
}

const FONT = '"Inter Variable", Inter, system-ui, sans-serif'
const MONO = '"JetBrains Mono Variable", ui-monospace, monospace'

const toneOf = (s: ChartSeries | undefined, i: number, fallback?: Tone): Tone =>
  s?.tone ?? fallback ?? SERIES_ORDER[i % SERIES_ORDER.length]

const vGrad = (top: string, bottom: string) =>
  new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: top },
    { offset: 1, color: bottom },
  ])
const hGrad = (left: string, right: string) =>
  new echarts.graphic.LinearGradient(0, 0, 1, 0, [
    { offset: 0, color: left },
    { offset: 1, color: right },
  ])

export function hasData(spec: ChartSpec): boolean {
  switch (spec.kind) {
    case 'sankey':
      return !!spec.links?.length
    case 'heatmap':
      return !!spec.matrix?.values?.length
    case 'gauge':
      return spec.value != null || !!spec.series?.[0]?.data?.length
    default:
      return !!spec.series?.some((s) => s.data?.length)
  }
}

const fmtAxis = (v: number) => fmtNum(v, 1)

function tooltip(ctx: BuildCtx, extra: Opt = {}): Opt {
  return {
    trigger: 'axis',
    confine: true,
    backgroundColor: 'rgba(11, 22, 29, 0.86)',
    borderColor: 'rgba(181, 200, 207, 0.16)',
    borderWidth: 1,
    padding: ctx.compact ? [6, 10] : [10, 14],
    textStyle: { color: INK[100], fontFamily: FONT, fontSize: ctx.compact ? 12 : 13 },
    extraCssText:
      'backdrop-filter: blur(18px) saturate(150%); -webkit-backdrop-filter: blur(18px) saturate(150%); border-radius: 14px; box-shadow: 0 18px 50px -12px rgba(0,0,0,.7); font-variant-numeric: tabular-nums;',
    axisPointer: {
      type: 'line',
      lineStyle: { color: alpha(INK[200], 0.35), width: 1, type: 'dashed' },
      shadowStyle: { color: alpha(INK[200], 0.05) },
    },
    valueFormatter: (v: unknown) => (typeof v === 'number' ? fmtNum(v, 2) : String(v ?? '—')),
    ...extra,
  }
}

function legend(ctx: BuildCtx, n: number): Opt | undefined {
  if (ctx.compact || n < 2) return undefined
  return {
    top: 0,
    left: 0,
    icon: 'roundRect',
    itemWidth: 10,
    itemHeight: 10,
    itemGap: 14,
    textStyle: { color: INK[200], fontFamily: FONT, fontSize: 12.5 },
    inactiveColor: INK[500],
  }
}

function grid(ctx: BuildCtx, hasLegend: boolean, horizontal = false): Opt {
  return {
    left: ctx.compact ? 2 : 4,
    right: ctx.compact ? 6 : horizontal ? 40 : 12,
    top: hasLegend ? 34 : ctx.compact ? 10 : 14,
    bottom: ctx.compact ? 2 : 4,
    containLabel: true,
  }
}

const axisLabel = (ctx: BuildCtx, extra: Opt = {}) => ({
  color: INK[300],
  fontFamily: FONT,
  fontSize: ctx.compact ? 10.5 : 12,
  hideOverlap: true,
  ...extra,
})

function catAxis(ctx: BuildCtx, data: (string | number)[] | undefined, extra: Opt = {}): Opt {
  return {
    type: 'category',
    data,
    boundaryGap: true,
    axisLine: { lineStyle: { color: alpha(INK[200], 0.14) } },
    axisTick: { show: false },
    axisLabel: axisLabel(ctx, { margin: 10 }),
    ...extra,
  }
}

function valAxis(ctx: BuildCtx, spec: ChartSpec, extra: Opt = {}): Opt {
  return {
    type: 'value',
    name: !ctx.compact && spec.unit ? spec.unit : undefined,
    nameTextStyle: { color: INK[400], fontFamily: FONT, fontSize: 11.5, align: 'left' },
    nameGap: 10,
    splitNumber: ctx.compact ? 3 : 4,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: axisLabel(ctx, { formatter: fmtAxis }),
    splitLine: { lineStyle: { color: alpha(INK[200], 0.07), type: [4, 4] } },
    ...extra,
  }
}

function anim(ctx: BuildCtx): Opt {
  return ctx.animate
    ? {
        animation: true,
        animationDuration: 1100,
        animationEasing: 'cubicOut',
        animationDurationUpdate: 600,
        animationEasingUpdate: 'cubicInOut',
      }
    : { animation: false }
}

function base(ctx: BuildCtx): Opt {
  return {
    backgroundColor: 'transparent',
    textStyle: { fontFamily: FONT, color: INK[200] },
    color: SERIES_ORDER.map((t) => TONE[t]),
    ...anim(ctx),
  }
}

function markLine(ctx: BuildCtx): Opt | undefined {
  if (!ctx.marks?.length) return undefined
  return {
    silent: true,
    symbol: 'none',
    data: ctx.marks.map((m) => ({
      xAxis: m.value,
      label: {
        formatter: m.label,
        color: TONE[m.tone ?? 'neutral'],
        fontFamily: MONO,
        fontSize: 11,
        position: 'end',
      },
      lineStyle: { color: alpha(TONE[m.tone ?? 'neutral'], 0.8), type: [5, 4], width: 1.5 },
    })),
  }
}

/** series data may be plain numbers aligned with x, or [x, y] pairs */
function isPairs(s: ChartSeries) {
  return Array.isArray(s.data?.[0])
}

// ───────────────────────────────────────────── kinds

function lineLike(spec: ChartSpec, ctx: BuildCtx, area: boolean): Opt {
  const series = spec.series ?? []
  const pairs = series.some(isPairs)
  const lg = legend(ctx, series.length)
  const many = series.length > 2
  return {
    ...base(ctx),
    tooltip: tooltip(ctx),
    legend: lg,
    grid: grid(ctx, !!lg),
    xAxis: pairs
      ? { ...catAxis(ctx, undefined), type: typeof (series[0]?.data?.[0] as any)?.[0] === 'number' ? 'value' : 'category', boundaryGap: false, splitLine: { show: false } }
      : catAxis(ctx, spec.x, { boundaryGap: false }),
    yAxis: valAxis(ctx, spec, { scale: !area }),
    series: series.map((s, i) => {
      const c = TONE[toneOf(s, i)]
      return {
        name: s.name,
        type: 'line',
        data: s.data,
        smooth: 0.35,
        showSymbol: false,
        symbol: 'circle',
        symbolSize: 7,
        connectNulls: false,
        lineStyle: { width: ctx.compact ? 2 : 2.6, color: c, shadowBlur: 14, shadowColor: alpha(c, 0.55), cap: 'round' },
        itemStyle: { color: c, borderColor: INK[900], borderWidth: 2 },
        emphasis: { focus: 'series', lineStyle: { width: 3.2 } },
        areaStyle:
          area || (series.length === 1 && !ctx.compact)
            ? { color: vGrad(alpha(c, area ? (many ? 0.22 : 0.38) : 0.16), alpha(c, 0)) }
            : undefined,
        markLine: i === 0 ? markLine(ctx) : undefined,
        animationDelay: (idx: number) => idx * 8 + i * 120,
      }
    }),
  }
}

function barLike(spec: ChartSpec, ctx: BuildCtx, stacked: boolean): Opt {
  const series = spec.series ?? []
  const x = spec.x ?? []
  const avgLen = x.length ? x.reduce<number>((a, v) => a + String(v).length, 0) / x.length : 0
  const horizontal = !stacked && x.length > 0 && x.length <= 10 && avgLen > 9
  const lg = legend(ctx, series.length)
  const cat = catAxis(ctx, x, horizontal ? { inverse: true, axisLabel: axisLabel(ctx, { width: 150, overflow: 'truncate' }) } : {})
  const val = valAxis(ctx, spec)
  return {
    ...base(ctx),
    tooltip: tooltip(ctx, { axisPointer: { type: 'shadow', shadowStyle: { color: alpha(INK[200], 0.05) } } }),
    legend: lg,
    grid: grid(ctx, !!lg, horizontal),
    xAxis: horizontal ? val : cat,
    yAxis: horizontal ? cat : val,
    series: series.map((s, i) => {
      const c = TONE[toneOf(s, i)]
      const last = i === series.length - 1
      const r = ctx.compact ? 4 : 7
      const radius = horizontal ? [0, r, r, 0] : stacked ? (last ? [r, r, 0, 0] : [0, 0, 0, 0]) : [r, r, 2, 2]
      return {
        name: s.name,
        type: 'bar',
        data: s.data,
        stack: stacked ? 'total' : undefined,
        barMaxWidth: horizontal ? 18 : 34,
        barGap: '18%',
        barCategoryGap: series.length > 1 ? '28%' : '38%',
        itemStyle: {
          borderRadius: radius,
          color: horizontal ? hGrad(alpha(c, 0.45), c) : vGrad(c, alpha(c, stacked ? 0.75 : 0.35)),
          shadowBlur: 12,
          shadowColor: alpha(c, 0.35),
        },
        emphasis: { itemStyle: { shadowBlur: 22, shadowColor: alpha(c, 0.7) } },
        label:
          horizontal && !ctx.compact && series.length === 1
            ? { show: true, position: 'right', color: INK[100], fontFamily: FONT, fontSize: 12, formatter: (p: any) => fmtNum(p.value, 1) }
            : undefined,
        animationDelay: (idx: number) => idx * 45 + i * 90,
      }
    }),
  }
}

function waterfall(spec: ChartSpec, ctx: BuildCtx): Opt {
  const s = spec.series?.[0]
  const raw = (s?.data ?? []).map((v) => (Array.isArray(v) ? Number(v[1]) : Number(v ?? 0)))
  const x = [...(spec.x ?? raw.map((_, i) => `#${i + 1}`))].map(String)
  const hasTotal = /итог|всего|total/i.test(x[x.length - 1] ?? '')
  const steps = hasTotal ? raw.slice(0, -1) : raw
  const total = steps.reduce((a, b) => a + b, 0)
  const cats = hasTotal ? x : [...x, 'Итого']
  const base: (number | string)[] = []
  const up: (number | string)[] = []
  const down: (number | string)[] = []
  let acc = 0
  steps.forEach((v) => {
    if (v >= 0) {
      base.push(acc)
      up.push(v)
      down.push('-')
    } else {
      base.push(acc + v)
      up.push('-')
      down.push(-v)
    }
    acc += v
  })
  base.push(0)
  up.push('-')
  down.push('-')
  const totals: (number | string)[] = cats.map((_, i) => (i === cats.length - 1 ? total : '-'))
  const c = TONE[s?.tone ?? 'money']
  const r = ctx.compact ? 4 : 7
  return {
    ...baseOpt(ctx),
    tooltip: tooltip(ctx, {
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: alpha(INK[200], 0.05) } },
      formatter: (ps: any[]) => {
        const p = ps.find((q) => q.seriesName !== '_base' && q.value !== '-')
        if (!p) return ''
        const sign = p.seriesName === 'down' ? '−' : ''
        return `<div style="font-weight:500">${p.name}</div><div style="font-size:15px;margin-top:2px">${sign}${fmtNum(p.value, 2)}${spec.unit ? ' ' + spec.unit : ''}</div>`
      },
    }),
    grid: grid(ctx, false),
    xAxis: catAxis(ctx, cats, { axisLabel: axisLabel(ctx, { interval: 0, width: 80, overflow: 'break', lineHeight: 14 }) }),
    yAxis: valAxis(ctx, spec),
    series: [
      { name: '_base', type: 'bar', stack: 'w', data: base, itemStyle: { color: 'transparent' }, emphasis: { disabled: true }, tooltip: { show: false } },
      {
        name: 'up',
        type: 'bar',
        stack: 'w',
        data: up,
        barCategoryGap: '30%',
        itemStyle: { borderRadius: r, color: vGrad(c, alpha(c, 0.4)), shadowBlur: 10, shadowColor: alpha(c, 0.3) },
        animationDelay: (i: number) => i * 140,
      },
      {
        name: 'down',
        type: 'bar',
        stack: 'w',
        data: down,
        itemStyle: { borderRadius: r, color: vGrad(TONE.success, alpha(TONE.success, 0.4)) },
        animationDelay: (i: number) => i * 140,
      },
      {
        name: 'Итого',
        type: 'bar',
        stack: 'w',
        data: totals,
        itemStyle: {
          borderRadius: r,
          color: vGrad(TONE_SOFT[s?.tone ?? 'money'], c),
          shadowBlur: 24,
          shadowColor: alpha(c, 0.6),
        },
        label: {
          show: !ctx.compact,
          position: 'top',
          color: TONE_SOFT[s?.tone ?? 'money'],
          fontFamily: FONT,
          fontWeight: 600,
          fontSize: 13,
          formatter: (p: any) => (p.value === '-' ? '' : fmtNum(p.value, 1)),
        },
        animationDelay: () => steps.length * 140 + 100,
      },
    ],
  }
}
const baseOpt = base

function sankey(spec: ChartSpec, ctx: BuildCtx): Opt {
  const nodes = (spec.nodes ?? []).map((n, i) => {
    const c = TONE[n.tone ?? SERIES_ORDER[i % SERIES_ORDER.length]]
    return { name: n.name, itemStyle: { color: c, borderColor: c, shadowBlur: 12, shadowColor: alpha(c, 0.5) } }
  })
  // nodes may be omitted — derive from links
  if (!nodes.length) {
    const names = new Set<string>()
    spec.links?.forEach((l) => (names.add(l.source), names.add(l.target)))
    ;[...names].forEach((name, i) => {
      const c = TONE[SERIES_ORDER[i % SERIES_ORDER.length]]
      nodes.push({ name, itemStyle: { color: c, borderColor: c, shadowBlur: 12, shadowColor: alpha(c, 0.5) } })
    })
  }
  return {
    ...base(ctx),
    tooltip: tooltip(ctx, { trigger: 'item' }),
    series: [
      {
        type: 'sankey',
        data: nodes,
        links: spec.links,
        left: 4,
        right: ctx.compact ? 70 : 120,
        top: 8,
        bottom: 8,
        nodeWidth: ctx.compact ? 8 : 12,
        nodeGap: ctx.compact ? 6 : 12,
        nodeAlign: 'justify',
        draggable: false,
        emphasis: { focus: 'adjacency', lineStyle: { opacity: 0.6 } },
        itemStyle: { borderRadius: 4 },
        lineStyle: { color: 'gradient', curveness: 0.5, opacity: 0.32 },
        label: { color: INK[100], fontFamily: FONT, fontSize: ctx.compact ? 10.5 : 12.5 },
      },
    ],
  }
}

function pie(spec: ChartSpec, ctx: BuildCtx): Opt {
  const s = spec.series ?? []
  let data: { name: string; value: number; tone?: Tone }[] = []
  if (s.length === 1 && spec.x?.length) {
    data = (s[0].data as (number | null)[]).map((v, i) => ({ name: String(spec.x![i]), value: Number(v ?? 0) }))
  } else if (s.length === 1 && isPairs(s[0])) {
    data = (s[0].data as [string | number, number][]).map(([n, v]) => ({ name: String(n), value: v }))
  } else {
    data = s.map((ser) => ({ name: ser.name, value: Number((ser.data as number[])[0] ?? 0), tone: ser.tone }))
  }
  const total = data.reduce((a, d) => a + d.value, 0)
  return {
    ...base(ctx),
    tooltip: tooltip(ctx, {
      trigger: 'item',
      formatter: (p: any) =>
        `<div style="font-weight:500">${p.name}</div><div style="font-size:15px;margin-top:2px">${fmtNum(p.value, 2)}${spec.unit ? ' ' + spec.unit : ''} <span style="color:${INK[300]}">· ${p.percent}%</span></div>`,
    }),
    legend: ctx.compact
      ? undefined
      : {
          orient: 'vertical',
          right: 0,
          top: 'middle',
          icon: 'circle',
          itemWidth: 9,
          itemHeight: 9,
          itemGap: 10,
          textStyle: { color: INK[200], fontFamily: FONT, fontSize: 12.5 },
        },
    graphic: [
      {
        type: 'text',
        left: ctx.compact ? 'center' : '27%',
        top: 'middle',
        style: {
          text: `${fmtNum(total, 1)}\n${spec.unit ?? 'всего'}`,
          fill: INK[100],
          font: `600 ${ctx.compact ? 14 : 20}px ${FONT}`,
          align: 'center',
          lineHeight: ctx.compact ? 16 : 24,
        },
      },
    ],
    series: [
      {
        type: 'pie',
        radius: ctx.compact ? ['55%', '85%'] : ['56%', '84%'],
        center: ctx.compact ? ['50%', '50%'] : ['30%', '50%'],
        padAngle: 2,
        itemStyle: { borderRadius: 8, borderColor: INK[900], borderWidth: 2 },
        label: { show: false },
        emphasis: { scale: true, scaleSize: 6, itemStyle: { shadowBlur: 24, shadowColor: 'rgba(0,0,0,.5)' } },
        data: data.map((d, i) => {
          const c = TONE[d.tone ?? SERIES_ORDER[i % SERIES_ORDER.length]]
          return { ...d, itemStyle: { color: vGrad(TONE_SOFT[d.tone ?? SERIES_ORDER[i % SERIES_ORDER.length]], c) } }
        }),
        animationType: 'scale',
        animationEasing: 'elasticOut',
      },
    ],
  }
}

function scatter(spec: ChartSpec, ctx: BuildCtx): Opt {
  const series = spec.series ?? []
  const lg = legend(ctx, series.length)
  return {
    ...base(ctx),
    tooltip: tooltip(ctx, {
      trigger: 'item',
      formatter: (p: any) =>
        `<div style="font-weight:500">${p.seriesName}</div><div style="margin-top:2px;color:${INK[200]}">${Array.isArray(p.value) ? p.value.map((v: number) => fmtNum(v, 2)).join(' · ') : fmtNum(p.value, 2)}</div>`,
    }),
    legend: lg,
    grid: grid(ctx, !!lg),
    xAxis: valAxis(ctx, { ...spec, unit: undefined }, { scale: true, splitLine: { show: false }, axisLine: { show: true, lineStyle: { color: alpha(INK[200], 0.14) } } }),
    yAxis: valAxis(ctx, spec, { scale: true }),
    series: series.map((s, i) => {
      const c = TONE[toneOf(s, i)]
      return {
        name: s.name,
        type: 'scatter',
        data: s.data,
        symbolSize: ctx.compact ? 8 : 13,
        itemStyle: { color: alpha(c, 0.85), borderColor: TONE_SOFT[toneOf(s, i)], borderWidth: 1, shadowBlur: 16, shadowColor: alpha(c, 0.7) },
        emphasis: { scale: 1.5 },
        markLine: i === 0 ? markLine(ctx) : undefined,
        animationDelay: (idx: number) => idx * 20,
      }
    }),
  }
}

function heatmap(spec: ChartSpec, ctx: BuildCtx): Opt {
  const m = spec.matrix!
  const vals = m.values.map((v) => v[2])
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const diverging = min < 0
  const lim = diverging ? Math.max(Math.abs(min), Math.abs(max), 0.01) : max
  const showLabels = !ctx.compact && m.x.length * m.y.length <= 100
  return {
    ...base(ctx),
    tooltip: tooltip(ctx, {
      trigger: 'item',
      formatter: (p: any) =>
        `<div style="color:${INK[300]};font-size:12px">${m.y[p.value[1]]} × ${m.x[p.value[0]]}</div><div style="font-size:16px;font-weight:600;margin-top:2px">${diverging ? 'r = ' : ''}${fmtNum(p.value[2], 2)}</div>`,
    }),
    grid: { left: 4, right: ctx.compact ? 4 : 64, top: 8, bottom: 4, containLabel: true },
    xAxis: {
      type: 'category',
      data: m.x,
      axisLine: { show: false },
      axisTick: { show: false },
      splitArea: { show: false },
      axisLabel: axisLabel(ctx, { rotate: m.x.length > 6 ? 35 : 0, width: 90, overflow: 'truncate', interval: 0 }),
    },
    yAxis: {
      type: 'category',
      data: m.y,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: axisLabel(ctx, { width: 120, overflow: 'truncate', interval: 0 }),
    },
    visualMap: {
      min: diverging ? -lim : 0,
      max: lim,
      calculable: false,
      orient: 'vertical',
      right: 0,
      top: 'middle',
      itemHeight: 140,
      itemWidth: 10,
      show: !ctx.compact,
      textStyle: { color: INK[300], fontFamily: FONT, fontSize: 11 },
      formatter: (v: number) => fmtNum(v, 1),
      inRange: {
        color: diverging
          ? [TONE.danger, alpha(TONE.danger, 0.45), INK[700], alpha(TONE.success, 0.45), TONE.success]
          : [INK[700], alpha(TONE.data, 0.5), TONE.data, TONE_SOFT.data],
      },
    },
    series: [
      {
        type: 'heatmap',
        data: m.values,
        itemStyle: { borderRadius: ctx.compact ? 3 : 7, borderColor: INK[900], borderWidth: ctx.compact ? 1.5 : 3 },
        label: {
          show: showLabels,
          color: INK[100],
          fontFamily: FONT,
          fontSize: 11,
          formatter: (p: any) => fmtNum(p.value[2], 2),
          textShadowBlur: 4,
          textShadowColor: 'rgba(0,0,0,.6)',
        },
        emphasis: { itemStyle: { borderColor: INK[100], borderWidth: 1.5, shadowBlur: 16, shadowColor: 'rgba(0,0,0,.6)' } },
        progressive: 0,
        animationDelay: (i: number) => i * 6,
      },
    ],
  }
}

function gauge(spec: ChartSpec, ctx: BuildCtx): Opt {
  const v = spec.value ?? Number((spec.series?.[0]?.data as number[])?.[0] ?? 0)
  const max = spec.max ?? 100
  const t: Tone = spec.series?.[0]?.tone ?? (v / max > 0.66 ? 'danger' : v / max > 0.4 ? 'warning' : 'success')
  const c = TONE[t]
  return {
    ...base(ctx),
    series: [
      {
        type: 'gauge',
        min: 0,
        max,
        startAngle: 215,
        endAngle: -35,
        radius: '92%',
        center: ['50%', '58%'],
        progress: {
          show: true,
          roundCap: true,
          width: ctx.compact ? 10 : 16,
          itemStyle: { color: hGrad(TONE_SOFT[t], c), shadowBlur: 18, shadowColor: alpha(c, 0.6) },
        },
        axisLine: { roundCap: true, lineStyle: { width: ctx.compact ? 10 : 16, color: [[1, alpha(INK[200], 0.08)]] } },
        pointer: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        anchor: { show: false },
        title: {
          show: !!spec.unit,
          offsetCenter: [0, ctx.compact ? '30%' : '28%'],
          color: INK[300],
          fontFamily: FONT,
          fontSize: ctx.compact ? 11 : 13,
        },
        detail: {
          valueAnimation: true,
          offsetCenter: [0, '-4%'],
          color: INK[50],
          fontFamily: FONT,
          fontWeight: 600,
          fontSize: ctx.compact ? 22 : 36,
          formatter: (x: number) => fmtNum(x, 1),
        },
        data: [{ value: v, name: spec.unit ?? '' }],
      },
    ],
  }
}

function histogram(spec: ChartSpec, ctx: BuildCtx): Opt {
  const s = spec.series?.[0]
  const c = TONE[s?.tone ?? 'ai']
  let cats: string[]
  let counts: number[]
  let centers: number[] = []
  if (spec.x?.length) {
    cats = spec.x.map(String)
    counts = (s?.data as number[]).map((v) => Number(v ?? 0))
  } else {
    const xs = (s?.data as (number | null)[]).filter((v): v is number => v != null && Number.isFinite(v))
    const lo = Math.min(...xs)
    const hi = Math.max(...xs)
    const k = Math.min(32, Math.max(8, Math.ceil(Math.log2(xs.length) + 1) * 2))
    const w = (hi - lo) / k || 1
    counts = Array(k).fill(0)
    xs.forEach((v) => counts[Math.min(k - 1, Math.floor((v - lo) / w))]++)
    centers = counts.map((_, i) => lo + w * (i + 0.5))
    cats = centers.map((v) => fmtNum(v, 1))
  }
  // map numeric marks to nearest bin index
  const marks = ctx.marks?.map((m) => {
    if (typeof m.value !== 'number' || !centers.length) return m
    let best = 0
    centers.forEach((cv, i) => {
      if (Math.abs(cv - (m.value as number)) < Math.abs(centers[best] - (m.value as number))) best = i
    })
    return { ...m, value: cats[best] }
  })
  return {
    ...base(ctx),
    tooltip: tooltip(ctx, { axisPointer: { type: 'shadow', shadowStyle: { color: alpha(INK[200], 0.05) } } }),
    grid: { ...grid(ctx, false), top: marks?.length ? 26 : grid(ctx, false).top },
    xAxis: catAxis(ctx, cats),
    yAxis: valAxis(ctx, { ...spec, unit: undefined }),
    series: [
      {
        name: s?.name ?? 'частота',
        type: 'bar',
        data: counts,
        barCategoryGap: '8%',
        itemStyle: { borderRadius: [5, 5, 1, 1], color: vGrad(c, alpha(c, 0.25)), shadowBlur: 10, shadowColor: alpha(c, 0.35) },
        markLine: markLine({ ...ctx, marks }),
        animationDelay: (i: number) => i * 25,
      },
    ],
  }
}

function radar(spec: ChartSpec, ctx: BuildCtx): Opt {
  const series = spec.series ?? []
  const names = (spec.x ?? []).map(String)
  const max = spec.max ?? 100
  const lg = legend(ctx, series.length)
  return {
    ...base(ctx),
    tooltip: tooltip(ctx, { trigger: 'item' }),
    legend: lg ? { ...lg, top: 'bottom' } : undefined,
    radar: {
      indicator: names.map((name) => ({ name, max })),
      radius: ctx.compact ? '66%' : '68%',
      center: ['50%', lg ? '46%' : '52%'],
      splitNumber: 4,
      shape: 'polygon',
      axisName: { color: INK[200], fontFamily: FONT, fontSize: ctx.compact ? 10.5 : 12.5 },
      axisNameGap: ctx.compact ? 4 : 8,
      splitLine: { lineStyle: { color: alpha(INK[200], 0.1) } },
      splitArea: { areaStyle: { color: [alpha(INK[200], 0.015), alpha(INK[200], 0.035)] } },
      axisLine: { lineStyle: { color: alpha(INK[200], 0.1) } },
    },
    series: [
      {
        type: 'radar',
        symbol: 'circle',
        symbolSize: ctx.compact ? 3 : 5,
        data: series.map((s, i) => {
          const c = TONE[toneOf(s, i, 'success')]
          return {
            name: s.name,
            value: s.data,
            lineStyle: { color: c, width: 2, shadowBlur: 12, shadowColor: alpha(c, 0.6) },
            itemStyle: { color: c },
            areaStyle: { color: new echarts.graphic.RadialGradient(0.5, 0.5, 1, [
              { offset: 0, color: alpha(c, 0.1) },
              { offset: 1, color: alpha(c, 0.45) },
            ]) },
          }
        }),
      },
    ],
  }
}

export function buildOption(spec: ChartSpec, ctx: BuildCtx): Opt {
  if (!hasData(spec)) return {}
  switch (spec.kind) {
    case 'line':
      return lineLike(spec, ctx, false)
    case 'area':
      return lineLike(spec, ctx, true)
    case 'bar':
      return barLike(spec, ctx, false)
    case 'stacked_bar':
      return barLike(spec, ctx, true)
    case 'waterfall':
      return waterfall(spec, ctx)
    case 'sankey':
      return sankey(spec, ctx)
    case 'pie':
      return pie(spec, ctx)
    case 'scatter':
      return scatter(spec, ctx)
    case 'heatmap':
      return heatmap(spec, ctx)
    case 'gauge':
      return gauge(spec, ctx)
    case 'histogram':
      return histogram(spec, ctx)
    case 'radar':
      return radar(spec, ctx)
    default:
      return lineLike(spec, ctx, false)
  }
}
