/**
 * Owner: UI. ChartSpec → ECharts option in the Qala light theme. Pure functions, no React.
 * Rules (design/DESIGN_SYSTEM.md): two colours (ink ramp + green), no gradients, no glow,
 * no animation — a chart shows the final truth immediately.
 */
import type { ChartSeries, ChartSpec, Tone } from '@/types/contracts'
import { C, RAMP, alpha } from '../tokens'
import { fmtNum } from '../format'

type Opt = Record<string, any>
interface BuildCtx {
  compact: boolean
  /** kept for API compatibility; charts never animate */
  animate?: boolean
  marks?: { value: number | string; label: string; tone?: Tone }[]
}

const FONT = '"Golos Text", system-ui, sans-serif'
const NEUTRALS = [C.ink, C.ink45, C.ink20, C.lineStrong]
const MIXED = [C.ink, C.green, C.ink45, C.greenLine, C.ink20]

const isGreen = (t?: Tone) => t === 'success' || t === 'ai'

/** Colour for series i: green only where the data says "solution / system", otherwise the ink ramp. */
function colourOf(series: ChartSeries[], i: number): string {
  const s = series[i]
  if (isGreen(s?.tone)) return C.green
  const anyGreen = series.some((x) => isGreen(x.tone))
  const palette = anyGreen ? NEUTRALS : MIXED
  // index among the non-green series so neutrals stay in order
  const k = anyGreen ? series.slice(0, i).filter((x) => !isGreen(x.tone)).length : i
  return palette[k % palette.length]
}

const markColour = (t?: Tone) => (isGreen(t) ? C.green : C.ink70)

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

/** wrap a label on word boundaries (never mid-word), at most 3 lines */
function wrapWords(text: string, max: number): string {
  const lines: string[] = []
  let cur = ''
  for (const w of String(text).split(/\s+/)) {
    if (cur && (cur + ' ' + w).length > max) {
      lines.push(cur)
      cur = w
    } else cur = cur ? `${cur} ${w}` : w
  }
  if (cur) lines.push(cur)
  return lines.length > 3 ? [...lines.slice(0, 2), lines.slice(2).join(' ')].join('\n') : lines.join('\n')
}

