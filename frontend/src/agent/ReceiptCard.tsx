import { useState } from 'react'
import { ChevronDown, Database, Lightbulb, ShieldCheck, TrendingUp, CircleAlert, type LucideIcon } from 'lucide-react'
import { fmtKzt, fmtNum, plural } from '@/ui/format'
import { STROKE } from '@/ui/tokens'
import type { DIReceipt } from '@/types/contracts'
import { cn } from '@/lib/utils'

type Key = 'data' | 'pattern' | 'problem' | 'solutions' | 'confidence'
const STEP: Record<Key, { title: string; icon: LucideIcon }> = {
  data: { title: 'Данные', icon: Database },
  pattern: { title: 'Закономерность', icon: TrendingUp },
  problem: { title: 'Проблема', icon: CircleAlert },
  solutions: { title: 'Решения', icon: Lightbulb },
  confidence: { title: 'Уверенность', icon: ShieldCheck },
}

const share01 = (s: number) => Math.max(0, Math.min(1, s > 1 ? s / 100 : s))

/** Neutral meter: line track + fill. Severity and confidence are shown by fill, never by a new hue. */
export function Meter({ value, className, fill = 'bg-green' }: { value: number; className?: string; fill?: string }) {
  return (
    <span className={cn('block h-1.5 overflow-hidden rounded-full bg-line', className)}>
      <span className={cn('block h-full rounded-full', fill)} style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} />
    </span>
  )
}

/** DI receipt: Данные → Закономерность → Проблема → Решения → Уверенность.
 *  Collapsed: one line per step. Expanded: full details under each step. */
export default function ReceiptCard({ receipt }: { receipt: DIReceipt }) {
  const [open, setOpen] = useState(false)
  const rows: { key: Key; summary: React.ReactNode; detail: React.ReactNode }[] = []

  if (receipt.data?.length) {
    const n = receipt.data.length
    const total = receipt.data.reduce((a, s) => a + (s.rows ?? 0), 0)
    rows.push({
      key: 'data',
      summary: `${n} ${plural(n, 'источник', 'источника', 'источников')}${total ? ` · ${fmtNum(total)} строк` : ''}`,
      detail: (
        <ul className="flex flex-col gap-1">
          {receipt.data.map((s) => (
            <li key={s.id} className="text-caption text-ink-70">
              {s.url ? (
                <a href={s.url} target="_blank" rel="noreferrer" className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-green">
                  {s.name}
                </a>
              ) : (
                <span className="text-ink">{s.name}</span>
              )}
              {[s.period, s.rows ? `${fmtNum(s.rows)} строк` : ''].filter(Boolean).map((x) => (
                <span key={x} className="text-ink-45"> · {x}</span>
              ))}
            </li>
          ))}
        </ul>
      ),
    })
  }
  if (receipt.pattern?.text)
    rows.push({
      key: 'pattern',
      summary: receipt.pattern.stat || receipt.pattern.text,
      detail: (
        <p className="text-caption text-ink-70">
          {receipt.pattern.text}
          {receipt.pattern.stat && <span className="ml-1.5 inline-block rounded-full bg-paper px-2 text-ink">{receipt.pattern.stat}</span>}
        </p>
      ),
    })
  if (receipt.problem?.text) {
    const causes = receipt.problem.causes?.filter((c) => c.share > 0).slice(0, 4) ?? []
    const top = causes[0]
    rows.push({
      key: 'problem',
      summary: top ? `главная причина: ${top.name.toLowerCase()}, ${Math.round(share01(top.share) * 100)}%` : receipt.problem.text,
      detail: (
        <div className="flex flex-col gap-2">
          <p className="text-caption text-ink-70">{receipt.problem.text}</p>
          {causes.map((c) => (
            <div key={c.name} className="grid grid-cols-[1fr_72px_36px] items-center gap-2 text-caption">
              <span className="text-ink-70">{c.name}</span>
              <Meter value={share01(c.share)} fill="bg-ink" />
              <span className="tabular text-right font-semibold text-ink">{Math.round(share01(c.share) * 100)}%</span>
            </div>
          ))}
        </div>
      ),
    })
  }
  if (receipt.solutions?.length) {
    const first = receipt.solutions[0]
    rows.push({
      key: 'solutions',
      summary: first.title + (receipt.solutions.length > 1 ? ` и ещё ${receipt.solutions.length - 1}` : ''),
      detail: (
        <ul className="flex flex-col gap-2">
          {receipt.solutions.slice(0, 3).map((s) => (
            <li key={s.title} className="text-caption">
              <div className="text-ink">{s.title}</div>
              {(s.effect || s.cost_kzt) && (
                <div className="flex flex-wrap gap-x-2">
                  {s.effect && <span className="text-green">{s.effect}</span>}
                  {s.cost_kzt ? <span className="font-semibold text-ink">{fmtKzt(s.cost_kzt)}</span> : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      ),
    })
  }
  const conf = receipt.confidence
  if (conf)
    rows.push({
      key: 'confidence',
      summary: conf.method,
      detail: (
        <div className="flex flex-col gap-1 text-caption text-ink-70">
          <p>{conf.method}</p>
          {!!conf.limitations?.length && (
            <ul className="flex flex-col gap-0.5 text-ink-45">
              {conf.limitations.slice(0, 3).map((l) => (
                <li key={l}>· {l}</li>
              ))}
            </ul>
          )}
        </div>
      ),
    })
  if (!rows.length) return null

  return (
    <section className="rounded-lg border border-line bg-card">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="pressable flex min-h-12 w-full items-center gap-2 rounded-lg px-4 text-left hover:bg-paper">
        <span className="flex-1 text-label text-ink">Как получен вывод</span>
        {conf && (
          <span className="flex items-center gap-2 text-caption text-ink-70">
            <Meter value={conf.value} className="w-12" />
            <span className="tabular font-semibold text-ink">{Math.round(conf.value * 100)}%</span>
          </span>
        )}
        <ChevronDown className={cn('size-4 text-ink-45 transition-transform duration-[180ms] ease-out', open && 'rotate-180')} strokeWidth={STROKE} aria-hidden />
      </button>
      <ol className="flex flex-col px-4 pb-3">
        {rows.map((r, i) => {
          const s = STEP[r.key]
          const Icon = s.icon
          const green = r.key === 'solutions'
          const last = i === rows.length - 1
          return (
            <li key={r.key} className="relative flex gap-3 pb-2.5 last:pb-0">
              {!last && <span aria-hidden className="absolute left-[11px] top-7 bottom-0.5 w-px bg-line" />}
              <span className={cn('relative mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full', green ? 'bg-green-tint text-green' : 'bg-paper text-ink-70')}>
                <Icon className="size-3.5" strokeWidth={STROKE} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex min-h-7 items-baseline gap-2">
                  <span className="shrink-0 text-label text-ink">{s.title}</span>
                  {!open && <span className="min-w-0 truncate text-caption text-ink-45">{r.summary}</span>}
                </div>
                {open && <div className="pb-1">{r.detail}</div>}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
