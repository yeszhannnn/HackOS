/** Owner: AI agent. Left sidebar chat: Qala AI analyst (tool-calling LLM) driving the 3D map, charts and DI receipts. */
import { useRef } from 'react'
import { motion } from 'motion/react'
import { RotateCcw } from 'lucide-react'
import { ChatContainerContent, ChatContainerRoot, ChatContainerScrollAnchor } from '@/components/prompt-kit/chat-container'
import { ScrollButton } from '@/components/prompt-kit/scroll-button'
import GradualBlur from '@/components/reactbits/GradualBlur'
import ShinyText from '@/components/reactbits/ShinyText'
import Orb from './Orb'
import EmptyState from './EmptyState'
import Composer from './Composer'
import AssistantMessage from './AssistantMessage'
import { useAgentChat } from './useAgentChat'

export default function AgentPanel() {
  const { messages, busy, online, send, stop, retry, reset } = useAgentChat()
  const scrollWrap = useRef<HTMLDivElement>(null)

  return (
    <div className="flex h-full min-h-0 flex-col text-ink-50">
      {/* header */}
      <header className="flex items-center gap-3 px-4 pt-4 pb-3">
        <Orb size={40} thinking={busy} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[15px] leading-tight">
            <span className="text-ai-gradient">Qala AI</span>
            <span className="text-ink-300"> · аналитик города</span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[13px]">
            {busy ? (
              <>
                <span className="h-2 w-2 animate-pulse rounded-full bg-iris-400" />
                <ShinyText text="думает…" color="#9b8cff" shineColor="#e3edf0" speed={1.6} />
              </>
            ) : online === false ? (
              <>
                <span className="h-2 w-2 rounded-full bg-coral-400" />
                <span className="text-coral-300">нет связи — примеры доступны офлайн</span>
              </>
            ) : (
              <>
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint-400 opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-mint-400" />
                </span>
                <span className="text-ink-300">на связи · данные и модели</span>
              </>
            )}
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={reset}
            disabled={busy}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-ink-300 transition-colors hover:bg-white/[0.06] hover:text-ink-100 disabled:opacity-40"
            aria-label="Новый разговор"
            title="Новый разговор"
          >
            <RotateCcw className="h-[18px] w-[18px]" />
          </button>
        )}
      </header>

      {/* conversation */}
      <div ref={scrollWrap} className="relative min-h-0 flex-1">
        <ChatContainerRoot className="scroll-soft h-full">
          <ChatContainerContent className="gap-5 px-4 pt-3 pb-4">
            {messages.length === 0 && <EmptyState onPick={send} />}
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <motion.div
                  key={m.id}
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="ml-8 self-end rounded-[18px] rounded-br-[6px] border border-white/10 bg-white/[0.07] px-3.5 py-2.5 text-[16px] leading-snug text-ink-50"
                >
                  {m.text}
                </motion.div>
              ) : (
                <AssistantMessage
                  key={m.id}
                  m={m}
                  isLast={i === messages.length - 1}
                  onSuggestion={send}
                  onRetry={() => retry(m.id)}
                />
              ),
            )}
            <ChatContainerScrollAnchor />
          </ChatContainerContent>
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <ScrollButton className="pointer-events-auto border-white/10 bg-ink-800/90 text-ink-100 backdrop-blur" />
          </div>
        </ChatContainerRoot>
        <GradualBlur position="top" target="parent" height="2.5rem" strength={1.6} layers={5} zIndex={5} />
      </div>

      {/* composer */}
      <div className="px-3 pt-1 pb-3">
        <Composer busy={busy} onSend={send} onStop={stop} />
        <p className="mt-1.5 px-1 text-center text-[11px] text-ink-400">Числа — только из данных и моделей Qala AI</p>
      </div>
    </div>
  )
}
