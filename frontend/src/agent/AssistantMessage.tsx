import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Map as MapIcon, RotateCcw, Square, Volume2, WifiOff } from 'lucide-react'
import Chart from '@/ui/charts/Chart'
import { dispatchScene } from '@/store/app'
import ShinyText from '@/components/reactbits/ShinyText'
import Timeline from './Timeline'
import MetricTiles from './MetricTiles'
import ReceiptCard from './ReceiptCard'
import { speak, speechSynthesisSupported } from './speech'
import type { UIMessage } from './types'

function ActionButton({ onClick, icon: Icon, children, tone = 'default' }: { onClick: () => void; icon: React.ElementType; children: React.ReactNode; tone?: 'default' | 'ai' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors ' +
        (tone === 'ai'
          ? 'border-iris-400/30 bg-iris-400/10 text-iris-300 hover:bg-iris-400/20'
          : 'border-white/10 bg-white/[0.04] text-ink-200 hover:bg-white/[0.08]')
      }
    >
      <Icon className="h-4 w-4" />
      {children}
    </button>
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
  const waiting = streaming && !m.text && !m.charts.length && !m.metrics.length

  if (m.status === 'error' && !m.text && !m.charts.length) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-[18px] border border-coral-400/25 bg-coral-400/[0.07] p-3.5"
      >
        <div className="flex items-start gap-2.5">
          <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-coral-300" />
          <p className="text-[15px] leading-snug text-ink-100">{m.error}</p>
        </div>
        <div className="mt-3">
          <ActionButton onClick={onRetry} icon={RotateCcw}>
            Попробовать ещё раз
          </ActionButton>
        </div>
      </motion.div>
    )
  }

  return (
    <div className="space-y-3">
      <Timeline m={m} />
      {waiting && m.steps.length === 0 && <ShinyText text="Думаю…" color="#7f9ba6" shineColor="#c6bcff" className="text-[15px]" />}
      <MetricTiles items={m.metrics} />
      {m.charts.slice(0, 4).map((spec, i) => (
        <motion.div
          key={`${spec.title}-${i}`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="overflow-hidden rounded-[16px] border border-white/8 bg-white/[0.03] p-2"
        >
          <Chart spec={spec} height={170} compact />
        </motion.div>
      ))}
      {m.text && (
        <p className="whitespace-pre-wrap text-[16px] leading-relaxed text-ink-50">
          {m.text}
          {streaming && <span className="ml-0.5 inline-block h-4 w-[3px] translate-y-0.5 animate-pulse rounded-full bg-iris-400" />}
        </p>
      )}
      {m.error && <p className="text-[13px] text-coral-300">{m.error}</p>}
      {m.receipt && <ReceiptCard receipt={m.receipt} />}
      {!streaming && (m.scenes.length > 0 || m.text) && (
        <div className="flex flex-wrap gap-1.5">
          {m.scenes.length > 0 && (
            <ActionButton icon={MapIcon} tone="ai" onClick={() => dispatchScene([{ type: 'clearScenario' }, ...m.scenes])}>
              Показать на карте ещё раз
            </ActionButton>
          )}
          {m.text && speechSynthesisSupported() && (
            <ActionButton
              icon={speaking ? Square : Volume2}
              onClick={() => {
                if (speaking) {
                  window.speechSynthesis.cancel()
                  setSpeaking(false)
                } else {
                  setSpeaking(true)
                  speak(m.text, 'ru-RU', () => setSpeaking(false))
                }
              }}
            >
              {speaking ? 'Стоп' : 'Озвучить'}
            </ActionButton>
          )}
        </div>
      )}
      {isLast && !streaming && m.suggestions.length > 0 && (
        <div className="flex flex-col gap-1.5 pt-1">
          {m.suggestions.map((s, i) => (
            <motion.button
              key={s}
              type="button"
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.15 + i * 0.07 }}
              onClick={() => onSuggestion(s)}
              className="group flex min-h-11 items-center gap-2 rounded-[14px] border border-white/8 bg-white/[0.03] px-3 text-left text-[14px] text-ink-100 transition-colors hover:border-iris-400/40 hover:bg-iris-400/10"
            >
              <span className="text-ai-gradient text-[16px]">↳</span>
              {s}
            </motion.button>
          ))}
        </div>
      )}
    </div>
  )
}
