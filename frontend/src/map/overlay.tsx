/** Owner: 3D/VFX. HTML overlays anchored to 3D points (white pills, callout cards) with edge clamping + collision, and the before/after slider. */
import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { ChevronsLeftRight } from 'lucide-react'
import { Cartesian2, Cartesian3, Ellipsoid, EllipsoidalOccluder, SceneTransforms } from 'cesium'
import type { Tone } from '@/types/contracts'
import { C, STROKE } from '@/ui/tokens'
import { core } from './core'
import { isGreenTone } from './geo'

export type OverlayGroup = 'scenario' | 'highlight' | 'focus' | 'fx' | 'markers' | 'regions'
export interface OverlayItem {
  id: string
  /** chip: pill on a hairline stem · label: pill without stem · callout: card with a static number on a stem */
  kind: 'callout' | 'chip' | 'label'
  pos: Cartesian3
  title: string
  value?: string
  unit?: string
  tone: Tone
  group: OverlayGroup
  maxDist?: number
  /** collision: higher priority is placed first, overlapping lower ones are hidden. Undefined = always shown. */
  priority?: number
  /** small colour dot before the text (e.g. choropleth swatch) */
  swatch?: string
  /** 'above' (default): box sits above the point · 'center': box is centred on the point */
  anchor?: 'above' | 'center'
  /** px between the point and the bottom of the box (anchor 'above') */
  gap?: number
  /** emphasised title (marker labels) */
  strong?: boolean
}

/** Groups that are persistent layers, not scenario output: a bare clearOverlay() keeps them. */
const PERSISTENT: OverlayGroup[] = ['markers', 'regions']

interface OverlayState {
  items: OverlayItem[]
  split: number | null
  splitLabels: [string, string]
}
export const useOverlay = create<OverlayState>(() => ({ items: [], split: null, splitLabels: ['До', 'После'] }))

export function addOverlay(item: OverlayItem) {
  useOverlay.setState((s) => ({ items: [...s.items.filter((i) => i.id !== item.id), item] }))
  core.request()
}
export function addOverlays(items: OverlayItem[]) {
  const ids = new Set(items.map((i) => i.id))
  useOverlay.setState((s) => ({ items: [...s.items.filter((i) => !ids.has(i.id)), ...items] }))
  core.request()
}
export function removeOverlay(id: string) {
  useOverlay.setState((s) => ({ items: s.items.filter((i) => i.id !== id) }))
}
export function clearOverlay(groups?: OverlayGroup[]) {
  useOverlay.setState((s) => ({ items: s.items.filter((i) => (groups ? !groups.includes(i.group) : PERSISTENT.includes(i.group))) }))
}
export function setSplit(pos: number | null, labels?: [string, string]) {
  useOverlay.setState((s) => ({ split: pos, splitLabels: labels ?? s.splitLabels }))
  if (core.alive) {
    core.scene.splitPosition = pos ?? 0
    core.request()
  }
}

const scratch = new Cartesian2()
const MARGIN = 12 // never closer than this to the map edge
const PAD = 6 // min gap between two placed labels
const STEM: Record<OverlayItem['kind'], number> = { callout: 28, chip: 22, label: 0 }

/** Floating UI panels over the map (lead's `.surface`): ranked labels never hide underneath them. */
let obstacles: Rect[] = []
let obstaclesAt = 0
function readObstacles(root: HTMLElement) {
  const now = performance.now()
  if (now - obstaclesAt < 400) return obstacles
  obstaclesAt = now
  const o = root.getBoundingClientRect()
  obstacles = []
  for (const el of document.querySelectorAll<HTMLElement>('.surface, [data-map-obstacle]')) {
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    obstacles.push({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height })
  }
  return obstacles
}

const dot = (it: OverlayItem) => it.swatch ?? (isGreenTone(it.tone) ? C.green : C.ink)

type Rect = { x: number; y: number; w: number; h: number }
const hits = (a: Rect, b: Rect) => a.x < b.x + b.w + PAD && b.x < a.x + a.w + PAD && a.y < b.y + b.h + PAD && b.y < a.y + a.h + PAD

