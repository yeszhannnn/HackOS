/** Owner: UI. Collapsible container for the AI chat (contents: src/agent/AgentPanel.tsx — AGENT agent). */
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, Sparkles } from 'lucide-react'
import AgentPanel from '@/agent/AgentPanel'
import { useApp } from '@/store/app'
import { useT } from '../i18n'

export const CHAT_W = 400

export default function ChatDock() {
  const t = useT()
  const open = useApp((s) => s.chatOpen)
  const setOpen = useApp((s) => s.setChatOpen)

  return (
    <>
      {/* the panel stays mounted (keeps the conversation) and slides away when collapsed */}
      <motion.aside
        data-coach="chat"
        aria-hidden={!open}
        initial={false}
        animate={open ? { x: 0, opacity: 1 } : { x: -CHAT_W - 40, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 32 }}
        className="pointer-events-auto absolute bottom-4 left-4 top-[92px] z-30"
        style={{ width: CHAT_W, pointerEvents: open ? 'auto' : 'none' }}
      >
        <div className="glass-strong h-full w-full overflow-hidden !rounded-[28px]">
          <AgentPanel />
        </div>
        <button
          onClick={() => setOpen(false)}
          aria-label={t('hideChat')}
          title={t('hideChat')}
          className="glass-strong absolute -right-[22px] top-1/2 flex size-11 -translate-y-1/2 items-center justify-center !rounded-full text-ink-200 transition hover:text-ink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70"
        >
          <ChevronLeft className="size-5" />
        </button>
      </motion.aside>

      <AnimatePresence>
        {!open && (
          <motion.button
            key="ask"
            initial={{ opacity: 0, x: -20, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -20, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            onClick={() => setOpen(true)}
            className="group pointer-events-auto absolute bottom-6 left-4 z-30 flex h-14 items-center gap-2.5 rounded-[20px] border border-iris-400/30 bg-[linear-gradient(120deg,rgba(155,140,255,.28),rgba(60,200,240,.16))] pl-4 pr-5 text-[16px] font-medium text-ink-50 shadow-[0_14px_44px_-12px_rgba(155,140,255,.7)] backdrop-blur-xl transition hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-400/70"
          >
            <span className="relative flex size-8 items-center justify-center rounded-full bg-ai-gradient text-ink-950">
              <Sparkles className="size-4" />
              <span className="absolute inset-0 rounded-full bg-ai-gradient opacity-60 animate-pulse-ring" />
            </span>
            {t('askAi')}
          </motion.button>
        )}
      </AnimatePresence>
    </>
  )
}
