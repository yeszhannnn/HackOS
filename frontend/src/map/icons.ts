/** Owner: 3D/VFX. Problem marker discs (SVG data URLs) + particle sprites, generated at runtime. */
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  Building2,
  Bus,
  Droplets,
  Factory,
  Flame,
  GraduationCap,
  HeartPulse,
  Leaf,
  RadioTower,
  Sun,
  Thermometer,
  Trees,
  Users,
} from 'lucide-react'
import type { Domain } from '@/types/contracts'
import { C, DOMAIN, SCENE, STROKE } from '@/ui/tokens'

type IconC = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>

/** Same glyphs as the UI (tokens.DOMAIN) so the map and the panels speak one language. */
export const DOMAIN_ICON = Object.fromEntries(Object.entries(DOMAIN).map(([k, v]) => [k, v.icon as IconC])) as Record<Domain, IconC>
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

export type MarkerState = 'rest' | 'hover' | 'selected'
/** Marker footprint in CSS px: a 36px disc plus room for the soft shadow-2 underneath. */
export const MARKER_PX = 52
const DISC = 36

/**
 * Problem marker: white 36px disc, 1px hairline, shadow-2, lucide glyph in ink (stroke 1.75).
 * hover → line-strong border; selected → ink fill with a white glyph.
 * Rendered at 2× for crisp billboards. Returns an SVG data URL.
 */
export function markerIcon(Icon: IconC, state: MarkerState, key = '') {
  const k = `${key || Icon.displayName || ''}|${state}`
  const hit = cache.get(k)
  if (hit) return hit
  const S = MARKER_PX
  const c = S / 2
  const r = DISC / 2
  const sel = state === 'selected'
  const fill = sel ? C.ink : C.card
  const stroke = sel ? C.ink : state === 'hover' ? C.lineStrong : C.line
  const glyphColor = sel ? C.card : C.ink
  const g = 18
  const glyph = renderToStaticMarkup(createElement(Icon, { size: g, color: glyphColor, strokeWidth: STROKE }))
    .replace('<svg ', `<svg x="${c - g / 2}" y="${c - g / 2 - 2}" `)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S * 2}" height="${S * 2}" viewBox="0 0 ${S} ${S}">
<defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="4" stdDeviation="${state === 'rest' ? 4 : 5}" flood-color="${C.ink}" flood-opacity="${state === 'rest' ? 0.08 : 0.12}"/></filter></defs>
<circle cx="${c}" cy="${c - 2}" r="${r - 0.5}" fill="${fill}" stroke="${stroke}" stroke-width="1" filter="url(#s)"/>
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
    c.fillStyle = SCENE.debris
    c.beginPath()
    c.moveTo(2, 5)
    c.lineTo(12, 2)
    c.lineTo(14, 11)
    c.lineTo(5, 14)
    c.closePath()
    c.fill()
  }),
}
