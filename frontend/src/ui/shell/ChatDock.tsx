/** Owner: UI. Collapsible container for the AI chat (contents: src/agent/AgentPanel.tsx — AGENT agent). */
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, MessageSquareText } from 'lucide-react'
import AgentPanel from '@/agent/AgentPanel'
import { useApp } from '@/store/app'
import { useT } from '../i18n'
import { STROKE } from '../tokens'
import { BASE, EDGE, PANEL_TOP, SLIDE } from './layout'

export const CHAT_W = 360

export default function ChatDock() {
  const t = useT()
  const open = useApp((s) => s.chatOpen)
  const setOpen = useApp((s) => s.setChatOpen)
  const screen = useApp((s) => s.screen)

  return (
    <>
      {/* the panel stays mounted (keeps the conversation) and slides away when collapsed */}
      <motion.aside
        data-coach="chat"
        aria-hidden={!open}
        initial={false}
        animate={open ? { x: 0, opacity: 1 } : { x: -CHAT_W - EDGE * 2, opacity: 0 }}
        transition={SLIDE}
        className="absolute z-30"
        style={{ width: CHAT_W, left: EDGE, top: PANEL_TOP, bottom: EDGE, pointerEvents: open ? 'auto' : 'none' }}
        inert={!open}
      >
        <div className="surface h-full w-full overflow-hidden">
          <AgentPanel />
        </div>
        <button
          onClick={() => setOpen(false)}
          aria-label={t('hideChat')}
          title={t('hideChat')}
          className="pressable absolute -right-[22px] top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-card text-ink-70 shadow-2 hover:border-line-strong hover:text-ink active:scale-100"
        >
          <ChevronLeft className="size-5" strokeWidth={STROKE} aria-hidden />
        </button>
      </motion.aside>

      <AnimatePresence>
        {!open && screen === 'city' && (
          <motion.button
            key="ask"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8, transition: { duration: 0.12 } }}
            transition={BASE}
            onClick={() => setOpen(true)}
            className="surface pressable pointer-events-auto absolute z-30 flex h-14 items-center gap-3 rounded-full pl-2 pr-5 text-label text-ink hover:border-line-strong"
            style={{ left: EDGE, bottom: EDGE }}
          >
            <span className="flex size-10 items-center justify-center rounded-full bg-green text-card">
              <MessageSquareText className="size-5" strokeWidth={STROKE} aria-hidden />
            </span>
            {t('askAi')}
          </motion.button>
        )}
      </AnimatePresence>
    </>
  )
}
