/** Owner: UI. Small shared building blocks — every button is icon + text and ≥44 px. */
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { motion } from 'motion/react'
import type { LucideIcon } from 'lucide-react'
import { RotateCw, CloudOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Metric, Tone } from '@/types/contracts'
import Counter from '@/components/reactbits/Counter'
import Magnet from '@/components/reactbits/Magnet'
import { TextShimmer } from '@/components/motion-primitives/text-shimmer'
import { TONE, alpha } from './tokens'
import { numParts } from './format'

type Variant = 'primary' | 'ghost' | 'soft' | 'tone'

export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: LucideIcon
  iconRight?: LucideIcon
  variant?: Variant
  tone?: Tone
  size?: 'md' | 'lg' | 'sm'
  magnetic?: boolean
}

export const Btn = forwardRef<HTMLButtonElement, BtnProps>(function Btn(
  { icon: Icon, iconRight: IconR, variant = 'soft', tone = 'success', size = 'md', magnetic, className, children, style, ...rest },
  ref,
) {
  const c = TONE[tone]
  const sizes = {
    sm: 'h-10 px-3.5 text-[14px] gap-2 rounded-[14px]',
    md: 'h-11 px-4 text-[15px] gap-2 rounded-[16px]',
    lg: 'h-14 px-6 text-[17px] gap-2.5 rounded-[20px]',
  }
  const variants: Record<Variant, string> = {
    primary:
      'text-ink-950 font-semibold bg-[linear-gradient(120deg,#9bf8d9,#5cf2c2_40%,#3cc8f0)] shadow-[0_10px_30px_-10px_rgba(92,242,194,.7),inset_0_1px_0_rgba(255,255,255,.5)] hover:brightness-110',
    ghost: 'text-ink-200 hover:text-ink-50 hover:bg-white/[0.06]',
    soft: 'text-ink-100 bg-white/[0.05] border border-white/[0.08] hover:bg-white/[0.09] hover:border-white/[0.14]',
    tone: 'font-medium border',
  }
  const btn = (
    <button
      ref={ref}
      className={cn(
        'relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap transition-[background,border-color,filter,color,box-shadow,transform] duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/80 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-900',
        sizes[size],
        variants[variant],
        className,
      )}
      style={
        variant === 'tone'
          ? { color: c, background: alpha(c, 0.1), borderColor: alpha(c, 0.3), ...style }
          : style
      }
      {...rest}
    >
      {Icon && <Icon className={size === 'lg' ? 'size-5' : 'size-[18px]'} strokeWidth={2} aria-hidden />}
      {children}
      {IconR && <IconR className="size-[18px]" strokeWidth={2} aria-hidden />}
    </button>
  )
  if (!magnetic) return btn
  return (
    <Magnet padding={40} magnetStrength={4} maxOffset={10} wrapperClassName={className?.includes('w-full') ? 'block w-full' : 'inline-block'} innerClassName={className?.includes('w-full') ? 'w-full' : undefined}>
      {btn}
    </Magnet>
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
        'inline-flex size-11 shrink-0 items-center justify-center rounded-[14px] text-ink-200 transition-colors hover:bg-white/[0.07] hover:text-ink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/80',
        active && 'bg-white/[0.08] text-ink-50',
        className,
      )}
      {...rest}
    >
      <Icon className="size-5" strokeWidth={2} aria-hidden />
    </button>
  )
}

export function ToneDot({ tone, pulse, className }: { tone: Tone; pulse?: boolean; className?: string }) {
  const c = TONE[tone]
  return (
    <span className={cn('relative inline-flex size-2.5 shrink-0', className)}>
      {pulse && <span className="absolute inset-0 rounded-full animate-pulse-ring" style={{ background: c }} />}
      <span className="relative inline-flex size-2.5 rounded-full" style={{ background: c, boxShadow: `0 0 10px ${alpha(c, 0.8)}` }} />
    </span>
  )
}

