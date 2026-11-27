/** Owner: UI. "Почему так?" — cause tree as calm rows with neutral share bars (ink = cause). Static, no animated fills. */
import { motion } from 'motion/react'
import type { CauseNode } from '@/types/contracts'
import { fadeUp } from '../primitives'

const pct = (s: number) => `${Math.round(s * 100)}%`

export default function CauseTree({ root }: { root: CauseNode }) {
  const kids = [...(root.children ?? [])].sort((a, b) => (b.share ?? 0) - (a.share ?? 0))
  if (!kids.length) return <div className="text-body text-ink-70">Причины пока не разобраны.</div>
  return (
    <div className="flex flex-col gap-3">
      {kids.map((n, i) => (
        <motion.div key={n.name} variants={fadeUp} initial="hidden" animate="show" custom={i} className="well p-4">
          <ShareRow name={n.name} share={n.share} strong />
          {n.evidence && <div className="mt-1.5 text-caption text-ink-45">{n.evidence}</div>}
          {n.children?.length ? (
            <div className="mt-3 flex flex-col gap-3 border-t border-line pt-3">
              {[...n.children]
                .sort((a, b) => (b.share ?? 0) - (a.share ?? 0))
                .map((k) => (
                  <div key={k.name}>
                    <ShareRow name={k.name} share={k.share} />
                    {k.evidence && <div className="mt-1 text-caption text-ink-45">{k.evidence}</div>}
                    {k.children?.length ? (
                      <ul className="mt-1.5 flex flex-col gap-1 pl-3">
                        {k.children.map((g) => (
                          <li key={g.name} className="flex justify-between gap-3 text-caption text-ink-70">
                            <span>{g.name}</span>
                            {g.share != null && <span className="tabular shrink-0 font-semibold text-ink">{pct(g.share)}</span>}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ))}
            </div>
          ) : null}
        </motion.div>
      ))}
    </div>
  )
}

function ShareRow({ name, share, strong }: { name: string; share?: number; strong?: boolean }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className={strong ? 'text-[16px] font-semibold leading-[22px] text-ink' : 'text-body text-ink-70'}>{name}</span>
        {share != null && <span className={`tabular shrink-0 font-semibold text-ink ${strong ? 'text-h2' : 'text-label'}`}>{pct(share)}</span>}
      </div>
      {share != null && (
        <div className={`mt-2 overflow-hidden rounded-full ${strong ? 'h-1.5 bg-line-strong' : 'h-1 bg-line'}`}>
          <div className={`h-full rounded-full ${strong ? 'bg-ink' : 'bg-ink-70'}`} style={{ width: `${Math.max(2, share * 100)}%` }} />
        </div>
      )}
    </div>
  )
}
