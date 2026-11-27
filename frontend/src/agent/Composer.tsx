import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Mic, Square } from 'lucide-react'
import { PromptInput, PromptInputActions, PromptInputTextarea } from '@/components/prompt-kit/prompt-input'
import VoicePill from '@/components/reactbits/VoicePill'
import { cn } from '@/lib/utils'
import { speechRecognitionSupported, startDictation } from './speech'

const MAX = 2000

/** Input: Enter to send, Shift+Enter newline, stop while streaming, ru-RU voice dictation. */
export default function Composer({ busy, onSend, onStop }: { busy: boolean; onSend: (t: string) => void; onStop: () => void }) {
  const [value, setValue] = useState('')
  const [listening, setListening] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)
  const canVoice = speechRecognitionSupported()

  useEffect(() => () => stopRef.current?.(), [])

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

  return (
    <PromptInput
      value={value}
      onValueChange={(v) => setValue(v.slice(0, MAX))}
      isLoading={busy}
      onSubmit={submit}
      className="rounded-[20px] border border-white/10 bg-ink-900/70 p-1.5 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.7)] focus-within:border-iris-400/40"
    >
      <PromptInputTextarea
        placeholder={listening ? 'Слушаю… говорите' : 'Спросите о городе или опишите ситуацию…'}
        className="min-h-[44px] bg-transparent px-2.5 py-2 text-[16px] text-ink-50 placeholder:text-ink-400"
        aria-label="Вопрос для Qala AI"
      />
      <PromptInputActions className="flex items-center justify-between gap-2 px-1 pb-0.5">
        <div className="flex items-center gap-2">
          {canVoice &&
            (listening ? (
              <VoicePill
                mode="toggle"
                reactive="mic"
                accentColor="#9b8cff"
                iconColor="#e3edf0"
                background="rgb(155 140 255 / 0.16)"
                size={40}
                ariaLabel="Остановить запись"
                onStop={stopVoice}
              />
            ) : (
              <button
                type="button"
                onClick={startVoice}
                disabled={busy}
                className="inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[13px] text-ink-200 transition-colors hover:bg-white/[0.08] disabled:opacity-40"
                aria-label="Сказать голосом"
              >
                <Mic className="h-4 w-4" />
                Голосом
              </button>
            ))}
          {value.length > MAX * 0.8 && <span className="text-[12px] text-ink-400 tabular">{value.length}/{MAX}</span>}
        </div>
        <button
          type="button"
          onClick={busy ? onStop : submit}
          disabled={!busy && !value.trim()}
          aria-label={busy ? 'Остановить ответ' : 'Отправить'}
          className={cn(
            'inline-flex h-11 w-11 items-center justify-center rounded-full transition-all',
            busy
              ? 'bg-white/10 text-ink-50 hover:bg-white/15'
              : 'bg-ai-gradient text-ink-950 shadow-glow-iris disabled:bg-none disabled:bg-white/8 disabled:text-ink-400 disabled:shadow-none',
          )}
        >
          {busy ? <Square className="h-4 w-4 fill-current" /> : <ArrowUp className="h-5 w-5" strokeWidth={2.4} />}
        </button>
      </PromptInputActions>
    </PromptInput>
  )
}
