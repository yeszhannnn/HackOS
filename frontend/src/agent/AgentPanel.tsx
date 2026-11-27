/** Owner: AI agent. Left sidebar chat: Qala AI analyst (tool-calling LLM) driving the 3D map, charts and DI receipts.
 *  Fills the white `.surface` container (ChatDock) — no own background tricks. */
import { motion } from 'motion/react'
import { ArrowDown, RotateCcw } from 'lucide-react'
import { useStickToBottomContext } from 'use-stick-to-bottom'
import { ChatContainerContent, ChatContainerRoot, ChatContainerScrollAnchor } from '@/components/prompt-kit/chat-container'
import { useApp } from '@/store/app'
import { IconBtn, fadeUp } from '@/ui/primitives'
import { STROKE } from '@/ui/tokens'
import { cn } from '@/lib/utils'
import EmptyState from './EmptyState'
import Composer from './Composer'
import AssistantMessage from './AssistantMessage'
import { useAgentChat } from './useAgentChat'

const COPY = {
  ru: { role: 'аналитик города', online: 'на связи', busy: 'думает…', offline: 'нет связи, примеры работают офлайн', reset: 'Новый разговор', note: 'Числа только из данных и моделей Qala AI' },
  kk: { role: 'қала талдаушысы', online: 'байланыста', busy: 'ойлануда…', offline: 'байланыс жоқ, мысалдар офлайн жұмыс істейді', reset: 'Жаңа әңгіме', note: 'Сандар тек Qala AI деректері мен модельдерінен' },
}

/** The Qala AI mark: a plain green circle with a white Q. No orb, no gradient. */
export function QalaMark({ size = 32 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-green font-bold text-card"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}
    >
      Q
    </span>
  )
}

function ScrollDown() {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext()
  return (
    <button
      type="button"
      onClick={() => scrollToBottom()}
      aria-label="К последнему сообщению"
      tabIndex={isAtBottom ? -1 : 0}
      className={cn(
        'pressable pointer-events-auto inline-flex size-10 items-center justify-center rounded-full border border-line bg-card text-ink-70 shadow-2 hover:text-ink',
        'transition-opacity duration-[180ms] ease-out',
        isAtBottom ? 'pointer-events-none opacity-0' : 'opacity-100',
      )}
    >
      <ArrowDown className="size-[18px]" strokeWidth={STROKE} aria-hidden />
    </button>
  )
}

export default function AgentPanel() {
  const { messages, busy, online, send, stop, retry, reset } = useAgentChat()
  const lang = useApp((s) => s.lang)
  const c = COPY[lang] ?? COPY.ru

  return (
    <div className="flex h-full min-h-0 flex-col bg-card text-ink">
      {/* header */}
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line pl-5 pr-3">
        <QalaMark size={32} />
        <div className="min-w-0 flex-1">
          <div className="text-h2 leading-tight text-ink">Qala AI</div>
          <div className="flex items-center gap-1.5 text-caption text-ink-45">
            <span className={cn('size-1.5 shrink-0 rounded-full', online === false ? 'bg-ink-45' : 'bg-green', busy && 'animate-skeleton')} />
            <span className="truncate">
              {c.role} · {busy ? c.busy : online === false ? c.offline : c.online}
            </span>
          </div>
        </div>
        {messages.length > 0 && <IconBtn icon={RotateCcw} label={c.reset} onClick={reset} disabled={busy} className="disabled:opacity-40" />}
      </header>

      {/* conversation */}
      <div className="relative min-h-0 flex-1">
        <ChatContainerRoot className="scroll-thin h-full">
          <ChatContainerContent className="gap-6 px-5 pt-5 pb-4">
            {messages.length === 0 && <EmptyState onPick={send} />}
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <motion.div
                  key={m.id}
                  variants={fadeUp}
                  initial="hidden"
                  animate="show"
                  className="ml-10 max-w-[85%] self-end whitespace-pre-wrap break-words rounded-lg bg-green-tint px-4 py-2.5 text-body text-green-ink"
                >
                  {m.text}
                </motion.div>
              ) : (
                <AssistantMessage key={m.id} m={m} isLast={i === messages.length - 1} onSuggestion={send} onRetry={() => retry(m.id)} />
              ),
            )}
            <ChatContainerScrollAnchor />
          </ChatContainerContent>
          <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
            <ScrollDown />
          </div>
        </ChatContainerRoot>
      </div>

      {/* composer */}
      <div className="shrink-0 px-4 pt-2 pb-3">
        <Composer busy={busy} onSend={send} onStop={stop} />
        <p className="mt-2 text-center text-caption text-ink-45">{c.note}</p>
      </div>
    </div>
  )
}
