import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowUp, Mic, Square } from 'lucide-react'
import { useApp } from '@/store/app'
import { IconBtn } from '@/ui/primitives'
import { STROKE } from '@/ui/tokens'
import { cn } from '@/lib/utils'
import { speechRecognitionSupported, startDictation } from './speech'

const MAX = 2000
const MAX_H = 168

const COPY = {
  ru: { ph: 'Спросите о городе…', listening: 'Слушаю, говорите…', voice: 'Сказать голосом', stopVoice: 'Остановить запись', send: 'Отправить', stop: 'Остановить ответ', label: 'Вопрос для Qala AI' },
  kk: { ph: 'Қала туралы сұраңыз…', listening: 'Тыңдап тұрмын, айтыңыз…', voice: 'Дауыспен айту', stopVoice: 'Жазуды тоқтату', send: 'Жіберу', stop: 'Жауапты тоқтату', label: 'Qala AI-ға сұрақ' },
}

/** Input: Enter to send, Shift+Enter newline, stop while streaming, ru-RU voice dictation. */
export default function Composer({ busy, onSend, onStop }: { busy: boolean; onSend: (t: string) => void; onStop: () => void }) {
  const [value, setValue] = useState('')
  const [listening, setListening] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)
  const ta = useRef<HTMLTextAreaElement>(null)
  const canVoice = speechRecognitionSupported()
  const lang = useApp((s) => s.lang)
  const c = COPY[lang] ?? COPY.ru

  useEffect(() => () => stopRef.current?.(), [])

  // auto-grow up to MAX_H
  useLayoutEffect(() => {
    const el = ta.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_H)}px`
  }, [value])

  const submit = () => {
    const t = value.trim()
    if (!t || busy) return
    onSend(t)
    setValue('')
  }

  const startVoice = () => {
    if (listening) return
    setListening(true)
    const base = value ? `${value.trim()} ` : ''
    stopRef.current = startDictation(
      'ru-RU',
      (text, final) => {
        setValue((base + text).slice(0, MAX))
        if (final) {
          stopRef.current = null
          setListening(false)
          const t = (base + text).trim()
          if (t) {
            onSend(t)
            setValue('')
          }
        }
      },
      () => setListening(false),
    )
  }
  const stopVoice = () => {
    stopRef.current?.()
    stopRef.current = null
    setListening(false)
  }

  const hasText = !!value.trim()

  return (
    <div
      onClick={() => ta.current?.focus()}
      className="flex cursor-text items-end gap-1 rounded-xl border border-line bg-card p-1.5 shadow-1 transition-[border-color,box-shadow] duration-[180ms] ease-out focus-within:border-green-line focus-within:shadow-[var(--focus-ring)]"
    >
      {canVoice && (
        <IconBtn
          icon={Mic}
          label={listening ? c.stopVoice : c.voice}
          active={listening}
          aria-pressed={listening}
          disabled={busy && !listening}
          onClick={(e) => {
            e.stopPropagation()
            if (listening) stopVoice()
            else startVoice()
          }}
          className={cn('disabled:opacity-40', listening && 'animate-skeleton')}
        />
      )}
      <div className="min-w-0 flex-1">
        <textarea
          ref={ta}
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value.slice(0, MAX))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
          placeholder={listening ? c.listening : c.ph}
          aria-label={c.label}
          className={cn(
            'scroll-thin block max-h-[168px] min-h-11 w-full resize-none bg-transparent py-2.5 text-body text-ink outline-none placeholder:text-ink-45 focus-visible:shadow-none',
            canVoice ? 'px-1' : 'px-3',
          )}
        />
        {value.length > MAX * 0.8 && (
          <div className="tabular px-1 pb-1 text-caption text-ink-45">
            {value.length}/{MAX}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          if (busy) onStop()
          else submit()
        }}
        disabled={!busy && !hasText}
        aria-label={busy ? c.stop : c.send}
        title={busy ? c.stop : c.send}
        className={cn(
          'pressable inline-flex size-11 shrink-0 items-center justify-center rounded-full',
          busy ? 'bg-ink text-card hover:bg-ink-70' : hasText ? 'bg-green text-card hover:bg-green-hover active:bg-green-press' : 'bg-line text-ink-45',
        )}
      >
        {busy ? <Square className="size-4 fill-current" strokeWidth={STROKE} aria-hidden /> : <ArrowUp className="size-5" strokeWidth={2} aria-hidden />}
      </button>
    </div>
  )
}
