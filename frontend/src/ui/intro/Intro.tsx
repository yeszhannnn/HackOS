/** Owner: UI. INTRO — the 10-second hook. Full-screen living background (the only WebGL besides Cesium). */
import { useRef } from 'react'
import { motion } from 'motion/react'
import { ArrowRight, Database, Lightbulb, Play, Sparkles } from 'lucide-react'
import Galaxy from '@/components/reactbits/Galaxy'
import Noise from '@/components/reactbits/Noise'
import GradientText from '@/components/reactbits/GradientText'
import StarBorder from '@/components/reactbits/StarBorder'
import CountUp from '@/components/reactbits/CountUp'
import { AnimatedBeam } from '@/components/magicui/animated-beam'
import { useApp } from '@/store/app'
import { useOverview } from '../data'
import { useT } from '../i18n'
import { Btn, Skeleton, ToneDot } from '../primitives'
import { numParts, plural } from '../format'
import { openCity } from '../flow'
import { startAutopilot } from '../autopilot'

const ease = [0.16, 1, 0.3, 1] as const

export default function Intro() {
  const t = useT()
  const lang = useApp((s) => s.lang)
  const ov = useOverview()

  return (
    <motion.section
      key="intro"
      className="absolute inset-0 z-30 overflow-hidden bg-ink-950"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.08, filter: 'blur(14px)', transition: { duration: 1.1, ease } }}
    >
      {/* living background: CSS aurora blobs + Galaxy stars (one WebGL) + film grain (2D) */}
      <div aria-hidden className="qala-aurora absolute inset-0" />
      <div className="absolute inset-0">
      <Galaxy
        transparent
        density={0.9}
        starSpeed={0.35}
        speed={0.6}
        glowIntensity={0.35}
        saturation={0.6}
        hueShift={160}
        twinkleIntensity={0.5}
        rotationSpeed={0.04}
        mouseRepulsion
        repulsionStrength={1.5}
        starColors={['#9bf8d9', '#8ee3fb', '#c6bcff', '#ffffff']}
        dpr={1}
      />
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(3,7,10,.85)_85%)]" />
      <Noise opacity={0.05} fps={12} blendMode="overlay" className="pointer-events-none absolute inset-0" />

      <div className="relative z-10 mx-auto flex h-full max-w-[1180px] flex-col items-center justify-center px-6 text-center">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.8, ease }}
          className="glass mb-7 inline-flex items-center gap-2.5 rounded-full px-4 py-2 text-[14px] text-ink-200"
        >
          <ToneDot tone="success" pulse />
          Decision Intelligence · {t('oskemen')}, Казахстан
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 24, filter: 'blur(16px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ delay: 0.2, duration: 1.2, ease }}
          className="font-display text-[clamp(64px,10vw,148px)] font-semibold leading-[0.95] tracking-[-0.03em]"
        >
          <GradientText
            colors={['#9bf8d9', '#3cc8f0', '#9b8cff', '#5cf2c2', '#9bf8d9']}
            animationSpeed={6}
            variant="flow"
            glow={0.35}
            className="!p-0"
          >
            Qala AI
          </GradientText>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55, duration: 0.9, ease }}
          className="mt-6 max-w-[30ch] text-balance text-[clamp(22px,2.4vw,32px)] font-medium leading-tight text-ink-50"
        >
          {t('tagline')}
        </motion.p>

        {/* live numbers from /api/overview — never invented */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8, duration: 0.9, ease }}
          className="mt-9 flex min-h-[86px] flex-wrap items-stretch justify-center gap-3"
        >
          {ov.data ? (
            <>
              <Stat value={ov.data.sources} label={lang === 'kk' ? t('sources') : plural(ov.data.sources, 'источник', 'источника', 'источников')} tone="#3cc8f0" />
              <Stat value={ov.data.rows} label={t('rows')} tone="#8ee3fb" />
              <Stat value={ov.data.problems} label={lang === 'kk' ? t('problemsFound') : `${plural(ov.data.problems, 'проблема найдена', 'проблемы найдены', 'проблем найдено')} алгоритмом`} tone="#ff7a6b" />
            </>
          ) : ov.error ? (
            <div className="glass flex items-center gap-3 rounded-[22px] px-5 text-[15px] text-ink-300">
              <ToneDot tone="warning" />
              {t('noApi')} — карта и ИИ-помощник доступны
            </div>
          ) : (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-[86px] w-[200px] rounded-[22px]" />)
          )}
        </motion.div>

        {ov.data?.headline && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.6, duration: 0.8 }}
            className="mt-5 inline-flex max-w-[60ch] items-center gap-2.5 rounded-full border border-coral-400/25 bg-coral-400/[0.08] px-4 py-2 text-[15px] text-coral-300"
          >
            <ToneDot tone="danger" pulse />
            {ov.data.headline}
          </motion.div>
        )}

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.0, duration: 0.9, ease }}
          className="mt-10 flex flex-wrap items-center justify-center gap-4"
        >
          <StarBorder
            onClick={openCity}
            color="#9bf8d9"
            trailColor="#3cc8f0"
            radius={22}
            thickness={1.5}
            stars={2}
            glow={1}
            sparkle
            duration={3.2}
            backgroundColor="linear-gradient(120deg, rgba(92,242,194,.22), rgba(60,200,240,.14))"
            borderColor="rgba(155,248,217,.35)"
            textColor="#f4f9fa"
            className="h-16 px-8 text-[19px] font-semibold shadow-[0_20px_60px_-15px_rgba(92,242,194,.55)]"
            data-autofocus
          >
            {t('openCity')}
            <ArrowRight className="size-5" />
          </StarBorder>
          <Btn icon={Play} size="lg" variant="ghost" onClick={() => startAutopilot()} className="h-16 text-ink-100">
            {t('autopilot60')}
          </Btn>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.4, duration: 1 }}
          className="mt-14 w-full max-w-[720px]"
        >
          <Explainer />
        </motion.div>
      </div>
    </motion.section>
  )
}

