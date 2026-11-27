/** Owner: UI. DIReceipt as a quiet vertical timeline: Данные → Закономерность → Проблема → Решения → Уверенность.
 *  Icon chips joined by a hairline; each step opens its details. */
import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, ChevronDown, Database, ExternalLink, Lightbulb, Radar, ShieldCheck } from 'lucide-react'
import type { DIReceipt, SourceRef } from '@/types/contracts'
import { cn } from '@/lib/utils'
import { STROKE } from '../tokens'
import { fmtInt, fmtKzt, plural } from '../format'
import { BASE } from '../shell/layout'

interface Step {
  id: string
  label: string
  /** green = made by the system (pattern, solutions, confidence); ink = data and the problem */
  green: boolean
  icon: typeof Database
  value: string
  detail: React.ReactNode
}

const collapse = {
  initial: { height: 0, opacity: 0 },
  animate: { height: 'auto', opacity: 1 },
  exit: { height: 0, opacity: 0 },
  transition: BASE,
}

export default function ReceiptChain({ receipt, className }: { receipt: DIReceipt; className?: string }) {
  const [open, setOpen] = useState<string | null>(null)
  const rows = receipt.data.reduce((a, s) => a + (s.rows ?? 0), 0)
  const conf = receipt.confidence?.value
  const steps: Step[] = [
    {
      id: 'data',
      label: 'Данные',
      green: false,
      icon: Database,
      value: `${receipt.data.length} ${plural(receipt.data.length, 'источник', 'источника', 'источников')}${rows > 0 ? ` · ${fmtInt(rows)} строк` : ''}`,
      detail: <SourceChips sources={receipt.data} />,
    },
    {
      id: 'pattern',
      label: 'Закономерность',
      green: true,
      icon: Radar,
      value: receipt.pattern?.text ?? '—',
      detail: receipt.pattern?.stat ? <div className="text-caption text-ink-70">{receipt.pattern.stat}</div> : null,
    },
    {
      id: 'problem',
      label: 'Проблема',
      green: false,
      icon: AlertTriangle,
      value: receipt.problem?.text ?? '—',
      detail: receipt.problem?.causes?.length ? (
        <div className="flex flex-col gap-2">
          {receipt.problem.causes.map((c) => (
            <div key={c.name} className="grid grid-cols-[minmax(0,1fr)_72px_40px] items-center gap-2.5 text-caption">
              <span className="text-ink-70">{c.name}</span>
              <span className="h-1 overflow-hidden rounded-full bg-line">
                <span className="block h-full rounded-full bg-ink" style={{ width: `${c.share * 100}%` }} />
              </span>
              <span className="tabular text-right font-semibold text-ink">{Math.round(c.share * 100)}%</span>
            </div>
          ))}
        </div>
      ) : null,
    },
    {
      id: 'solutions',
      label: 'Решения',
      green: true,
      icon: Lightbulb,
      value: receipt.solutions?.length
        ? `${receipt.solutions.length} ${plural(receipt.solutions.length, 'вариант', 'варианта', 'вариантов')} с оценкой стоимости и эффекта`
        : '—',
      detail: receipt.solutions?.length ? (
        <div className="flex flex-col gap-2.5">
          {receipt.solutions.map((s) => (
            <div key={s.title} className="text-caption">
              <div className="text-ink">{s.title}</div>
              <div className="mt-0.5 flex flex-wrap gap-x-2">
                {s.cost_kzt != null && <span className="font-semibold text-ink">{fmtKzt(s.cost_kzt)}</span>}
                {s.effect && <span className="text-green">{s.effect}</span>}
              </div>
            </div>
          ))}
        </div>
      ) : null,
    },
    {
      id: 'confidence',
      label: 'Уверенность',
      green: true,
      icon: ShieldCheck,
      value: conf != null ? `${Math.round(conf * 100)}%${receipt.confidence?.method ? ` · ${receipt.confidence.method}` : ''}` : 'не оценена',
      detail: receipt.confidence?.limitations?.length ? (
        <ul className="flex list-disc flex-col gap-1 pl-4 text-caption text-ink-70">
          {receipt.confidence.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : null,
    },
  ]

  return (
    <ol className={cn('relative flex flex-col', className)}>
      {steps.map((s, i) => {
        const active = open === s.id
        const last = i === steps.length - 1
        const expandable = !!s.detail
        return (
          <li key={s.id} className="relative flex gap-3">
            {/* hairline joining the chips */}
            {!last && <span aria-hidden className="absolute bottom-0 left-[17.5px] top-10 w-px bg-line-strong" />}
            <span
              className={cn(
                'relative z-10 mt-1 flex size-9 shrink-0 items-center justify-center rounded-sm',
                s.green ? 'bg-green-tint text-green' : 'bg-paper text-ink',
              )}
            >
              <s.icon className="size-[18px]" strokeWidth={STROKE} aria-hidden />
            </span>
            <div className={cn('min-w-0 flex-1', !last && 'pb-3')}>
              <button
                type="button"
                disabled={!expandable}
                onClick={() => setOpen(active ? null : s.id)}
                aria-expanded={expandable ? active : undefined}
                className="pressable group -mx-2 flex w-[calc(100%+16px)] items-start gap-2 rounded-md px-2 py-1.5 text-left enabled:hover:bg-paper disabled:cursor-default"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-caption text-ink-45">{s.label}</span>
                  <span className={cn('block text-[15px] leading-[22px]', s.green && s.id !== 'pattern' ? 'text-green-ink' : 'text-ink')}>{s.value}</span>
                </span>
                {expandable && (
                  <ChevronDown
                    className={cn('mt-3 size-4 shrink-0 text-ink-45 transition-transform duration-[180ms]', active && 'rotate-180')}
                    strokeWidth={STROKE}
                    aria-hidden
                  />
                )}
              </button>
              <AnimatePresence initial={false}>
                {active && s.detail && (
                  <motion.div key="d" {...collapse} className="overflow-hidden">
                    <div className="pb-1 pt-1.5">{s.detail}</div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </li>
        )
      })}
    </ol>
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
            title={s.name}
            className={cn(
              'pressable inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-left text-caption',
              open === s.id ? 'bg-green-tint text-green-ink' : 'bg-paper text-ink-70 hover:bg-green-tint hover:text-green-ink',
            )}
          >
            <Database className="size-3.5 shrink-0" strokeWidth={STROKE} aria-hidden />
            <span className="line-clamp-1">{s.name}</span>
          </button>
        ))}
      </div>
      <AnimatePresence initial={false}>
        {cur && (
          <motion.div key={cur.id} {...collapse} className="overflow-hidden">
            <dl className="well grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 p-3 text-caption text-ink">
              <dt className="text-ink-45">источник</dt>
              <dd>{cur.name}</dd>
              {cur.rows != null && (
                <>
                  <dt className="text-ink-45">строк</dt>
                  <dd className="tabular">{fmtInt(cur.rows)}</dd>
                </>
              )}
              {cur.period && (
                <>
                  <dt className="text-ink-45">период</dt>
                  <dd>{cur.period}</dd>
                </>
              )}
              {cur.url && (
                <>
                  <dt className="text-ink-45">ссылка</dt>
                  <dd className="truncate">
                    <a href={cur.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-green underline-offset-2 hover:underline">
                      {cur.url.replace(/^https?:\/\//, '')}
                      <ExternalLink className="size-3 shrink-0" strokeWidth={STROKE} aria-hidden />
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