export function Overlay() {
  const items = useOverlay((s) => s.items)
  const split = useOverlay((s) => s.split)
  const labels = useOverlay((s) => s.splitLabels)
  const anchors = useRef(new Map<string, HTMLDivElement>())
  const boxes = useRef(new Map<string, HTMLDivElement>())
  const sizes = useRef(new Map<string, [number, number]>())
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const shown = new Set<string>()
    let off: (() => void) | undefined
    let raf = 0
    const hook = () => {
      if (!core.alive) {
        raf = requestAnimationFrame(hook)
        return
      }
      const scene = core.scene
      const update = () => {
        const root = rootRef.current
        if (!root) return
        const W = root.clientWidth
        const H = root.clientHeight
        const cam = scene.camera.positionWC
        const occ = new EllipsoidalOccluder(Ellipsoid.WGS84, cam)
        type Row = { it: OverlayItem; a: HTMLDivElement; b: HTMLDivElement; px: number; py: number; r: Rect | null }
        const rows: Row[] = []
        // ── reads
        for (const it of useOverlay.getState().items) {
          const a = anchors.current.get(it.id)
          const b = boxes.current.get(it.id)
          if (!a || !b) continue
          const d = Cartesian3.distance(cam, it.pos)
          const p = occ.isPointVisible(it.pos) && d < (it.maxDist ?? 90000) ? SceneTransforms.worldToWindowCoordinates(scene, it.pos, scratch) : undefined
          if (!p || p.x < -4 || p.y < -4 || p.x > W + 4 || p.y > H + 4) {
            rows.push({ it, a, b, px: 0, py: 0, r: null })
            continue
          }
          const key = `${it.id}|${it.title}|${it.value ?? ''}`
          let s = sizes.current.get(key)
          if (!s) {
            s = [b.offsetWidth, b.offsetHeight]
            if (s[0] > 0) sizes.current.set(key, s)
          }
          const [w, h] = s
          const gap = it.gap ?? STEM[it.kind]
          let x = p.x - w / 2
          let y = it.anchor === 'center' ? p.y - h / 2 : p.y - gap - h
          x = Math.max(MARGIN, Math.min(W - MARGIN - w, x))
          y = Math.max(MARGIN, Math.min(H - MARGIN - h, y))
          rows.push({ it, a, b, px: p.x, py: p.y, r: { x, y, w, h } })
        }
        // ── collision: fixed items first, then by priority
        const obs = readObstacles(root)
        const placed: Rect[] = [...obs]
        // fixed items slide out from under the side panels (the point itself stays where it is)
        for (const row of rows) {
          const r = row.r
          if (!r || row.it.priority !== undefined) continue
          for (const o of obs) {
            if (o.h < H * 0.4 || !hits(o, r)) continue
            if (o.x + o.w / 2 > W / 2) r.x = Math.max(MARGIN, Math.min(r.x, o.x - PAD - r.w))
            else r.x = Math.min(W - MARGIN - r.w, Math.max(r.x, o.x + o.w + PAD))
          }
          placed.push(r)
        }
        // labels already on screen keep their place (no flicker while the camera moves)
        const rank = (r: Row) => (r.it.priority ?? 0) + (shown.has(r.it.id) ? 1000 : 0)
        const ranked = rows.filter((r) => r.r && r.it.priority !== undefined).sort((a, b) => rank(b) - rank(a))
        for (const row of ranked) {
          // try the natural spot first, then just below / above it
          const r0 = row.r!
          const spot = [0, r0.h + 4, -(r0.h + 4)]
            .map((dy) => ({ ...r0, y: r0.y + dy }))
            .find((c) => c.y >= MARGIN && c.y + c.h <= H - MARGIN && !placed.some((p) => hits(p, c)))
          row.r = spot ?? null
          if (spot) placed.push(spot)
        }
        shown.clear()
        for (const row of rows) if (row.r) shown.add(row.it.id)
        // ── writes
        for (const { a, b, px, py, r } of rows) {
          if (!r) {
            a.style.opacity = '0'
            continue
          }
          a.style.opacity = '1'
          a.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`
          b.style.transform = `translate3d(${(r.x - px).toFixed(1)}px, ${(r.y - py).toFixed(1)}px, 0)`
        }
      }
      off = scene.postRender.addEventListener(update)
    }
    hook()
    return () => {
      cancelAnimationFrame(raf)
      off?.()
    }
  }, [])

  useEffect(() => core.request(), [items])

  const onDrag = (e: React.PointerEvent) => {
    const root = rootRef.current
    if (!root) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const r = root.getBoundingClientRect()
      setSplit(Math.max(0.05, Math.min(0.95, (ev.clientX - r.left) / r.width)))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (split === null) return
    if (e.key === 'ArrowLeft') setSplit(Math.max(0.05, split - 0.05))
    if (e.key === 'ArrowRight') setSplit(Math.min(0.95, split + 0.05))
  }

  const ref = (map: React.RefObject<Map<string, HTMLDivElement>>, id: string) => (el: HTMLDivElement | null) => {
    if (el) map.current.set(id, el)
    else map.current.delete(id)
  }

  return (
    <div ref={rootRef} className="qala-overlay" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      {items.map((it) => {
        const stem = STEM[it.kind]
        return (
          <div key={it.id} ref={ref(anchors, it.id)} className="qala-anchor">
            {stem > 0 && (
              <>
                <span className="qala-stem" style={{ height: stem }} />
                <span className="qala-pin" style={{ background: dot(it) }} />
              </>
            )}
            <div ref={ref(boxes, it.id)} className="qala-box">
              {it.kind === 'callout' ? (
                <div className="qala-card">
                  <div className="qala-card-title">{it.title}</div>
                  {it.value !== undefined && (
                    <div className="qala-card-value" style={{ color: isGreenTone(it.tone) ? C.green : C.ink }}>
                      {it.value}
                      {it.unit && <span className="qala-card-unit">{it.unit}</span>}
                    </div>
                  )}
                </div>
              ) : (
                <div className="qala-pill">
                  {it.swatch && <span className="qala-swatch" style={{ background: dot(it) }} />}
                  <span className={it.strong ? 'qala-pill-strong' : 'qala-pill-text'}>{it.title}</span>
                  {it.value && (
                    <span className="qala-pill-value" style={{ color: isGreenTone(it.tone) ? C.green : C.ink }}>
                      {it.value}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )
      })}
      {split !== null && (
        <>
          <div className="qala-split-line" style={{ left: `${split * 100}%` }} />
          <div
            role="slider"
            tabIndex={0}
            aria-label={`${labels[0]} / ${labels[1]}`}
            aria-valuemin={5}
            aria-valuemax={95}
            aria-valuenow={Math.round(split * 100)}
            onPointerDown={onDrag}
            onKeyDown={onKey}
            className="qala-split-handle"
            style={{ left: `${split * 100}%` }}
          >
            <ChevronsLeftRight size={20} strokeWidth={STROKE} />
          </div>
          <div className="qala-split-label" style={{ right: `calc(${(1 - split) * 100}% + 16px)` }}>
            {labels[0]}
          </div>
          <div className="qala-split-label" data-after="" style={{ left: `calc(${split * 100}% + 16px)` }}>
            {labels[1]}
          </div>
        </>
      )}
    </div>
  )
}
