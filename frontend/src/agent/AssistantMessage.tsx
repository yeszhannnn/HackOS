import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { ArrowUpRight, Map as MapIcon, RotateCcw, Square, Volume2, WifiOff } from 'lucide-react'
import Chart from '@/ui/charts/Chart'
import { dispatchScene } from '@/store/app'
import { Btn, fadeUp } from '@/ui/primitives'
import { STROKE } from '@/ui/tokens'
import { fmtNum } from '@/ui/format'
import { cn } from '@/lib/utils'
import Timeline from './Timeline'
import MetricTiles from './MetricTiles'
import ReceiptCard from './ReceiptCard'
import { speak, speechSynthesisSupported } from './speech'
import type { UIMessage } from './types'
import type { ChartSpec } from '@/types/contracts'

function ChartCard({ spec }: { spec: ChartSpec }) {
  return (
    <motion.div variants={fadeUp} initial="hidden" animate="show" className="rounded-lg border border-line bg-card px-3 pt-3 pb-2">
      <Chart spec={spec} height={180} compact />
    </motion.div>
  )
}

/** Paper pills for the sources behind an answer. */
function SourcePills({ m }: { m: UIMessage }) {
  const src = m.receipt?.data ?? []
  if (!src.length) return null
  const shown = src.slice(0, 3)
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-0.5 text-caption text-ink-45">Источники</span>
      {shown.map((s) => {
        const title = [s.period, s.rows ? `${fmtNum(s.rows)} строк` : ''].filter(Boolean).join(' · ')
        const cls = 'inline-flex max-w-full items-center gap-1 rounded-full bg-paper px-2.5 py-1 text-caption text-ink-70'
        return s.url ? (
          <a key={s.id} href={s.url} target="_blank" rel="noreferrer" title={title} className={`${cls} pressable hover:bg-green-tint hover:text-green-ink`}>
            <span className="truncate">{s.name}</span>
            <ArrowUpRight className="size-3.5 shrink-0" strokeWidth={STROKE} aria-hidden />
          </a>
        ) : (
          <span key={s.id} title={title} className={cls}>
            <span className="truncate">{s.name}</span>
          </span>
        )
      })}
      {src.length > shown.length && <span className="text-caption text-ink-45">+{src.length - shown.length}</span>}
    </div>
  )
}

export default function AssistantMessage({
  m,
  onSuggestion,
  onRetry,
  isLast,
}: {
  m: UIMessage
  onSuggestion: (s: string) => void
  onRetry: () => void
  isLast: boolean
}) {
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => () => void (speaking && window.speechSynthesis?.cancel()), [speaking])
  const streaming = m.status === 'streaming'

  if (m.status === 'error' && !m.text && !m.charts.length) {
    return (
      <motion.div variants={fadeUp} initial="hidden" animate="show" className="flex flex-col gap-3 rounded-lg border border-line bg-card p-4">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-paper text-ink">
            <WifiOff className="size-[18px]" strokeWidth={STROKE} aria-hidden />
          </span>
          <p className="text-body text-ink">{m.error}</p>
        </div>
        <div>
          <Btn size="sm" icon={RotateCcw} onClick={onRetry}>
            Попробовать ещё раз
          </Btn>
        </div>
      </motion.div>
    )
  }

  const charts = m.charts.slice(0, 4)

  return (
    <div className="flex flex-col gap-3">
      <Timeline m={m} />
      <MetricTiles items={m.metrics} />
      {charts.slice(0, 1).map((spec, i) => (
        <ChartCard key={`${spec.title}-${i}`} spec={spec} />
      ))}
      {m.text && (
        <p className="whitespace-pre-wrap text-body text-ink">
          {m.text}
          {streaming && <span aria-hidden className="ml-1 inline-block size-2 animate-skeleton rounded-full bg-green align-middle" />}
        </p>
      )}
      {charts.slice(1).map((spec, i) => (
        <ChartCard key={`${spec.title}-${i + 1}`} spec={spec} />
      ))}
      {m.error && <p className="text-caption text-ink-70">{m.error}</p>}
      {!streaming && <SourcePills m={m} />}
      {m.receipt && <ReceiptCard receipt={m.receipt} />}
      {!streaming && (m.scenes.length > 0 || m.text) && (
        <div className="flex flex-wrap gap-2">
          {m.scenes.length > 0 && (
            <Btn size="sm" icon={MapIcon} onClick={() => dispatchScene([{ type: 'clearScenario' }, ...m.scenes])}>
              Показать на карте ещё раз
            </Btn>
          )}
          {m.text && speechSynthesisSupported() && (
            <button
              type="button"
              aria-label={speaking ? 'Остановить озвучку' : 'Озвучить'}
              title={speaking ? 'Остановить озвучку' : 'Озвучить'}
              aria-pressed={speaking}
              onClick={() => {
                if (speaking) {
                  window.speechSynthesis.cancel()
                  setSpeaking(false)
                } else {
                  setSpeaking(true)
                  speak(m.text, 'ru-RU', () => setSpeaking(false))
                }
              }}
              className={cn(
                'pressable inline-flex size-10 shrink-0 items-center justify-center rounded-full border',
                speaking ? 'border-ink bg-ink text-card' : 'border-line-strong bg-card text-ink hover:border-ink-45',
              )}
            >
              {speaking ? <Square className="size-4 fill-current" strokeWidth={STROKE} aria-hidden /> : <Volume2 className="size-[18px]" strokeWidth={STROKE} aria-hidden />}
            </button>
          )}
        </div>
      )}
      {isLast && !streaming && m.suggestions.length > 0 && (
        <div className="flex flex-col items-start gap-2 pt-1">
          <span className="text-caption text-ink-45">Можно спросить дальше</span>
          {m.suggestions.map((s, i) => (
            <motion.div key={s} variants={fadeUp} initial="hidden" animate="show" custom={i} className="max-w-full">
              <button
                type="button"
                onClick={() => onSuggestion(s)}
                className="pressable min-h-10 max-w-full rounded-lg border border-line bg-card px-4 py-2 text-left text-label font-medium text-ink hover:border-green-line hover:bg-green-tint hover:text-green-ink"
              >
                {s}
              </button>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  )
}
