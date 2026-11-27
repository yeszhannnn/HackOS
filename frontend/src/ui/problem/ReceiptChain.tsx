/** Owner: UI. DIReceipt as a 5-step horizontal chain: Данные → Закономерность → Проблема → Решения → Уверенность. */
import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Database, Lightbulb, ShieldCheck, Sparkles, ExternalLink } from 'lucide-react'
import type { DIReceipt, SourceRef, Tone } from '@/types/contracts'
import { cn } from '@/lib/utils'
import { TONE, alpha } from '../tokens'
import { fmtInt, fmtKzt, plural } from '../format'

interface Node {
  id: string
  label: string
  tone: Tone
  icon: typeof Database
  value: string
  detail: React.ReactNode
}

export default function ReceiptChain({ receipt, className }: { receipt: DIReceipt; className?: string }) {
  const [open, setOpen] = useState<string | null>(null)
  const rows = receipt.data.reduce((a, s) => a + (s.rows ?? 0), 0)
  const conf = receipt.confidence?.value
  const nodes: Node[] = [
    {
      id: 'data',
      label: 'Данные',
      tone: 'data',
      icon: Database,
      value: `${receipt.data.length} ${plural(receipt.data.length, 'источник', 'источника', 'источников')}`,
      detail: (
        <div className="flex flex-col gap-1.5">
          {rows > 0 && <div>Всего {fmtInt(rows)} строк данных</div>}
          <SourceChips sources={receipt.data} />
        </div>
      ),
    },
    {
      id: 'pattern',
      label: 'Закономерность',
      tone: 'ai',
      icon: Sparkles,
      value: receipt.pattern?.stat ?? (receipt.pattern ? 'найдена' : '—'),
      detail: receipt.pattern ? (
        <div>
          {receipt.pattern.text}
          {receipt.pattern.stat && <span className="ml-2 font-mono text-[13px] text-iris-300">{receipt.pattern.stat}</span>}
        </div>
      ) : (
        'Закономерность не указана'
      ),
    },
    {
      id: 'problem',
      label: 'Проблема',
      tone: 'danger',
      icon: AlertTriangle,
      value: receipt.problem?.causes?.[0]
        ? `${receipt.problem.causes[0].name} ${Math.round(receipt.problem.causes[0].share * 100)}%`
        : receipt.problem
          ? 'есть'
          : '—',
      detail: receipt.problem ? (
        <div className="flex flex-col gap-2">
          <div>{receipt.problem.text}</div>
          {receipt.problem.causes?.map((c) => (
            <div key={c.name} className="flex items-center gap-2 text-[14px]">
              <span className="w-36 truncate text-ink-200">{c.name}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                <span className="block h-full rounded-full bg-coral-400" style={{ width: `${c.share * 100}%` }} />
              </span>
              <span className="tabular w-10 text-right text-coral-300">{Math.round(c.share * 100)}%</span>
            </div>
          ))}
        </div>
      ) : (
        '—'
      ),
    },
    {
      id: 'solutions',
      label: 'Решения',
      tone: 'success',
      icon: Lightbulb,
      value: receipt.solutions?.length
        ? `${receipt.solutions.length} ${plural(receipt.solutions.length, 'вариант', 'варианта', 'вариантов')}`
        : '—',
      detail: (
        <div className="flex flex-col gap-1.5">
          {receipt.solutions?.map((s) => (
            <div key={s.title} className="flex items-baseline justify-between gap-3 text-[14px]">
              <span className="text-ink-100">{s.title}</span>
              <span className="shrink-0">
                {s.effect && <span className="text-mint-400">{s.effect}</span>}
                {s.cost_kzt != null && <span className="ml-2 text-gold-400">{fmtKzt(s.cost_kzt)}</span>}
              </span>
            </div>
          )) ?? '—'}
        </div>
      ),
    },
    {
      id: 'confidence',
      label: 'Уверенность',
      tone: conf == null ? 'neutral' : conf >= 0.7 ? 'success' : conf >= 0.5 ? 'warning' : 'danger',
      icon: ShieldCheck,
      value: conf != null ? `${Math.round(conf * 100)}%` : '—',
      detail: receipt.confidence ? (
        <div className="flex flex-col gap-1.5">
          <div>
            Метод: <span className="text-ink-100">{receipt.confidence.method}</span>
          </div>
          {receipt.confidence.limitations?.length ? (
            <ul className="list-disc pl-5 text-ink-300">
              {receipt.confidence.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        'Не оценена'
      ),
    },
  ]

  return (
    <div className={cn('flex flex-col', className)}>
      <div className="relative grid grid-cols-5 gap-1">
        {/* flowing connector line */}
        <div aria-hidden className="absolute left-[10%] right-[10%] top-[22px] h-[2px] overflow-hidden rounded-full bg-white/[0.06]">
          <div className="qala-flow h-full w-full" />
        </div>
        {nodes.map((n, i) => {
          const c = TONE[n.tone]
          const active = open === n.id
          return (
            <motion.button
              key={n.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 + i * 0.09, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => setOpen(active ? null : n.id)}
              aria-expanded={active}
              className="group relative flex min-h-[96px] flex-col items-center gap-1.5 rounded-[16px] px-1 pb-2 text-center transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70"
            >
              <span
                className="relative z-10 flex size-11 items-center justify-center rounded-[14px] bg-ink-800 transition-transform group-hover:scale-105"
                style={{ color: c, boxShadow: `inset 0 0 0 1px ${alpha(c, active ? 0.7 : 0.35)}, 0 0 ${active ? 26 : 16}px ${alpha(c, active ? 0.55 : 0.25)}` }}
              >
                <n.icon className="size-5" strokeWidth={2} />
              </span>
              <span className="text-[12.5px] font-medium leading-tight text-ink-200">{n.label}</span>
              <span className="line-clamp-2 text-[12.5px] font-semibold leading-tight" style={{ color: c }}>
                {n.value}
              </span>
            </motion.button>
          )
        })}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key={open}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-2 rounded-[16px] border border-white/[0.07] bg-white/[0.03] p-3.5 text-[15px] leading-relaxed text-ink-200">
              {nodes.find((n) => n.id === open)?.detail}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function SourceChips({ sources, className }: { sources: SourceRef[]; className?: string }) {
  const [open, setOpen] = useState<string | null>(null)
  const cur = sources.find((s) => s.id === open)
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex flex-wrap gap-1.5">
        {sources.map((s) => (
          <button
            key={s.id}
            onClick={() => setOpen(open === s.id ? null : s.id)}
            aria-expanded={open === s.id}
            className={cn(
              'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70',
              open === s.id ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-300' : 'border-cyan-400/20 bg-cyan-400/[0.06] text-cyan-300/90 hover:bg-cyan-400/10',
            )}
          >
            <Database className="size-3" />
            {s.name}
          </button>
        ))}
      </div>
      <AnimatePresence initial={false}>
        {cur && (
          <motion.div
            key={cur.id}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-[14px] border border-cyan-400/15 bg-cyan-400/[0.04] p-3 font-mono text-[12.5px] text-ink-200">
              <dt className="text-ink-400">источник</dt>
              <dd>{cur.name}</dd>
              {cur.rows != null && (
                <>
                  <dt className="text-ink-400">строк</dt>
                  <dd>{fmtInt(cur.rows)}</dd>
                </>
              )}
              {cur.period && (
                <>
                  <dt className="text-ink-400">период</dt>
                  <dd>{cur.period}</dd>
                </>
              )}
              {cur.url && (
                <>
                  <dt className="text-ink-400">ссылка</dt>
                  <dd className="truncate">
                    <a href={cur.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-cyan-300 underline-offset-2 hover:underline">
                      {cur.url.replace(/^https?:\/\//, '')}
                      <ExternalLink className="size-3" />
                    </a>
                  </dd>
                </>
              )}
            </dl>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

