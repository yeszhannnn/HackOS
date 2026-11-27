import { BarChart3, Building2, CloudLightning, Database, FileSearch, Gauge, Map, Radar, Sigma, Sparkles, Waves, Wind } from 'lucide-react'
import ThoughtLine from '@/components/reactbits/ThoughtLine'
import CallChip from '@/components/reactbits/CallChip'
import type { UIMessage, UITool } from './types'

const TOOL_META: Record<string, { label: string; icon: React.ElementType }> = {
  describe_data: { label: 'Каталог данных', icon: Database },
  list_problems: { label: 'Проблемы', icon: Radar },
  get_problem: { label: 'Проблема', icon: FileSearch },
  get_solution: { label: 'Решение', icon: Building2 },
  query_data: { label: 'Данные', icon: Database },
  list_objects: { label: 'Объекты', icon: Map },
  run_sql: { label: 'SQL', icon: Database },
  simulate_scenario: { label: 'Сценарий', icon: Sigma },
  forecast_nmu: { label: 'Прогноз НМУ', icon: CloudLightning },
  plume: { label: 'Шлейф', icon: Wind },
  smog_causes: { label: 'Причины смога', icon: Wind },
  correlations: { label: 'Корреляции', icon: Sparkles },
  compare: { label: 'Сравнение', icon: Sparkles },
  flood: { label: 'Паводок', icon: Waves },
  radar: { label: 'Радар', icon: Radar },
  show_on_map: { label: 'Карта', icon: Map },
  show_chart: { label: 'График', icon: BarChart3 },
  show_metrics: { label: 'Цифры', icon: Gauge },
}

const chipStatus = (t: UITool): 'running' | 'error' | 'done' => (t.status === 'active' ? 'running' : t.status === 'error' ? 'error' : 'done')

function argText(t: UITool): string {
  if (t.status !== 'active' && t.summary) return t.summary.length > 34 ? `${t.summary.slice(0, 33)}…` : t.summary
  const a = t.args || {}
  const v = a.dataset ?? a.kind ?? a.slug ?? a.metric ?? a.level_m ?? ''
  return String(v).slice(0, 40)
}

/** Steps (ThoughtLine) + one CallChip per tool call (green when done). */
export default function Timeline({ m }: { m: UIMessage }) {
  const working = m.status === 'streaming'
  const active = [...m.steps].reverse().find((s) => s.status === 'active')
  const steps = m.steps.filter((s) => s.id !== 'understand').map((s) => (s.detail && s.id === 'verify' ? `${s.label}: ${s.detail}` : s.label))
  const tools = m.tools.filter((t) => t.name !== 'final_receipt')
  if (!working && !steps.length && !tools.length) return null
  return (
    <div className="space-y-2">
      <ThoughtLine
        working={working}
        label={active?.label ?? 'Думаю…'}
        doneLabel="Проанализировал за"
        steps={steps}
        fontSize={14}
        color="#b5c8cf"
        glyphColor="#9b8cff"
        collapseOnSettle
      />
      {!!tools.length && (
        <div className="flex flex-wrap gap-1.5">
          {tools.map((t) => {
            const meta = TOOL_META[t.name] ?? { label: t.name, icon: Sparkles }
            const Icon = meta.icon
            return (
              <CallChip
                key={t.id}
                icon={<Icon size={13} />}
                name={meta.label}
                argument={argText(t)}
                status={chipStatus(t)}
                expectedMs={t.name.startsWith('show_') ? 400 : 2200}
                size={28}
                radius={9}
                color="#e3edf0"
                surfaceColor="rgb(255 255 255 / 0.05)"
                progressColor="#9b8cff"
                progressOpacity={0.18}
                doneColor="#5cf2c2"
                errorColor="#ff7a6b"
                showTimer={false}
                className="[&_[data-state=in]]:![filter:none] [&_[data-state=in]]:!opacity-100"
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
