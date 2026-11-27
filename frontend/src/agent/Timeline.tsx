import { useState } from 'react'
import {
  BarChart3,
  Building2,
  Check,
  ChevronDown,
  CloudLightning,
  Database,
  FileSearch,
  Gauge,
  Map as MapIcon,
  Radar,
  Sigma,
  Sparkles,
  Waves,
  Wind,
  X,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { STROKE } from '@/ui/tokens'
import type { UIMessage, UITool } from './types'

const TOOL_META: Record<string, { label: string; icon: LucideIcon }> = {
  describe_data: { label: 'Каталог данных', icon: Database },
  list_problems: { label: 'Проблемы', icon: Radar },
  get_problem: { label: 'Проблема', icon: FileSearch },
  get_solution: { label: 'Решение', icon: Building2 },
  query_data: { label: 'Данные', icon: Database },
  list_objects: { label: 'Объекты', icon: MapIcon },
  run_sql: { label: 'Запрос к базе', icon: Database },
  simulate_scenario: { label: 'Сценарий', icon: Sigma },
  forecast_nmu: { label: 'Прогноз НМУ', icon: CloudLightning },
  plume: { label: 'Шлейф', icon: Wind },
  smog_causes: { label: 'Причины смога', icon: Wind },
  correlations: { label: 'Корреляции', icon: Sparkles },
  compare: { label: 'Сравнение', icon: Sparkles },
  flood: { label: 'Паводок', icon: Waves },
  radar: { label: 'Радар', icon: Radar },
  show_on_map: { label: 'Карта', icon: MapIcon },
  show_chart: { label: 'График', icon: BarChart3 },
  show_metrics: { label: 'Цифры', icon: Gauge },
}

function toolNote(t: UITool): string {
  if (t.summary) return t.summary
  const a = t.args || {}
  const v = a.dataset ?? a.kind ?? a.slug ?? a.metric ?? a.level_m ?? ''
  return String(v).slice(0, 60)
}

function StatusIcon({ status }: { status: 'active' | 'completed' | 'error' }) {
  if (status === 'completed') return <Check className="size-4 shrink-0 text-green" strokeWidth={STROKE} aria-label="готово" />
  if (status === 'error') return <X className="size-4 shrink-0 text-ink-45" strokeWidth={STROKE} aria-label="не удалось" />
  return <span className="mx-[5px] size-1.5 shrink-0 animate-skeleton rounded-full bg-ink-45" aria-label="идёт" />
}

/** Status row: "Думаю…" (opacity pulse) while working, then "Готово за N с" with a chevron that opens the steps. */
export default function Timeline({ m }: { m: UIMessage }) {
  const [open, setOpen] = useState(false)
  const working = m.status === 'streaming'
  const active = [...m.steps].reverse().find((s) => s.status === 'active')
  const steps = m.steps.filter((s) => s.id !== 'understand')
  const tools = m.tools.filter((t) => t.name !== 'final_receipt')
  const hasDetail = steps.length > 0 || tools.length > 0

  if (working) {
    return (
      <div className="flex min-h-6 items-baseline gap-2" aria-live="polite">
        <span className="animate-skeleton text-label text-ink-70">Думаю…</span>
        {active && active.id !== 'understand' && <span className="min-w-0 truncate text-caption text-ink-45">{active.label}</span>}
      </div>
    )
  }
  if (!hasDetail) return null

  const secs = Math.max(1, Math.round(((m.endedAt ?? m.startedAt) - m.startedAt) / 1000))
  const head = m.status === 'stopped' ? 'Остановлено' : m.status === 'error' ? 'Прервано' : `Готово за ${secs} с`

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="pressable -ml-2 inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-label text-ink-45 hover:bg-paper hover:text-ink-70"
      >
        {head}
        <ChevronDown className={cn('size-4 transition-transform duration-[180ms] ease-out', open && 'rotate-180')} strokeWidth={STROKE} aria-hidden />
      </button>
      <div className={cn('grid transition-[grid-template-rows] duration-[180ms] ease-out', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
        <div className="overflow-hidden">
          <ol className="well mt-2 flex flex-col gap-2 px-3.5 py-3" aria-hidden={!open}>
            {steps.map((s) => (
              <li key={s.id} className="flex items-start gap-2.5 text-caption text-ink-70">
                <span className="mt-px">
                  <StatusIcon status={s.status} />
                </span>
                <span className="min-w-0 flex-1">
                  {s.status === 'completed' ? s.label.replace(/…$|\.\.\.$/, '') : s.label}
                  {s.detail && <span className="text-ink-45"> · {s.detail}</span>}
                </span>
              </li>
            ))}
            {tools.length > 0 && (
              <li className="flex flex-wrap gap-1.5 pt-1">
                {tools.map((t) => {
                  const meta = TOOL_META[t.name] ?? { label: t.name, icon: Sparkles }
                  const Icon = meta.icon
                  return (
                    <span key={t.id} title={toolNote(t)} className={cn('inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-caption', t.status === 'error' ? 'text-ink-45 line-through' : 'text-ink-70')}>
                      <Icon className="size-3.5" strokeWidth={STROKE} aria-hidden />
                      {meta.label}
                    </span>
                  )
                })}
              </li>
            )}
          </ol>
        </div>
      </div>
    </div>
  )
}
