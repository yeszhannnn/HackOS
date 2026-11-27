import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { dispatchScene } from '@/store/app'
import type { AgentEvent, ChatMessage } from '@/types/contracts'
import type { UIMessage } from './types'

const uid = () => Math.random().toString(36).slice(2, 10)
const MAX_INPUT = 2000

function blank(role: UIMessage['role'], text = ''): UIMessage {
  return {
    id: uid(),
    role,
    text,
    status: role === 'user' ? 'done' : 'streaming',
    steps: [],
    tools: [],
    charts: [],
    metrics: [],
    scenes: [],
    suggestions: [],
    startedAt: Date.now(),
  }
}

/** Applies one AgentEvent to an assistant message (pure). */
export function reduceEvent(m: UIMessage, ev: AgentEvent): UIMessage {
  switch (ev.type) {
    case 'step': {
      const i = m.steps.findIndex((s) => s.id === ev.id)
      const step = { id: ev.id, label: ev.label, status: ev.status, detail: ev.detail }
      const steps = i >= 0 ? m.steps.map((s, j) => (j === i ? { ...s, ...step } : s)) : [...m.steps, step]
      return { ...m, steps }
    }
    case 'tool': {
      const i = m.tools.findIndex((t) => t.id === ev.id)
      if (i >= 0) {
        const tools = m.tools.map((t, j) =>
          j === i ? { ...t, status: ev.status, summary: ev.summary ?? t.summary, endedAt: ev.status === 'active' ? undefined : Date.now() } : t,
        )
        return { ...m, tools }
      }
      return { ...m, tools: [...m.tools, { id: ev.id, name: ev.name, args: ev.args, status: ev.status, summary: ev.summary, startedAt: Date.now() }] }
    }
    case 'scene':
      return { ...m, scenes: [...m.scenes, ...ev.actions] }
    case 'chart':
      return { ...m, charts: [...m.charts, ev.spec] }
    case 'metrics': {
      const seen = new Set(m.metrics.map((x) => x.label))
      return { ...m, metrics: [...m.metrics, ...ev.items.filter((x) => !seen.has(x.label))].slice(0, 6) }
    }
    case 'receipt':
      return { ...m, receipt: ev.receipt }
    case 'text':
      return { ...m, text: m.text + ev.delta }
    case 'suggestions':
      return { ...m, suggestions: ev.items.slice(0, 3) }
    case 'error':
      return { ...m, error: ev.message }
    case 'done':
      return {
        ...m,
        status: m.status === 'streaming' ? 'done' : m.status,
        endedAt: Date.now(),
        steps: m.steps.map((s) => (s.status === 'active' ? { ...s, status: 'completed' } : s)),
        tools: m.tools.map((t) => (t.status === 'active' ? { ...t, status: 'completed', endedAt: Date.now() } : t)),
      }
  }
  return m
}

function toHistory(messages: UIMessage[]): ChatMessage[] {
  return messages
    .filter((m) => m.role === 'user' || m.text.trim() || m.receipt)
    .map((m) => ({
      role: m.role,
      content:
        m.role === 'user'
          ? m.text
          : m.text.trim() || (m.receipt?.problem?.text ?? m.receipt?.pattern?.text ?? '(показал визуализацию на карте)'),
    }))
    .slice(-11)
}

export function useAgentChat() {
  const [messages, setMessages] = useState<UIMessage[]>([])
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState<boolean | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const msgsRef = useRef<UIMessage[]>([])
  msgsRef.current = messages

  useEffect(() => {
    let alive = true
    const ping = () =>
      fetch(`${import.meta.env.VITE_API_URL ?? ''}/api/health`)
        .then((r) => alive && setOnline(r.ok))
        .catch(() => alive && setOnline(false))
    ping()
    const t = setInterval(ping, 30_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  const patch = useCallback((id: string, f: (m: UIMessage) => UIMessage) => {
    setMessages((ms) => ms.map((m) => (m.id === id ? f(m) : m)))
  }, [])

  const run = useCallback(
    async (history: UIMessage[], assistant: UIMessage) => {
      const ctrl = new AbortController()
      abortRef.current = ctrl
      setBusy(true)
      let gotAny = false
      try {
        for await (const ev of api.chat(toHistory(history), ctrl.signal)) {
          gotAny = true
          if (ev.type === 'scene' && ev.actions?.length) dispatchScene(ev.actions)
          patch(assistant.id, (m) => reduceEvent(m, ev))
          if (ev.type === 'done') break
        }
        setOnline(true)
        patch(assistant.id, (m) => (m.status === 'streaming' ? reduceEvent(m, { type: 'done' }) : m))
      } catch (e) {
        if (ctrl.signal.aborted) {
          patch(assistant.id, (m) => ({ ...reduceEvent(m, { type: 'done' }), status: 'stopped' }))
        } else {
          const msg = String((e as Error)?.message ?? e)
          const offline = !gotAny && /fetch|network|Failed|500|502|503|504|ECONNREFUSED/i.test(msg)
          if (offline) setOnline(false)
          const friendly = /429/.test(msg)
            ? 'Слишком много вопросов подряд. Подождите минуту и попробуйте снова.'
            : /413/.test(msg)
              ? 'Сообщение слишком длинное — сократите его, пожалуйста.'
              : offline
                ? 'Нет связи с сервером Qala AI. Карта и данные на экране работают, а я отвечу, когда связь вернётся.'
                : 'Ответ прервался. Попробуйте ещё раз.'
          patch(assistant.id, (m) => ({ ...reduceEvent(m, { type: 'done' }), status: 'error', error: friendly, offline }))
        }
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null
        setBusy(false)
      }
    },
    [patch],
  )

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim().slice(0, MAX_INPUT)
      if (!text || abortRef.current) return
      const user = blank('user', text)
      const assistant = blank('assistant')
      const history = [...msgsRef.current.filter((m) => m.status !== 'error'), user]
      setMessages((ms) => [...ms, user, assistant])
      void run(history, assistant)
    },
    [run],
  )

  const retry = useCallback(
    (assistantId: string) => {
      if (abortRef.current) return
      const ms = msgsRef.current
      const idx = ms.findIndex((m) => m.id === assistantId)
      if (idx < 1) return
      const history = ms.slice(0, idx).filter((m) => m.status !== 'error')
      const fresh = blank('assistant')
      setMessages([...ms.slice(0, idx), fresh, ...ms.slice(idx + 1)])
      void run(history, fresh)
    },
    [run],
  )

  const stop = useCallback(() => abortRef.current?.abort(), [])
  const reset = useCallback(() => {
    abortRef.current?.abort()
    setMessages([])
  }, [])

  return { messages, busy, online, send, stop, retry, reset }
}