function Stat({ value, label, tone }: { value: number; label: string; tone: string }) {
  const p = numParts(value)
  return (
    <div className="glass flex min-w-[190px] flex-col items-start gap-1 rounded-[22px] px-5 py-4 text-left">
      <div className="flex items-baseline gap-1 font-display text-[34px] font-semibold leading-none tracking-tight" style={{ color: tone, textShadow: `0 0 28px ${tone}66` }}>
        <CountUp to={p.value} decimals={p.decimals} duration={2.2} separator=" " trigger="load" easing="expo" className="tabular" />
        <span className="text-[20px]">{p.suffix}</span>
      </div>
      <div className="text-[15px] text-ink-200">{label}</div>
    </div>
  )
}

function Explainer() {
  const box = useRef<HTMLDivElement>(null)
  const a = useRef<HTMLDivElement>(null)
  const b = useRef<HTMLDivElement>(null)
  const c = useRef<HTMLDivElement>(null)
  const steps = [
    { ref: a, icon: Database, label: 'Данные', hint: 'собираем', color: '#3cc8f0' },
    { ref: b, icon: Sparkles, label: 'Закономерности', hint: 'находим', color: '#9b8cff' },
    { ref: c, icon: Lightbulb, label: 'Решения', hint: 'предлагаем', color: '#5cf2c2' },
  ]
  return (
    <div ref={box} className="relative flex items-center justify-between px-2">
      {steps.map((s) => (
        <div key={s.label} className="relative z-10 flex w-[160px] flex-col items-center gap-2">
          <div
            ref={s.ref}
            className="glass flex size-14 items-center justify-center rounded-[18px]"
            style={{ boxShadow: `0 0 0 1px ${s.color}40, 0 10px 40px -10px ${s.color}90` }}
          >
            <s.icon className="size-6" style={{ color: s.color }} />
          </div>
          <div className="text-[16px] font-medium text-ink-50">{s.label}</div>
          <div className="-mt-1.5 text-[13px] text-ink-300">{s.hint}</div>
        </div>
      ))}
      <AnimatedBeam containerRef={box} fromRef={a} toRef={b} curvature={-30} gradientStartColor="#3cc8f0" gradientStopColor="#9b8cff" pathColor="#b5c8cf" pathOpacity={0.12} pathWidth={2} duration={3.2} startYOffset={-8} endYOffset={-8} />
      <AnimatedBeam containerRef={box} fromRef={b} toRef={c} curvature={-30} gradientStartColor="#9b8cff" gradientStopColor="#5cf2c2" pathColor="#b5c8cf" pathOpacity={0.12} pathWidth={2} duration={3.2} delay={1.6} startYOffset={-8} endYOffset={-8} />
    </div>
  )
}
