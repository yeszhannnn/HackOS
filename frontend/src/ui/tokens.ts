/**
 * Owner: UI. JS mirror of the CSS tokens in index.css (for charts, Cesium, inline styles).
 * Two colours, seriously: green-tinted ink + one green. Nothing else.
 * A raw hex anywhere else in the frontend is a bug — import from here.
 */
import type { Domain, Tone } from '@/types/contracts'
import {
  Wind,
  Zap,
  Droplets,
  Bus,
  HeartPulse,
  GraduationCap,
  Users,
  Banknote,
  HandHeart,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react'

export const C = {
  green: '#16794A',
  greenHover: '#12653D',
  greenPress: '#0E5132',
  greenTint: '#EAF3EE',
  greenLine: '#C9E0D3',
  greenInk: '#0B3B25',
  paper: '#F6F8F6',
  card: '#FFFFFF',
  ink: '#10201A',
  ink70: '#46564F',
  ink45: '#7A8781',
  ink20: '#B9C3BE',
  line: '#E4E9E5',
  lineStrong: '#D2DAD5',
  alert: '#B3261E', // form errors / destructive confirmation ONLY
} as const

/**
 * Contract tones collapse onto the two-colour system:
 *  success / ai  → green  (решение, то что сделала система)
 *  everything else → ink ramp (проблема, данные, деньги) — emphasis by weight, not hue.
 */
export const TONE: Record<Tone, string> = {
  danger: C.ink,
  warning: C.ink70,
  success: C.green,
  data: C.ink70,
  money: C.ink,
  ai: C.green,
  neutral: C.ink45,
}

/** soft fills that pair with TONE */
export const TONE_SOFT: Record<Tone, string> = {
  danger: C.paper,
  warning: C.paper,
  success: C.greenTint,
  data: C.paper,
  money: C.paper,
  ai: C.greenTint,
  neutral: C.paper,
}

/** chart series: ink first, then green, then lighter inks — never a rainbow */
export const SERIES: string[] = [C.ink, C.green, C.ink45, C.greenLine, C.ink20]

/** sequential ramp for choropleths / heatmaps (low → high) */
export const RAMP: string[] = [C.greenTint, C.greenLine, '#7FB497', C.green, C.greenPress]

/** Legacy contrast ramp (50 = strongest text, 950 = page). Kept so older chart code reads correctly on light surfaces. */
export const INK = {
  950: C.card,
  900: C.card,
  800: C.paper,
  700: C.paper,
  600: C.line,
  500: C.lineStrong,
  400: C.ink20,
  300: C.ink45,
  200: C.ink70,
  100: C.ink,
  50: C.ink,
}

export const SERIES_ORDER: Tone[] = ['danger', 'success', 'neutral']

export function alpha(hex: string, a: number) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

/** severity 0..100 → tone (only affects weight/fill, never introduces a hue) */
export function severityTone(s: number): Tone {
  if (s >= 70) return 'danger'
  if (s >= 45) return 'warning'
  return 'neutral'
}

export const DOMAIN: Record<Domain, { ru: string; kk: string; icon: LucideIcon }> = {
  ecology: { ru: 'Экология', kk: 'Экология', icon: Wind },
  energy: { ru: 'Энергетика', kk: 'Энергетика', icon: Zap },
  water: { ru: 'Вода', kk: 'Су', icon: Droplets },
  transport: { ru: 'Транспорт', kk: 'Көлік', icon: Bus },
  health: { ru: 'Здоровье', kk: 'Денсаулық', icon: HeartPulse },
  education: { ru: 'Образование', kk: 'Білім', icon: GraduationCap },
  demography: { ru: 'Население', kk: 'Халық', icon: Users },
  economy: { ru: 'Экономика', kk: 'Экономика', icon: Banknote },
  society: { ru: 'Общество', kk: 'Қоғам', icon: HandHeart },
  safety: { ru: 'Безопасность', kk: 'Қауіпсіздік', icon: ShieldAlert },
}

/** lucide stroke width used everywhere */
export const STROKE = 1.75
