/** Owner: UI. Print-styled report for the akimat: preview overlay → window.print(). */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Printer, X } from 'lucide-react'
import { useApp } from '@/store/app'
import type { ProblemDetail, SolutionDetail } from '@/types/contracts'
import { getProblem, getSolution, useProblems } from '../data'
import { useUI } from '../uiStore'
import { Btn } from '../primitives'
import { fmtInt, fmtKzt, fmtNum } from '../format'

interface Entry {
  p: ProblemDetail
  s?: SolutionDetail
}

export default function ReportView() {
  const open = useUI((s) => s.reportOpen)
  const setOpen = useUI((s) => s.setReportOpen)
  const accepted = useUI((s) => s.accepted)
  const selP = useApp((s) => s.selectedProblem)
  const selS = useApp((s) => s.selectedSolution)
  const problems = useProblems()
  const [entries, setEntries] = useState<Entry[] | null>(null)

  useEffect(() => {
    if (!open) return
    setEntries(null)
    let alive = true
    ;(async () => {
      // one problem + chosen solution, or the whole city summary
      const slugs = selP ? [selP] : (problems.data ?? []).map((p) => p.slug)
      const ps = (await Promise.allSettled(slugs.map(getProblem))).flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
      const out: Entry[] = []
      for (const p of ps) {
        const sid = selP === p.slug && selS ? selS : (p.solutions.find((x) => accepted[x.id]) ?? p.solutions.find((x) => x.recommended))?.id
        const s = sid ? await getSolution(sid).catch(() => undefined) : undefined
        out.push({ p, s })
      }
      if (alive) setEntries(out)
    })()
    return () => {
      alive = false
    }
  }, [open, selP, selS, problems.data, accepted])

  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, setOpen])

  const today = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
  const total = entries?.reduce((a, e) => a + (e.s?.capex_kzt ?? 0), 0) ?? 0

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="report"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="qala-report-overlay scroll-thin fixed inset-0 z-[90] overflow-y-auto bg-ink/40"
          role="dialog"
          aria-label="Отчёт для акимата"
        >
          <div className="qala-noprint sticky top-0 z-10 flex items-center justify-end gap-2 p-4">
            <Btn variant="primary" icon={Printer} onClick={() => window.print()} disabled={!entries?.length}>
              Печать / сохранить PDF
            </Btn>
            <Btn variant="secondary" icon={X} onClick={() => setOpen(false)}>
              Закрыть
            </Btn>
          </div>
          <motion.article
            initial={{ y: 8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.26, ease: [0.22, 0.61, 0.36, 1] }}
            className="qala-report-paper mx-auto mb-16 max-w-[820px] rounded-xl bg-card p-12 text-label font-normal text-ink shadow-3"
          >
            <header className="flex items-start justify-between gap-6 border-b border-line-strong pb-5">
              <div>
                <div className="text-caption text-ink-45">Акимат г. Оскемен · аналитическая записка</div>
                <h1 className="mt-1 text-h1 text-ink">{selP && entries?.[0] ? entries[0].p.title : 'Проблемы города и рекомендуемые решения'}</h1>
              </div>
              <div className="flex shrink-0 items-center gap-2.5 text-right">
                <div>
                  <div className="text-label text-ink">Qala AI</div>
                  <div className="text-caption text-ink-45">{today}</div>
                </div>
                <span aria-hidden className="inline-flex size-8 items-center justify-center rounded-full bg-green text-label font-bold text-card">
                  Q
                </span>
              </div>
            </header>

            {!entries && <p className="mt-6 animate-skeleton text-body text-ink-70">Собираем данные для отчёта…</p>}
            {entries && entries.length === 0 && <p className="mt-6 text-body text-ink-70">Нет данных для отчёта: сервер данных не ответил.</p>}

            {entries && entries.length > 1 && (
              <section className="well mt-6 px-5 py-4 text-body">
                <b className="font-semibold">Итого:</b> {entries.length} проблем, бюджет рекомендуемых решений: <b className="font-semibold">{fmtKzt(total)}</b>.
              </section>
            )}

            {entries?.map(({ p, s }, i) => (
              <section key={p.slug} className="mt-8 break-inside-avoid-page">
                <h2 className="text-h2 text-ink">
                  {i + 1}. {p.title} <span className="font-normal text-ink-45">· серьёзность {Math.round(p.severity)}/100</span>
                </h2>
                <p className="mt-1 text-body text-ink-70">{p.summary}</p>
                <table className="mt-3 w-full border-collapse text-label font-normal">
                  <tbody>
                    {p.metrics.map((m) => (
                      <tr key={m.label} className="border-b border-line">
                        <td className="py-2 pr-3 text-ink-70">{m.label}</td>
                        <td className="tabular py-2 text-right font-semibold text-ink">
                          {fmtNum(m.value)} {m.unit}
                          {m.is_estimate ? ' (оценка)' : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {p.receipt?.pattern && (
                  <p className="mt-3">
                    <b className="font-semibold">Закономерность:</b> {p.receipt.pattern.text} {p.receipt.pattern.stat && <span className="text-caption text-ink-70">({p.receipt.pattern.stat})</span>}
                  </p>
                )}
                {p.why?.children?.length ? (
                  <p className="mt-1">
                    <b className="font-semibold">Причины:</b> {p.why.children.map((c) => `${c.name}${c.share != null ? ` — ${Math.round(c.share * 100)}%` : ''}`).join('; ')}
                  </p>
                ) : null}
                {s && (
                  <div className="mt-4 rounded-lg border border-green-line p-5">
                    <div className="text-label text-green">
                      {accepted[s.id] ? 'Принятое решение' : 'Рекомендуемое решение'}: {s.title}
                    </div>
                    <p className="mt-1 text-body text-ink">{s.summary}</p>
                    <p className="mt-2 text-ink-70">
                      Стоимость: <b className="font-semibold text-ink">{fmtKzt(s.capex_kzt)}</b>
                      {s.opex_kzt_year != null && <> · содержание {fmtKzt(s.opex_kzt_year)}/год</>}
                      {s.payback_years != null && <> · окупаемость {fmtNum(s.payback_years)} лет</>} · эффект: <b className="font-semibold text-green">{s.effect_text}</b>
                    </p>
                    {s.monte_carlo && (
                      <p className="text-ink-70">
                        Диапазон стоимости (Монте-Карло, 80%): {fmtNum(s.monte_carlo.p10, 1)}–{fmtNum(s.monte_carlo.p90, 1)} {s.monte_carlo.unit}
                      </p>
                    )}
                    {s.costs.length > 0 && (
                      <table className="mt-3 w-full border-collapse text-caption">
                        <tbody>
                          {s.costs.map((c) => (
                            <tr key={c.name} className="border-b border-line align-top last:border-b-0">
                              <td className="py-2 pr-3 text-ink">{c.name}</td>
                              <td className="py-2 pr-3 text-ink-45">{c.analog ?? ''}</td>
                              <td className="tabular whitespace-nowrap py-2 text-right font-semibold text-ink">{fmtKzt(c.value_kzt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {s.risks.length > 0 && (
                      <p className="mt-3 text-ink-70">
                        <b className="font-semibold text-ink">Риски:</b> {s.risks.map((r) => `${r.name} (${Math.round(r.probability * 100)}%) — ${r.mitigation}`).join('; ')}
                      </p>
                    )}
                  </div>
                )}
                <p className="mt-3 text-caption text-ink-45">
                  Источники: {p.sources.map((x) => `${x.name}${x.rows ? ` (${fmtInt(x.rows)} строк)` : ''}${x.url ? ` ${x.url}` : ''}`).join('; ')}
                  {p.receipt?.confidence && ` · уверенность ${Math.round(p.receipt.confidence.value * 100)}% (${p.receipt.confidence.method})`}
                </p>
              </section>
            ))}
            <footer className="mt-10 border-t border-line pt-4 text-caption text-ink-45">
              Сформировано системой Qala AI. Все цифры получены из открытых источников или моделей с описанным методом; оценки помечены.
            </footer>
          </motion.article>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
