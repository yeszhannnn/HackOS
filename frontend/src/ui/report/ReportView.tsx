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
          className="qala-report-overlay fixed inset-0 z-[90] overflow-y-auto bg-ink-950/80 backdrop-blur-md"
          role="dialog"
          aria-label="Отчёт для акимата"
        >
          <div className="qala-noprint sticky top-0 z-10 flex items-center justify-end gap-2 p-4">
            <Btn variant="primary" icon={Printer} onClick={() => window.print()} disabled={!entries?.length}>
              Печать / сохранить PDF
            </Btn>
            <Btn icon={X} onClick={() => setOpen(false)}>
              Закрыть
            </Btn>
          </div>
          <motion.article
            initial={{ y: 30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 28 }}
            className="qala-report-paper mx-auto mb-16 max-w-[820px] rounded-[18px] bg-white p-12 font-sans text-[14px] leading-relaxed text-[#0b161d] shadow-2xl"
          >
            <header className="flex items-start justify-between border-b-2 border-[#0b161d] pb-4">
              <div>
                <div className="text-[12px] uppercase tracking-[0.16em] text-[#4d6b78]">Акимат г. Оскемен · аналитическая записка</div>
                <h1 className="mt-1 font-display text-[24px] font-semibold leading-tight">{selP && entries?.[0] ? entries[0].p.title : 'Проблемы города и рекомендуемые решения'}</h1>
              </div>
              <div className="text-right text-[12px] text-[#4d6b78]">
                <div className="font-display text-[16px] font-semibold text-[#0b161d]">Qala AI</div>
                {today}
              </div>
            </header>

            {!entries && <p className="mt-6 text-[#4d6b78]">Собираем данные для отчёта…</p>}
            {entries && entries.length === 0 && <p className="mt-6 text-[#4d6b78]">Нет данных для отчёта: сервер данных не ответил.</p>}

            {entries && entries.length > 1 && (
              <section className="mt-5 rounded-[10px] bg-[#f4f9fa] p-4">
                <b>Итого:</b> {entries.length} проблем, бюджет рекомендуемых решений — <b>{fmtKzt(total)}</b>.
              </section>
            )}

            {entries?.map(({ p, s }, i) => (
              <section key={p.slug} className="mt-6 break-inside-avoid-page">
                <h2 className="text-[17px] font-semibold">
                  {i + 1}. {p.title} <span className="font-normal text-[#4d6b78]">· серьёзность {Math.round(p.severity)}/100</span>
                </h2>
                <p className="mt-1">{p.summary}</p>
                <table className="mt-2 w-full border-collapse text-[13px]">
                  <tbody>
                    {p.metrics.map((m) => (
                      <tr key={m.label} className="border-b border-[#e3edf0]">
                        <td className="py-1 pr-3 text-[#4d6b78]">{m.label}</td>
                        <td className="py-1 text-right font-semibold tabular">
                          {fmtNum(m.value)} {m.unit}
                          {m.is_estimate ? ' (оценка)' : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {p.receipt?.pattern && (
                  <p className="mt-2">
                    <b>Закономерность:</b> {p.receipt.pattern.text} {p.receipt.pattern.stat && <span className="font-mono text-[12px]">({p.receipt.pattern.stat})</span>}
                  </p>
                )}
                {p.why?.children?.length ? (
                  <p className="mt-1">
                    <b>Причины:</b> {p.why.children.map((c) => `${c.name}${c.share != null ? ` — ${Math.round(c.share * 100)}%` : ''}`).join('; ')}
                  </p>
                ) : null}
                {s && (
                  <div className="mt-3 rounded-[10px] border border-[#0ea37a]/40 p-3">
                    <div className="font-semibold text-[#0ea37a]">
                      {accepted[s.id] ? 'Принятое решение' : 'Рекомендуемое решение'}: {s.title}
                    </div>
                    <p>{s.summary}</p>
                    <p>
                      Стоимость: <b>{fmtKzt(s.capex_kzt)}</b>
                      {s.opex_kzt_year != null && <> · содержание {fmtKzt(s.opex_kzt_year)}/год</>}
                      {s.payback_years != null && <> · окупаемость {fmtNum(s.payback_years)} лет</>} · эффект: <b>{s.effect_text}</b>
                    </p>
                    {s.monte_carlo && (
                      <p>
                        Диапазон стоимости (Монте-Карло, 80%): {fmtNum(s.monte_carlo.p10, 1)}–{fmtNum(s.monte_carlo.p90, 1)} {s.monte_carlo.unit}
                      </p>
                    )}
                    {s.costs.length > 0 && (
                      <table className="mt-2 w-full border-collapse text-[12.5px]">
                        <tbody>
                          {s.costs.map((c) => (
                            <tr key={c.name} className="border-b border-[#e3edf0]">
                              <td className="py-1 pr-3">{c.name}</td>
                              <td className="py-1 pr-3 text-[#4d6b78]">{c.analog ?? ''}</td>
                              <td className="py-1 text-right tabular">{fmtKzt(c.value_kzt)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {s.risks.length > 0 && (
                      <p className="mt-2">
                        <b>Риски:</b> {s.risks.map((r) => `${r.name} (${Math.round(r.probability * 100)}%) — ${r.mitigation}`).join('; ')}
                      </p>
                    )}
                  </div>
                )}
                <p className="mt-2 font-mono text-[11px] text-[#4d6b78]">
                  Источники: {p.sources.map((x) => `${x.name}${x.rows ? ` (${fmtInt(x.rows)} строк)` : ''}${x.url ? ` ${x.url}` : ''}`).join('; ')}
                  {p.receipt?.confidence && ` · уверенность ${Math.round(p.receipt.confidence.value * 100)}% (${p.receipt.confidence.method})`}
                </p>
              </section>
            ))}
            <footer className="mt-8 border-t border-[#e3edf0] pt-3 text-[11px] text-[#4d6b78]">
              Сформировано системой Qala AI. Все цифры получены из открытых источников или моделей с описанным методом; оценки помечены.
            </footer>
          </motion.article>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
