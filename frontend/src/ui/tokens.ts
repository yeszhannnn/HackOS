/** Owner: UI. Colour = meaning. One source of truth for JS-side colours (charts, canvases, inline styles). */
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

export const TONE: Record<Tone, string> = {
  danger: '#ff7a6b',
  warning: '#ffc24b',
  success: '#5cf2c2',
  data: '#3cc8f0',
  money: '#f5c451',
  ai: '#9b8cff',
  neutral: '#7f9ba6',
}

/** lighter companions for gradients */
export const TONE_SOFT: Record<Tone, string> = {
  danger: '#ffa99f',
  warning: '#ffe08a',
  success: '#9bf8d9',
  data: '#8ee3fb',
  money: '#ffe08a',
  ai: '#c6bcff',
  neutral: '#b5c8cf',
}

export const INK = {
  950: '#03070a',
  900: '#060d12',
  800: '#0b161d',
  700: '#12212a',
  600: '#1b2f3a',
  500: '#2a4451',
  400: '#4d6b78',
  300: '#7f9ba6',
  200: '#b5c8cf',
  100: '#e3edf0',
  50: '#f4f9fa',
}

export const SERIES_ORDER: Tone[] = ['data', 'ai', 'success', 'money', 'danger', 'warning', 'neutral']

export function alpha(hex: string, a: number) {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`
}

/** severity 0..100 → tone */
export function severityTone(s: number): Tone {
  if (s >= 70) return 'danger'
  if (s >= 45) return 'warning'
  return 'data'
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