export function Chip({
  tone = 'neutral',
  children,
  className,
  icon: Icon,
  mono,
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
  const c = TONE[tone]
  const Comp = onClick ? 'button' : 'span'
  return (
    <Comp
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13px] leading-none',
        mono && 'font-mono text-[12px]',
        onClick && 'cursor-pointer transition-colors hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70',
        className,
      )}
      style={{ color: tone === 'neutral' ? '#b5c8cf' : c, background: alpha(c, 0.09), borderColor: alpha(c, 0.24) }}
    >
      {Icon && <Icon className="size-3.5" strokeWidth={2.2} aria-hidden />}
      {children}
    </Comp>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn('rounded-2xl bg-[linear-gradient(90deg,rgba(255,255,255,.03),rgba(255,255,255,.08),rgba(255,255,255,.03))] bg-[length:200%_100%] animate-shimmer', className)}
    />
  )
}

export function Thinking({ children = 'ИИ анализирует…', className }: { children?: string; className?: string }) {
  return (
    <TextShimmer as="span" duration={1.8} className={cn('text-[15px] [--base-color:#9b8cff] [--base-gradient-color:#e3edf0]', className)}>
      {children}
    </TextShimmer>
  )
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
    <div className={cn('flex flex-col items-center justify-center gap-3 rounded-[22px] border border-dashed border-white/10 px-6 py-8 text-center', className)}>
      <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-white/[0.05] text-ink-300">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="text-[16px] font-medium text-ink-100">{title}</div>
      {hint && <div className="max-w-[34ch] text-[14px] leading-snug text-ink-300">{hint}</div>}
      {onRetry && (
        <Btn icon={RotateCw} size="sm" onClick={onRetry}>
          Повторить
        </Btn>
      )}
    </div>
  )
}

/** Large animated number + unit + label. */
export function BigMetric({ m, size = 40, className }: { m: Metric; size?: number; className?: string }) {
  const tone = m.tone ?? 'data'
  const c = TONE[tone]
  const p = numParts(m.value)
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <div className="flex items-baseline gap-1.5" style={{ color: c }}>
        <Counter
          value={p.value}
          decimals={p.decimals}
          locale="ru-RU"
          fontSize={size}
          fontWeight={600}
          textColor={c}
          duration={0.9}
          className="font-sans leading-none tracking-tight [text-shadow:0_0_24px_currentColor]"
        />
        <span className="text-[15px] font-medium leading-none opacity-90">
          {p.suffix}
          {m.unit ? ` ${m.unit}` : ''}
        </span>
      </div>
      <div className="flex items-center gap-1.5 text-[14px] leading-snug text-ink-300">
        <span className="truncate">{m.label}</span>
        {m.delta != null && m.delta !== 0 && (
          <span className="tabular shrink-0 text-[13px]" style={{ color: m.delta > 0 ? TONE.danger : TONE.success }}>
            {m.delta > 0 ? '▲' : '▼'} {Math.round(Math.abs(m.delta) * 100)}%
          </span>
        )}
        {m.is_estimate && <span className="shrink-0 rounded-md bg-white/5 px-1.5 text-[11px] text-ink-300" title="Оценка модели">оценка</span>}
      </div>
    </div>
  )
}

export function SectionLabel({ children, className, tone }: { children: ReactNode; className?: string; tone?: Tone }) {
  return (
    <div
      className={cn('mb-2.5 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.14em] text-ink-300', className)}
      style={tone ? { color: alpha(TONE[tone], 0.9) } : undefined}
    >
      {children}
    </div>
  )
}

export const fadeUp = {
  hidden: { opacity: 0, y: 14, filter: 'blur(6px)' },
  show: (i = 0) => ({
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: { delay: i * 0.06, duration: 0.55, ease: [0.16, 1, 0.3, 1] as const },
  }),
}

export const Stagger = ({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) => (
  <motion.div
    className={className}
    initial="hidden"
    animate="show"
    variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: delay } } }}
  >
    {children}
  </motion.div>
)

export const StaggerItem = ({ children, className }: { children: ReactNode; className?: string }) => (
  <motion.div
    className={className}
    variants={{
      hidden: { opacity: 0, y: 12, filter: 'blur(6px)' },
      show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] } },
    }}
  >
    {children}
  </motion.div>
)
