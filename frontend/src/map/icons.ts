/** Owner: 3D/VFX. Circular glass icon nodes (SVG data URLs) + particle sprites, generated at runtime. */
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  Building2,
  Bus,
  Coins,
  Droplets,
  Factory,
  Flame,
  GraduationCap,
  HandHeart,
  HeartPulse,
  Leaf,
  RadioTower,
  ShieldAlert,
  Sun,
  Thermometer,
  Trees,
  Users,
  Wind,
  Zap,
} from 'lucide-react'
import type { Domain } from '@/types/contracts'

type IconC = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>

export const DOMAIN_ICON: Record<Domain, IconC> = {
  ecology: Wind,
  energy: Zap,
  water: Droplets,
  transport: Bus,
  health: HeartPulse,
  education: GraduationCap,
  demography: Users,
  economy: Coins,
  society: HandHeart,
  safety: ShieldAlert,
}
export const KIND_ICON: Record<string, IconC> = {
  hospital: HeartPulse,
  school: GraduationCap,
  kindergarten: Users,
  housing: Building2,
  factory: Factory,
  park: Trees,
  filter: Leaf,
  solar: Sun,
  sensor: RadioTower,
  tets: Flame,
  boiler: Thermometer,
  bridge: Bus,
  dam: Droplets,
}

const cache = new Map<string, string>()

/** Glass disc with tone ring + glow and a lucide glyph. Returns an SVG data URL (96×96). */
export function nodeIcon(Icon: IconC, tone: string, opts: { size?: number; key?: string } = {}) {
  const size = opts.size ?? 96
  const k = `${opts.key ?? Icon.displayName ?? ''}|${tone}|${size}`
  const hit = cache.get(k)
  if (hit) return hit
  const glyph = renderToStaticMarkup(createElement(Icon, { size: 34, color: tone, strokeWidth: 2 }))
    .replace('<svg ', `<svg x="${size / 2 - 17}" y="${size / 2 - 17}" `)
  const r = size * 0.31
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<defs>
<radialGradient id="g" cx="50%" cy="30%" r="75%"><stop offset="0" stop-color="#1e3440"/><stop offset="1" stop-color="#050b0f"/></radialGradient>
<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${size * 0.05}"/></filter>
</defs>
<circle cx="${size / 2}" cy="${size / 2}" r="${r + 3}" fill="${tone}" opacity="0.55" filter="url(#b)"/>
<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="url(#g)" stroke="${tone}" stroke-width="2.5"/>
<circle cx="${size / 2}" cy="${size / 2}" r="${r - 5}" fill="none" stroke="#ffffff" stroke-opacity="0.08" stroke-width="1"/>
${glyph}
</svg>`
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  cache.set(k, url)
  return url
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  draw(cv.getContext('2d')!)
  return cv
}

export const sprites = {
  soft: canvas(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.4, 'rgba(255,255,255,0.55)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  }),
  smoke: canvas(128, 128, (c) => {
    for (let i = 0; i < 9; i++) {
      const x = 64 + Math.cos(i * 2.4) * 18
      const y = 64 + Math.sin(i * 1.7) * 18
      const g = c.createRadialGradient(x, y, 0, x, y, 46)
      g.addColorStop(0, 'rgba(255,255,255,0.22)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      c.fillStyle = g
      c.fillRect(0, 0, 128, 128)
    }
  }),
  rain: canvas(6, 64, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 64)
    g.addColorStop(0, 'rgba(200,225,255,0)')
    g.addColorStop(0.7, 'rgba(210,232,255,0.6)')
    g.addColorStop(1, 'rgba(230,242,255,0.9)')
    c.fillStyle = g
    c.fillRect(2, 0, 2, 64)
  }),
  snow: canvas(32, 32, (c) => {
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.5, 'rgba(255,255,255,0.7)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 32, 32)
  }),
  debris: canvas(16, 16, (c) => {
    c.fillStyle = 'rgba(40,34,30,0.95)'
    c.beginPath()
    c.moveTo(2, 5)
    c.lineTo(12, 2)
    c.lineTo(14, 11)
    c.lineTo(5, 14)
    c.closePath()
    c.fill()
  }),
}
