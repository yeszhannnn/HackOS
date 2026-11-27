/**
 * Owner: UI. Shared building blocks. Strictly token-based (index.css / tokens.ts):
 * pill buttons ≥44 px, lucide icons at stroke 1.75, numbers are static text (no rolling counters),
 * motion = short fade + 8 px rise, no blur, no shimmer, no glow.
 */
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { motion } from 'motion/react'
import type { LucideIcon } from 'lucide-react'
import { RotateCw, CloudOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Metric, Tone } from '@/types/contracts'
import { STROKE, TONE } from './tokens'
import { numParts } from './format'

type Variant = 'primary' | 'secondary' | 'ghost' | 'ink' | 'soft' | 'tone'

export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: LucideIcon
  iconRight?: LucideIcon
  variant?: Variant
  /** @deprecated kept for call-site compatibility; colour comes from the variant */
  tone?: Tone
  size?: 'md' | 'lg' | 'sm'
  /** @deprecated magnetic hover was removed */
  magnetic?: boolean
}

const BTN_SIZE = {
  sm: 'h-10 px-4 text-label gap-1.5',
  md: 'h-11 px-5 text-label gap-2',
  lg: 'h-12 px-6 text-[15px] font-semibold gap-2',
}

const BTN_VARIANT: Record<Variant, string> = {
  primary: 'bg-green text-card hover:bg-green-hover active:bg-green-press',
  secondary: 'bg-card text-ink border border-line-strong hover:border-ink-45',
  soft: 'bg-card text-ink border border-line-strong hover:border-ink-45',
  ghost: 'text-ink-70 hover:bg-green-tint hover:text-green-ink',
  ink: 'bg-ink text-card hover:bg-ink-70',
  tone: 'bg-green-tint text-green-ink border border-green-line hover:border-green',
}

export const Btn = forwardRef<HTMLButtonElement, BtnProps>(function Btn(
  { icon: Icon, iconRight: IconR, variant = 'secondary', tone: _tone, size = 'md', magnetic: _m, className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        'pressable relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-full font-semibold disabled:pointer-events-none disabled:bg-line disabled:text-ink-45 disabled:border-transparent',
        BTN_SIZE[size],
        BTN_VARIANT[variant],
        className,
      )}
      {...rest}
    >
      {Icon && <Icon className="size-[18px]" strokeWidth={STROKE} aria-hidden />}
      {children}
      {IconR && <IconR className="size-[18px]" strokeWidth={STROKE} aria-hidden />}
    </button>
  )
})

export function IconBtn({
  icon: Icon,
  label,
  active,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; active?: boolean }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={cn(
        'pressable inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-70 hover:bg-green-tint hover:text-green-ink',
        active && 'bg-ink text-card hover:bg-ink hover:text-card',
        className,
      )}
      {...rest}
    >
      <Icon className="size-5" strokeWidth={STROKE} aria-hidden />
    </button>
  )
}

/** Small status dot. Green = live/ok, ink = everything else. No pulse rings, no glow. */
export function ToneDot({ tone, className }: { tone: Tone; pulse?: boolean; className?: string }) {
  return <span className={cn('inline-flex size-2 shrink-0 rounded-full', className)} style={{ background: TONE[tone] }} />
}

/** Informational chip (FactChip): no border, paper fill. Interactive when onClick is given. */
export function Chip({
  tone = 'neutral',
  children,
  className,
  icon: Icon,
  onClick,
  title,
}: {
  tone?: Tone
  children: ReactNode
  className?: string
  icon?: LucideIcon
  mono?: boolean
  onClick?: () => void
  title?: string
}) {
  const green = tone === 'success' || tone === 'ai'
  const Comp = onClick ? 'button' : 'span'
  return (
    <Comp
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-caption',
        green ? 'bg-green-tint text-green-ink' : 'bg-paper text-ink-70',
        onClick && 'pressable cursor-pointer hover:bg-green-tint hover:text-green-ink',
        className,
      )}
    >
      {Icon && <Icon className="size-3.5" strokeWidth={STROKE} aria-hidden />}
      {children}
    </Comp>
  )
}

/** Solid block at final size, opacity pulse only (no shimmer sweep). */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-skeleton rounded-[14px] bg-line', className)} />
}

/** "Думаю…" — opacity pulse, no gradient shimmer. */
export function Thinking({ children = 'Считаю…', className }: { children?: string; className?: string }) {
  return <span className={cn('animate-skeleton text-label text-ink-70', className)}>{children}</span>
}

export function EmptyState({
  title,
  hint,
  onRetry,
  icon: Icon = CloudOff,
  className,
}: {
  title: string
  hint?: string
  onRetry?: () => void
  icon?: LucideIcon
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 px-6 py-8 text-center', className)}>
      <span className="inline-flex size-12 items-center justify-center rounded-[10px] bg-green-tint text-green">
        <Icon className="size-5" strokeWidth={STROKE} aria-hidden />
      </span>
      <div className="text-h2 text-ink">{title}</div>
      {hint && <div className="max-w-[36ch] text-body text-ink-70">{hint}</div>}
      {onRetry && (
        <Btn icon={RotateCw} size="sm" onClick={onRetry}>
          Повторить
        </Btn>
      )}
    </div>
  )
}

/** Static number + unit + label. Numbers never animate. */
export function BigMetric({ m, size = 30, className }: { m: Metric; size?: number; className?: string }) {
  const p = numParts(m.value)
  const val = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: p.decimals }).format(p.value)
  const green = m.tone === 'success' || m.tone === 'ai'
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <div className={cn('flex items-baseline gap-1.5', green ? 'text-green' : 'text-ink')}>
        <span className="tabular font-bold leading-none tracking-[-0.01em]" style={{ fontSize: size }}>
          {val}
        </span>
        <span className="text-label text-ink-70">
          {p.suffix.trim()}
          {m.unit ? ` ${m.unit}` : ''}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-x-1.5 text-caption text-ink-70">
        <span>{m.label}</span>
        {m.delta != null && m.delta !== 0 && (
          <span className="tabular shrink-0 font-semibold text-ink">
            {m.delta > 0 ? '+' : '−'}
            {Math.round(Math.abs(m.delta) * 100)}%
          </span>
        )}
        {m.is_estimate && (
          <span className="shrink-0 rounded-full bg-paper px-2 text-caption text-ink-45" title="Оценка модели">
            оценка
          </span>
        )}
      </div>
    </div>
  )
}

/** Section header: sentence case, never ALL CAPS. */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string; tone?: Tone }) {
  return <div className={cn('mb-3 flex items-center gap-2 text-label text-ink-45', className)}>{children}</div>
}

const EASE_OUT = [0.22, 0.61, 0.36, 1] as const

/** fade from 0 + 8px rise, 180 ms, 40 ms stagger capped at 6 items */
export const fadeUp = {
  hidden: { opacity: 0, y: 8 },
  show: (i = 0) => ({
    opacity: 1,
    y: 0,
    transition: { delay: Math.min(i, 6) * 0.04, duration: 0.18, ease: EASE_OUT },
  }),
}

export const Stagger = ({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) => (
  <motion.div
    className={className}
    initial="hidden"
    animate="show"
    variants={{ hidden: {}, show: { transition: { staggerChildren: 0.04, delayChildren: delay } } }}
  >
    {children}
  </motion.div>
)

export const StaggerItem = ({ children, className }: { children: ReactNode; className?: string }) => (
  <motion.div
    className={className}
    variants={{
      hidden: { opacity: 0, y: 8 },
      show: { opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE_OUT } },
    }}
  >
    {children}
  </motion.div>
)
