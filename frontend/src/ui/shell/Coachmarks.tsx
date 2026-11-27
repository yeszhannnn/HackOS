/** Owner: UI. 3-step onboarding hints (dismissible, remembered in localStorage).
 *  A small white popover anchored to its target — never dims the screen, one at a time. */
import { useEffect, useLayoutEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useApp } from '@/store/app'
import { cn } from '@/lib/utils'
import { useUI } from '../uiStore'
import { Btn, IconBtn } from '../primitives'
import { BASE } from './layout'

const KEY = 'qala.coach.v1'
const W = 320
const GAP = 14
const MARGIN = 16

const STEPS = [
  {
    target: 'rail',
    title: 'Проблемы города',
    text: 'Система сама нашла проблемы в данных. Самые серьёзные — сверху. Нажмите на карточку, чтобы увидеть её на карте.',
    side: 'left' as const,
  },
  {
    target: 'chat',
    title: 'Помощник-аналитик',
    text: 'Спросите обычными словами: «Где больше всего смога?» — он ответит цифрами из базы и покажет на карте.',
    side: 'right' as const,
  },
  {
    target: 'legend',
    title: 'Два цвета',
    text: 'Тёмный — проблема, зелёный — решение. Чем серьёзнее проблема, тем длиннее шкала в карточке.',
    side: 'top' as const,
  },
]

export default function Coachmarks() {
  const screen = useApp((s) => s.screen)
  const stage = useApp((s) => s.cameraStage)
  const chatOpen = useApp((s) => s.chatOpen)
  const selected = useApp((s) => s.selectedProblem)
  const step = useUI((s) => s.coachStep)
  const setStep = useUI((s) => s.setCoachStep)
  const running = useUI((s) => s.autopilot.running)
  const [rect, setRect] = useState<DOMRect | null>(null)

  // start once, a moment after the camera arrived in the city
  useEffect(() => {
    if (screen !== 'city' || stage !== 'city' || running || selected) return
    if (localStorage.getItem(KEY) || new URLSearchParams(location.search).has('nocoach')) return
    const t = setTimeout(() => useUI.getState().coachStep === null && setStep(0), 1600)
    return () => clearTimeout(t)
  }, [screen, stage, running, selected, setStep])

  useEffect(() => {
    if (running || selected || screen !== 'city') setStep(null)
  }, [running, selected, screen, setStep])

  const cur = step != null ? STEPS[step] : null
  useEffect(() => {
    // the chat must be visible to point at it
    if (cur?.target === 'chat' && !chatOpen) useApp.getState().setChatOpen(true)
  }, [cur, chatOpen])

  useLayoutEffect(() => {
    if (!cur) return setRect(null)
    const measure = () => {
      const el = document.querySelector(`[data-coach="${cur.target}"]`)
      setRect(el ? el.getBoundingClientRect() : null)
    }
    measure()
    const t = setTimeout(measure, 400)
    window.addEventListener('resize', measure)
    return () => {
      clearTimeout(t)
      window.removeEventListener('resize', measure)
    }
  }, [cur])

  const done = () => {
    localStorage.setItem(KEY, '1')
    setStep(null)
  }
  const next = () => (step != null && step < STEPS.length - 1 ? setStep(step + 1) : done())

  useEffect(() => {
    if (step == null) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && done()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  })

  // anchor next to the target, clamped to the viewport
  const pos = (() => {
    if (!rect || !cur) return { left: 0, top: 0 }
    const vw = window.innerWidth
    const vh = window.innerHeight
    let left = 0
    let top = 0
    if (cur.side === 'left') {
      left = rect.left - W - GAP
      top = rect.top + 24
    } else if (cur.side === 'right') {
      left = rect.right + GAP
      top = rect.top + 96
    } else {
      left = rect.left + rect.width / 2 - W / 2
      top = rect.top - GAP - 200
    }
    return {
      left: Math.max(MARGIN, Math.min(vw - W - MARGIN, left)),
      top: Math.max(MARGIN, Math.min(vh - 220 - MARGIN, top)),
    }
  })()

  return (
    <AnimatePresence>
      {cur && rect && (
        <motion.div
          key={step}
          role="dialog"
          aria-labelledby="coach-title"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.12 } }}
          transition={BASE}
          className="fixed z-[60] rounded-lg border border-line bg-card p-4 shadow-3"
          style={{ width: W, left: pos.left, top: pos.top }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="pt-1 text-caption text-ink-45">
              Подсказка {step! + 1} из {STEPS.length}
            </div>
            <IconBtn icon={X} label="Закрыть подсказки" onClick={done} className="-mr-2 -mt-2 size-9" />
          </div>
          <h3 id="coach-title" className="text-h2 text-ink">
            {cur.title}
          </h3>
          <p className="mt-1 text-[15px] leading-[22px] text-ink-70">{cur.text}</p>
          <div className="mt-4 flex items-center justify-between">
            <div className="flex gap-1.5" aria-hidden>
              {STEPS.map((_, i) => (
                <span key={i} className={cn('h-1.5 rounded-full transition-all duration-[180ms]', i === step ? 'w-5 bg-green' : 'w-1.5 bg-line-strong')} />
              ))}
            </div>
            <div className="flex items-center gap-1">
              {step! < STEPS.length - 1 && (
                <Btn variant="ghost" onClick={done} className="px-3">
                  Пропустить
                </Btn>
              )}
              <Btn variant="primary" onClick={next} autoFocus>
                {step === STEPS.length - 1 ? 'Понятно' : 'Дальше'}
              </Btn>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
