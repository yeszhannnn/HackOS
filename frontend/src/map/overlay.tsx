/** Owner: 3D/VFX. HTML overlays anchored to 3D points (callouts with leader lines, label chips) + before/after slider. */
import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { Cartesian2, Cartesian3, Ellipsoid, EllipsoidalOccluder, SceneTransforms } from 'cesium'
import type { Tone } from '@/types/contracts'
import { core } from './core'
import { TONE_HEX } from './geo'

export type OverlayGroup = 'scenario' | 'highlight' | 'focus' | 'fx' | 'markers'
export interface OverlayItem {
  id: string
  kind: 'callout' | 'chip'
  pos: Cartesian3
  title: string
  value?: string
  unit?: string
  tone: Tone
  group: OverlayGroup
  maxDist?: number
}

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
export function removeOverlay(id: string) {
  useOverlay.setState((s) => ({ items: s.items.filter((i) => i.id !== id) }))
}
export function clearOverlay(groups?: OverlayGroup[]) {
  useOverlay.setState((s) => ({ items: groups ? s.items.filter((i) => !groups.includes(i.group)) : [] }))
}
export function setSplit(pos: number | null, labels?: [string, string]) {
  useOverlay.setState((s) => ({ split: pos, splitLabels: labels ?? s.splitLabels }))
  if (core.alive) {
    core.scene.splitPosition = pos ?? 0
    core.request()
  }
}

const scratch = new Cartesian2()

export function Overlay() {
  const items = useOverlay((s) => s.items)
  const split = useOverlay((s) => s.split)
  const labels = useOverlay((s) => s.splitLabels)
  const refs = useRef(new Map<string, HTMLDivElement>())
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let off: (() => void) | undefined
    let raf = 0
    const hook = () => {
      if (!core.alive) {
        raf = requestAnimationFrame(hook)
        return
      }
      const scene = core.scene
      const update = () => {
        const cam = scene.camera.positionWC
        const occ = new EllipsoidalOccluder(Ellipsoid.WGS84, cam)
        for (const it of useOverlay.getState().items) {
          const el = refs.current.get(it.id)
          if (!el) continue
          const d = Cartesian3.distance(cam, it.pos)
          const p = occ.isPointVisible(it.pos) && d < (it.maxDist ?? 90000) ? SceneTransforms.worldToWindowCoordinates(scene, it.pos, scratch) : undefined
          if (!p) {
            el.style.opacity = '0'
            continue
          }
          el.style.opacity = '1'
          el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`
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

  return (
    <div ref={rootRef} className="qala-overlay" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      {items.map((it) => {
        const c = TONE_HEX[it.tone] ?? TONE_HEX.data
        return (
          <div
            key={it.id}
            ref={(el) => {
              if (el) refs.current.set(it.id, el)
              else refs.current.delete(it.id)
            }}
            style={{ position: 'absolute', left: 0, top: 0, opacity: 0, willChange: 'transform', transition: 'opacity .25s' }}
          >
            {it.kind === 'callout' ? (
              <div className="qala-pop" style={{ position: 'relative' }}>
                <span className="qala-dot" style={{ background: c, boxShadow: `0 0 12px 3px ${c}` }} />
                <svg width="60" height="70" style={{ position: 'absolute', left: 0, top: -70, overflow: 'visible' }}>
                  <path d="M0 70 L30 22 L60 22" fill="none" stroke={c} strokeWidth="1.5" strokeOpacity="0.9" className="qala-lead" />
                </svg>
                <div
                  className="qala-card"
                  style={{ left: 60, top: -48 - 34, borderColor: `${c}55`, boxShadow: `0 0 0 1px ${c}22, 0 14px 40px -12px ${c}66, 0 20px 60px -20px rgba(0,0,0,.7)` }}
                >
                  <div className="qala-card-title">{it.title}</div>
                  {it.value !== undefined && (
                    <div className="qala-card-value" style={{ color: c }}>
                      {it.value}
                      {it.unit && <span className="qala-card-unit">{it.unit}</span>}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="qala-chip-wrap qala-pop">
                <div className="qala-chip" style={{ borderColor: `${c}66`, boxShadow: `0 0 18px -4px ${c}aa` }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: c, boxShadow: `0 0 8px ${c}` }} />
                  <span>{it.title}</span>
                  {it.value && <b style={{ color: c, fontWeight: 600 }}>{it.value}</b>}
                </div>
                <div className="qala-chip-stem" style={{ background: `linear-gradient(${c}, transparent)` }} />
              </div>
            )}
          </div>
        )
      })}
      {split !== null && (
        <>
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${split * 100}%`, width: 2, marginLeft: -1, background: 'linear-gradient(transparent, #5cf2c2, transparent)', boxShadow: '0 0 16px #5cf2c2' }} />
          <div
            onPointerDown={onDrag}
            style={{ position: 'absolute', top: '50%', left: `${split * 100}%`, transform: 'translate(-50%,-50%)', width: 48, height: 48, borderRadius: 99, pointerEvents: 'auto', cursor: 'ew-resize', background: 'rgba(6,13,18,.8)', border: '1px solid #5cf2c2', boxShadow: '0 0 24px -4px #5cf2c2', display: 'grid', placeItems: 'center', color: '#5cf2c2', fontSize: 18, backdropFilter: 'blur(10px)' }}
          >
            ⇆
          </div>
          <div className="qala-split-label" style={{ right: `${(1 - split) * 100 + 1.5}%` }}>{labels[0]}</div>
          <div className="qala-split-label" style={{ left: `${split * 100 + 1.5}%`, color: '#5cf2c2' }}>{labels[1]}</div>
        </>
      )}
    </div>
  )
}
