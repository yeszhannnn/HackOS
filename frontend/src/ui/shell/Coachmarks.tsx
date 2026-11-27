/** Owner: UI. 3-step onboarding coach-marks (dismissible, remembered in localStorage). */
import { useEffect, useLayoutEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, X } from 'lucide-react'
import { useApp } from '@/store/app'
import { useUI } from '../uiStore'
import { Btn } from '../primitives'

const KEY = 'qala.coach.v1'

const STEPS = [
  {
    target: 'rail',
    title: 'Проблемы города',
    text: 'Алгоритм сам нашёл проблемы в данных. Самые серьёзные — сверху. Нажмите на карточку, чтобы увидеть её на карте.',
    side: 'left' as const,
  },
  {
    target: 'chat',
    title: 'ИИ-помощник',
    text: 'Спросите обычными словами: «Где больше всего смога?» — ИИ ответит цифрами из базы и покажет на карте.',
    side: 'right' as const,
  },
  {
    target: 'legend',
    title: 'Цвет = смысл',
    text: 'Красный — проблема, зелёный — решение, голубой — данные, золотой — деньги, фиолетовый — работа ИИ.',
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

  // start once, after the camera arrived in the city
  useEffect(() => {
    if (screen !== 'city' || stage !== 'city' || running || selected) return
    if (localStorage.getItem(KEY) || new URLSearchParams(location.search).has('nocoach')) return
    const t = setTimeout(() => useUI.getState().coachStep === null && setStep(0), 1200)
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
    const t = setTimeout(measure, 450)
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

  const pad = 8
  const card = (() => {
    if (!rect || !cur) return { left: 0, top: 0 }
    const W = 340
    if (cur.side === 'left') return { left: rect.left - W - 24, top: rect.top + 40 }
    if (cur.side === 'right') return { left: rect.right + 24, top: rect.top + 80 }
    return { left: rect.left + rect.width / 2 - W / 2, top: rect.top - 210 }
  })()

  return (
    <AnimatePresence>
      {cur && rect && (
        <motion.div key="coach" className="fixed inset-0 z-[60]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div
            className="pointer-events-none absolute rounded-[30px] ring-2 ring-mint-400/70"
            animate={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
            transition={{ type: 'spring', stiffness: 200, damping: 28 }}
            style={{ boxShadow: '0 0 0 9999px rgba(3,7,10,.62), 0 0 40px rgba(92,242,194,.35)' }}
          />
          <motion.div
            role="dialog"
            aria-labelledby="coach-title"
            className="glass-strong absolute w-[340px] !rounded-[24px] p-5"
            key={step}
            initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)', left: card.left, top: card.top }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="text-[13px] font-semibold uppercase tracking-[0.14em] text-mint-400">
                Подсказка {step! + 1} из {STEPS.length}
              </div>
              <button onClick={done} aria-label="Закрыть подсказки" className="-mr-2 -mt-2 flex size-11 items-center justify-center rounded-full text-ink-300 hover:bg-white/10 hover:text-ink-50">
                <X className="size-5" />
              </button>
            </div>
            <h3 id="coach-title" className="mt-1 text-[20px] font-semibold text-ink-50">
              {cur.title}
            </h3>
            <p className="mt-2 text-[16px] leading-relaxed text-ink-200">{cur.text}</p>
            <div className="mt-4 flex items-center justify-between">
              <div className="flex gap-1.5">
                {STEPS.map((_, i) => (
                  <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? 'w-6 bg-mint-400' : 'w-1.5 bg-white/20'}`} />
                ))}
              </div>
              <Btn variant="primary" iconRight={ArrowRight} onClick={next} autoFocus>
                {step === STEPS.length - 1 ? 'Понятно' : 'Дальше'}
              </Btn>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