function tooltip(ctx: BuildCtx, extra: Opt = {}): Opt {
  return {
    trigger: 'axis',
    confine: true,
    backgroundColor: C.card,
    borderColor: C.line,
    borderWidth: 1,
    padding: ctx.compact ? [6, 10] : [10, 14],
    textStyle: { color: C.ink, fontFamily: FONT, fontSize: 13 },
    extraCssText: `border-radius: 14px; box-shadow: 0 4px 12px ${alpha(C.ink, 0.07)}; font-variant-numeric: tabular-nums;`,
    axisPointer: {
      type: 'line',
      lineStyle: { color: C.lineStrong, width: 1 },
      shadowStyle: { color: alpha(C.ink, 0.03) },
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
    icon: 'circle',
    itemWidth: 8,
    itemHeight: 8,
    itemGap: 16,
    textStyle: { color: C.ink70, fontFamily: FONT, fontSize: 13 },
    inactiveColor: C.ink20,
  }
}

function grid(ctx: BuildCtx, hasLegend: boolean, horizontal = false): Opt {
  return {
    left: ctx.compact ? 2 : 4,
    right: ctx.compact ? 6 : horizontal ? 44 : 12,
    top: hasLegend ? 56 : ctx.compact ? 10 : 22,
    bottom: ctx.compact ? 2 : 4,
    containLabel: true,
  }
}

const axisLabel = (ctx: BuildCtx, extra: Opt = {}) => ({
  color: C.ink45,
  fontFamily: FONT,
  fontSize: ctx.compact ? 11 : 12,
  hideOverlap: true,
  ...extra,
})

function catAxis(ctx: BuildCtx, data: (string | number)[] | undefined, extra: Opt = {}): Opt {
  return {
    type: 'category',
    data,
    boundaryGap: true,
    axisLine: { lineStyle: { color: C.line } },
    axisTick: { show: false },
    axisLabel: axisLabel(ctx, { margin: 10 }),
    ...extra,
  }
}

function valAxis(ctx: BuildCtx, spec: ChartSpec, extra: Opt = {}): Opt {
  return {
    type: 'value',
    name: !ctx.compact && spec.unit ? spec.unit : undefined,
    nameTextStyle: { color: C.ink45, fontFamily: FONT, fontSize: 12, align: 'left' },
    nameGap: 10,
    splitNumber: ctx.compact ? 3 : 4,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: axisLabel(ctx, { formatter: fmtAxis }),
    splitLine: { lineStyle: { color: C.line, type: 'solid' } },
    ...extra,
  }
}

function base(): Opt {
  return {
    backgroundColor: 'transparent',
    textStyle: { fontFamily: FONT, color: C.ink70 },
    color: MIXED,
    animation: false,
  }
}

function markLine(ctx: BuildCtx): Opt | undefined {
  if (!ctx.marks?.length) return undefined
  return {
    silent: true,
    symbol: 'none',
    data: ctx.marks.map((m) => ({
      xAxis: m.value,
      label: { formatter: m.label, color: markColour(m.tone), fontFamily: FONT, fontSize: 12, fontWeight: 600, position: 'end' },
      lineStyle: { color: markColour(m.tone), type: [4, 4], width: 1.5 },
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
  return {
    ...base(),
    tooltip: tooltip(ctx),
    legend: lg,
    grid: grid(ctx, !!lg),
    xAxis: pairs
      ? { ...catAxis(ctx, undefined), type: typeof (series[0]?.data?.[0] as any)?.[0] === 'number' ? 'value' : 'category', boundaryGap: false, splitLine: { show: false } }
      : catAxis(ctx, spec.x, { boundaryGap: false }),
    yAxis: valAxis(ctx, spec, { scale: !area }),
    series: series.map((s, i) => {
      const c = colourOf(series, i)
      return {
        name: s.name,
        type: 'line',
        data: s.data,
        smooth: 0.2,
        showSymbol: false,
        symbol: 'circle',
        symbolSize: 7,
        connectNulls: false,
        lineStyle: { width: ctx.compact ? 1.75 : 2, color: c, cap: 'round' },
        itemStyle: { color: c, borderColor: C.card, borderWidth: 2 },
        emphasis: { focus: 'series' },
        areaStyle: area || (series.length === 1 && !ctx.compact) ? { color: alpha(c, area ? 0.1 : 0.06) } : undefined,
        markLine: i === 0 ? markLine(ctx) : undefined,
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
  const cat = catAxis(ctx, x, horizontal ? { inverse: true, axisLabel: axisLabel(ctx, ctx.compact ? { width: 120, overflow: 'truncate', hideOverlap: false, interval: 0 } : { width: 170, overflow: 'break', lineHeight: 15, hideOverlap: false, interval: 0 }) } : {})
  const val = valAxis(ctx, spec)
  const r = ctx.compact ? 4 : 6
  return {
    ...base(),
    tooltip: tooltip(ctx, { axisPointer: { type: 'shadow', shadowStyle: { color: alpha(C.ink, 0.03) } } }),
    legend: lg,
    grid: grid(ctx, !!lg, horizontal),
    xAxis: horizontal ? val : cat,
    yAxis: horizontal ? cat : val,
    series: series.map((s, i) => {
      const c = colourOf(series, i)
      const last = i === series.length - 1
      const radius = horizontal ? [0, r, r, 0] : stacked ? (last ? [r, r, 0, 0] : [0, 0, 0, 0]) : [r, r, 0, 0]
      return {
        name: s.name,
        type: 'bar',
        data: s.data,
        stack: stacked ? 'total' : undefined,
        barMaxWidth: horizontal ? 16 : 28,
        barGap: '20%',
        barCategoryGap: series.length > 1 ? '30%' : '40%',
        itemStyle: { borderRadius: radius, color: c },
        emphasis: { itemStyle: { color: c, opacity: 0.85 } },
        label:
          horizontal && !ctx.compact && series.length === 1
            ? { show: true, position: 'right', color: C.ink, fontFamily: FONT, fontSize: 12, fontWeight: 600, formatter: (p: any) => fmtNum(p.value, 1) }
            : undefined,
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
  const baseS: (number | string)[] = []
  const up: (number | string)[] = []
  const down: (number | string)[] = []
  let acc = 0
  steps.forEach((v) => {
    if (v >= 0) {
      baseS.push(acc)
      up.push(v)
      down.push('-')
    } else {
      baseS.push(acc + v)
      up.push('-')
      down.push(-v)
    }
    acc += v
  })
  baseS.push(0)
  up.push('-')
  down.push('-')
  const totals: (number | string)[] = cats.map((_, i) => (i === cats.length - 1 ? total : '-'))
  const r = ctx.compact ? 4 : 6
  return {
    ...base(),
    tooltip: tooltip(ctx, {
      trigger: 'axis',
      axisPointer: { type: 'shadow', shadowStyle: { color: alpha(C.ink, 0.03) } },
      formatter: (ps: any[]) => {
        const p = ps.find((q) => q.seriesName !== '_base' && q.value !== '-')
        if (!p) return ''
        const sign = p.seriesName === 'down' ? '−' : ''
        return `<div style="color:${C.ink70}">${p.name}</div><div style="font-size:15px;font-weight:600;margin-top:2px">${sign}${fmtNum(p.value, 2)}${spec.unit ? ' ' + spec.unit : ''}</div>`
      },
    }),
    grid: { ...grid(ctx, false), top: ctx.compact ? 14 : 24 },
    xAxis: catAxis(ctx, cats, { axisLabel: axisLabel(ctx, { interval: 0, lineHeight: 15, hideOverlap: false, formatter: (v: string) => wrapWords(v, ctx.compact ? 10 : 13) }) }),
    yAxis: valAxis(ctx, spec),
    series: [
      { name: '_base', type: 'bar', stack: 'w', data: baseS, itemStyle: { color: 'transparent' }, emphasis: { disabled: true }, tooltip: { show: false } },
      { name: 'up', type: 'bar', stack: 'w', data: up, barCategoryGap: '34%', itemStyle: { borderRadius: r, color: C.ink20 } },
      { name: 'down', type: 'bar', stack: 'w', data: down, itemStyle: { borderRadius: r, color: C.green } },
      {
        name: 'Итого',
        type: 'bar',
        stack: 'w',
        data: totals,
        itemStyle: { borderRadius: r, color: C.ink },
        label: {
          show: !ctx.compact,
          position: 'top',
          color: C.ink,
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: 13,
          formatter: (p: any) => (p.value === '-' ? '' : fmtNum(p.value, 1)),
        },
      },
    ],
  }
}

function sankey(spec: ChartSpec, ctx: BuildCtx): Opt {
  const names: string[] = spec.nodes?.length ? spec.nodes.map((n) => n.name) : []
  if (!names.length) {
    const set = new Set<string>()
    spec.links?.forEach((l) => (set.add(l.source), set.add(l.target)))
    names.push(...set)
  }
  const toneByName = new Map(spec.nodes?.map((n) => [n.name, n.tone]))
  const nodes = names.map((name) => {
    const c = isGreen(toneByName.get(name)) ? C.green : C.ink70
    return { name, itemStyle: { color: c, borderColor: c } }
  })
  return {
    ...base(),
    tooltip: tooltip(ctx, { trigger: 'item' }),
    series: [
      {
        type: 'sankey',
        data: nodes,
        links: spec.links,
        left: 4,
        right: ctx.compact ? 70 : 130,
        top: 8,
        bottom: 8,
        nodeWidth: ctx.compact ? 8 : 10,
        nodeGap: ctx.compact ? 6 : 12,
        nodeAlign: 'justify',
        draggable: false,
        emphasis: { focus: 'adjacency', lineStyle: { opacity: 0.4 } },
        itemStyle: { borderRadius: 4 },
        lineStyle: { color: C.ink20, curveness: 0.5, opacity: 0.35 },
        label: { color: C.ink, fontFamily: FONT, fontSize: ctx.compact ? 11 : 13 },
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
    ...base(),
    tooltip: tooltip(ctx, {
      trigger: 'item',
      formatter: (p: any) =>
        `<div style="color:${C.ink70}">${p.name}</div><div style="font-size:15px;font-weight:600;margin-top:2px">${fmtNum(p.value, 2)}${spec.unit ? ' ' + spec.unit : ''} <span style="color:${C.ink45};font-weight:400">· ${p.percent}%</span></div>`,
    }),
    legend: ctx.compact
      ? undefined
      : {
          orient: 'vertical',
          right: 0,
          top: 'middle',
          icon: 'circle',
          itemWidth: 8,
          itemHeight: 8,
          itemGap: 10,
          textStyle: { color: C.ink70, fontFamily: FONT, fontSize: 13 },
        },
    graphic: [
      {
        type: 'text',
        left: ctx.compact ? 'center' : '27%',
        top: 'middle',
        style: {
          text: `${fmtNum(total, 1)}\n${spec.unit ?? 'всего'}`,
          fill: C.ink,
          font: `700 ${ctx.compact ? 14 : 20}px ${FONT}`,
          align: 'center',
          lineHeight: ctx.compact ? 16 : 24,
        },
      },
    ],
    series: [
      {
        type: 'pie',
        radius: ctx.compact ? ['55%', '85%'] : ['58%', '84%'],
        center: ctx.compact ? ['50%', '50%'] : ['30%', '50%'],
        padAngle: 1.5,
        itemStyle: { borderRadius: 6, borderColor: C.card, borderWidth: 2 },
        label: { show: false },
        emphasis: { scale: false },
        data: data.map((d, i) => ({ ...d, itemStyle: { color: isGreen(d.tone) ? C.green : MIXED[i % MIXED.length] } })),
      },
    ],
  }
}

/** true when positive values span more than ~1.5 orders of magnitude → log axis reads better */
function wideRange(vals: number[]): boolean {
  const pos = vals.filter((v) => Number.isFinite(v) && v > 0)
  if (pos.length < 3 || pos.length !== vals.filter(Number.isFinite).length) return false
  return Math.max(...pos) / Math.min(...pos) > 30
}

function logFloor(vals: number[]): number {
  const pos = vals.filter((v) => Number.isFinite(v) && v > 0)
  return Math.pow(10, Math.floor(Math.log10(Math.min(...pos))))
}

function scatter(spec: ChartSpec, ctx: BuildCtx): Opt {
  const series = spec.series ?? []
  const lg = legend(ctx, series.length)
  const xs = series.flatMap((s) => (s.data as any[]).map((p) => (Array.isArray(p) ? Number(p[0]) : NaN)))
  const logX = wideRange(xs)
  return {
    ...base(),
    tooltip: tooltip(ctx, {
      trigger: 'item',
      formatter: (p: any) => {
        const v = Array.isArray(p.value) ? p.value : [p.value]
        const name = v.length > 2 && typeof v[2] === 'string' ? `<div style="font-weight:600;max-width:260px;white-space:normal">${v[2]}</div>` : ''
        return `${name}<div style="color:${C.ink70};margin-top:2px">${p.seriesName}</div><div style="margin-top:2px">${v
          .slice(0, 2)
          .map((x: number) => fmtNum(x, 2))
          .join(' · ')}</div>`
      },
    }),
    legend: lg,
    grid: grid(ctx, !!lg),
    xAxis: valAxis(
      ctx,
      { ...spec, unit: undefined },
      logX
        ? { type: 'log', logBase: 10, min: logFloor(xs), splitLine: { show: false }, axisLine: { show: true, lineStyle: { color: C.line } } }
        : { scale: true, splitLine: { show: false }, axisLine: { show: true, lineStyle: { color: C.line } } },
    ),
    yAxis: valAxis(ctx, spec, { scale: true }),
    series: series.map((s, i) => {
      const c = colourOf(series, i)
      return {
        name: s.name,
        type: 'scatter',
        data: s.data,
        symbolSize: ctx.compact ? 8 : 12,
        itemStyle: { color: c, borderColor: C.card, borderWidth: 1.5 },
        emphasis: { scale: 1.3 },
        markLine: i === 0 ? markLine(ctx) : undefined,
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
  const showLabels = !ctx.compact && m.x.length * m.y.length <= 64
  return {
    ...base(),
    tooltip: tooltip(ctx, {
      trigger: 'item',
      formatter: (p: any) =>
        `<div style="color:${C.ink70}">${m.y[p.value[1]]} × ${m.x[p.value[0]]}</div><div style="font-size:15px;font-weight:600;margin-top:2px">${diverging ? 'r = ' : ''}${fmtNum(p.value[2], 2)}</div>`,
    }),
    grid: { left: 4, right: ctx.compact ? 4 : 56, top: 8, bottom: 4, containLabel: true },
    xAxis: {
      type: 'category',
      data: m.x,
      axisLine: { show: false },
      axisTick: { show: false },
      splitArea: { show: false },
      axisLabel: axisLabel(ctx, { rotate: m.x.length > 6 ? 35 : 0, interval: 0, hideOverlap: false }),
    },
    yAxis: {
      type: 'category',
      data: m.y,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: axisLabel(ctx, { interval: 0, hideOverlap: false }),
    },
    visualMap: {
      min: diverging ? -lim : 0,
      max: lim,
      calculable: false,
      orient: 'vertical',
      right: 0,
      top: 'middle',
      itemHeight: 140,
      itemWidth: 8,
      show: !ctx.compact,
      textStyle: { color: C.ink45, fontFamily: FONT, fontSize: 12 },
      formatter: (v: number) => fmtNum(v, 1),
      inRange: { color: diverging ? [C.ink70, C.ink20, C.paper, C.greenLine, C.green] : RAMP },
    },
    series: [
      {
        type: 'heatmap',
        data: m.values,
        itemStyle: { borderRadius: ctx.compact ? 3 : 6, borderColor: C.card, borderWidth: ctx.compact ? 1.5 : 3 },
        label: {
          show: showLabels,
          color: C.ink,
          fontFamily: FONT,
          fontSize: 11,
          formatter: (p: any) => fmtNum(p.value[2], 2),
        },
        emphasis: { itemStyle: { borderColor: C.ink, borderWidth: 1.5 } },
        progressive: 0,
      },
    ],
  }
}

function gauge(spec: ChartSpec, ctx: BuildCtx): Opt {
  const v = spec.value ?? Number((spec.series?.[0]?.data as number[])?.[0] ?? 0)
  const max = spec.max ?? 100
  const c = isGreen(spec.series?.[0]?.tone) ? C.green : C.ink
  return {
    ...base(),
    series: [
      {
        type: 'gauge',
        min: 0,
        max,
        startAngle: 215,
        endAngle: -35,
        radius: '92%',
        center: ['50%', '58%'],
        progress: { show: true, roundCap: true, width: ctx.compact ? 8 : 12, itemStyle: { color: c } },
        axisLine: { roundCap: true, lineStyle: { width: ctx.compact ? 8 : 12, color: [[1, C.line]] } },
        pointer: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        anchor: { show: false },
        title: { show: !!spec.unit, offsetCenter: [0, ctx.compact ? '30%' : '28%'], color: C.ink45, fontFamily: FONT, fontSize: ctx.compact ? 11 : 13 },
        detail: {
          valueAnimation: false,
          offsetCenter: [0, '-4%'],
          color: C.ink,
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: ctx.compact ? 22 : 34,
          formatter: (x: number) => fmtNum(x, 1),
        },
        data: [{ value: v, name: spec.unit ?? '' }],
      },
    ],
  }
}

function histogram(spec: ChartSpec, ctx: BuildCtx): Opt {
  const s = spec.series?.[0]
  const c = isGreen(s?.tone) ? C.green : C.ink45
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
  // map numeric marks to the nearest bin index
  const marks = ctx.marks?.map((m) => {
    if (typeof m.value !== 'number' || !centers.length) return m
    let best = 0
    centers.forEach((cv, i) => {
      if (Math.abs(cv - (m.value as number)) < Math.abs(centers[best] - (m.value as number))) best = i
    })
    return { ...m, value: cats[best] }
  })
  return {
    ...base(),
    tooltip: tooltip(ctx, { axisPointer: { type: 'shadow', shadowStyle: { color: alpha(C.ink, 0.03) } } }),
    grid: { ...grid(ctx, false), top: marks?.length ? 28 : grid(ctx, false).top },
    xAxis: catAxis(ctx, cats),
    yAxis: valAxis(ctx, { ...spec, unit: undefined }),
    series: [
      {
        name: s?.name ?? 'частота',
        type: 'bar',
        data: counts,
        barCategoryGap: '10%',
        itemStyle: { borderRadius: [4, 4, 0, 0], color: c },
        markLine: markLine({ ...ctx, marks }),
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
    ...base(),
    tooltip: tooltip(ctx, { trigger: 'item' }),
    legend: lg,
    radar: {
      indicator: names.map((name) => ({ name, max })),
      radius: ctx.compact ? '54%' : lg ? '52%' : '58%',
      center: ['50%', lg ? '58%' : '52%'],
      splitNumber: 4,
      shape: 'polygon',
      axisName: { color: C.ink70, fontFamily: FONT, fontSize: ctx.compact ? 11 : 12 },
      axisNameGap: 6,
      splitLine: { lineStyle: { color: C.line } },
      splitArea: { show: false },
      axisLine: { lineStyle: { color: C.line } },
    },
    series: [
      {
        type: 'radar',
        symbol: 'circle',
        symbolSize: ctx.compact ? 3 : 5,
        data: series.map((s, i) => {
          const c = series.length === 1 ? C.green : colourOf(series, i)
          return {
            name: s.name,
            value: s.data,
            lineStyle: { color: c, width: 2 },
            itemStyle: { color: c },
            areaStyle: { color: alpha(c, 0.12) },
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
