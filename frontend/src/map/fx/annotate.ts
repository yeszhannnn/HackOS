/** Owner: 3D/VFX. Routes (clean cased lines), highlight zones (thin dashed outline + faint fill), heatmaps (RAMP), callouts. */
import {
  Cartesian3,
  Color,
  ColorGeometryInstanceAttribute,
  EllipseGeometry,
  GeometryInstance,
  GroundPrimitive,
  MaterialAppearance,
  PerInstanceColorAppearance,
  PolygonGeometry,
  PolygonHierarchy,
  PolylineCollection,
} from 'cesium'
import type { LonLat, RouteKind, Tone } from '@/types/contracts'
import { useApp } from '@/store/app'
import { C, RAMP } from '@/ui/tokens'
import { core } from '../core'
import { centroid, densify, easeInOut, isGreenTone, lineLength, offset } from '../geo'
import { groundHeight } from '../ground'
import { discMaterial, lineMaterial } from '../materials'
import { addOverlay, removeOverlay, type OverlayGroup } from '../overlay'

type Disposable = { dispose: () => void; group: 'route' | 'highlight' | 'focus' }
const live: Disposable[] = []
let n = 0

/** Proposed infrastructure is a solution → green; width tells the kind apart, not hue. */
const ROUTE_STYLE: Record<RouteKind, { c: string; a?: number; w: number; tone: Tone; name: string }> = {
  pipeline: { c: C.green, w: 7, tone: 'success', name: 'Газопровод' },
  heatnet: { c: C.green, w: 7, tone: 'success', name: 'Теплосеть' },
  greenbelt: { c: C.green, a: 0.55, w: 20, tone: 'success', name: 'Зелёный пояс' },
  road: { c: C.ink, w: 8, tone: 'data', name: 'Дорога' },
  bridge: { c: C.ink, w: 9, tone: 'data', name: 'Мост' },
  tram: { c: C.green, w: 6, tone: 'success', name: 'Трамвай' },
  levee: { c: C.greenPress, w: 11, tone: 'success', name: 'Дамба' },
}

function groundLine(coords: LonLat[], width: number, color: Color, opts: { dashes?: number; casing?: Color; lift?: number } = {}) {
  const pts = densify(coords, 60)
  const mat = lineMaterial(color, { dashes: opts.dashes, casing: opts.casing })
  const prim = new PolylineCollection()
  prim.add({ positions: pts.map((p) => Cartesian3.fromDegrees(p[0], p[1], groundHeight(p[0], p[1]) + (opts.lift ?? 12))), width, material: mat })
  core.scene.primitives.add(prim)
  return { prim, mat, dispose: () => core.scene.primitives.remove(prim) }
}

export function route(a: { kind: RouteKind; coords: LonLat[]; label?: string; id?: string }) {
  if (!a.coords || a.coords.length < 2) return
  const st = ROUTE_STYLE[a.kind] ?? ROUTE_STYLE.road
  const id = a.id ?? `route-${n++}`
  const line = groundLine(a.coords, st.w + 3, Color.fromCssColorString(st.c).withAlpha(st.a ?? 1))
  const len = lineLength(a.coords)
  const stop = core.tween(Math.min(3, 1 + len / 4000), (k) => (line.mat.uniforms.progress = easeInOut(k)))
  const mid = a.coords[Math.floor(a.coords.length / 2)]
  const t = setTimeout(() => {
    addOverlay({ id, kind: 'chip', pos: Cartesian3.fromDegrees(mid[0], mid[1], groundHeight(mid[0], mid[1]) + 25), title: a.label ?? st.name, value: len > 900 ? `${(len / 1000).toFixed(1)} км` : `${Math.round(len)} м`, tone: st.tone, group: 'scenario' })
  }, 700)
  live.push({ group: 'route', dispose: () => (clearTimeout(t), stop(), line.dispose(), removeOverlay(id)) })
}

/** Zone: thin dashed outline + ~5% fill. Ink for problems, green for solutions. Static. */
export function highlight(a: { problem_slug?: string; polygon?: LonLat[]; tone: Tone; label?: string }, group: 'highlight' | 'focus' = 'highlight') {
  let poly = a.polygon
  let center: LonLat | null = null
  let label = a.label
  if (!poly?.length && a.problem_slug) {
    const p = useApp.getState().problems.find((x) => x.slug === a.problem_slug)
    if (p) {
      poly = p.zone?.length ? p.zone : undefined
      center = [p.location.lon, p.location.lat]
      label = label ?? p.title
    }
  }
  if (!poly?.length) {
    if (!center) return
    const ring: LonLat[] = []
    for (let i = 0; i < 64; i++) ring.push(offset(center[0], center[1], Math.cos((i / 64) * Math.PI * 2) * 900, Math.sin((i / 64) * Math.PI * 2) * 900))
    poly = ring
  }
  const hex = isGreenTone(a.tone) ? C.green : C.ink
  const fillColor = Color.fromCssColorString(hex).withAlpha(isGreenTone(a.tone) ? 0.08 : 0.05)
  const fill = new GroundPrimitive({
    geometryInstances: new GeometryInstance({
      geometry: new PolygonGeometry({ polygonHierarchy: new PolygonHierarchy(poly.map((p) => Cartesian3.fromDegrees(p[0], p[1]))), vertexFormat: PerInstanceColorAppearance.VERTEX_FORMAT }),
      attributes: { color: ColorGeometryInstanceAttribute.fromColor(fillColor) },
    }),
    appearance: new PerInstanceColorAppearance({ flat: true, translucent: true }),
    asynchronous: false,
  })
  core.scene.groundPrimitives.add(fill)
  const closed = [...poly, poly[0]]
  const outline = groundLine(closed, 4, Color.fromCssColorString(hex).withAlpha(0.9), { dashes: Math.max(10, lineLength(closed) / 260), casing: Color.WHITE.withAlpha(0), lift: 8 })
  const stop = core.tween(0.9, (k) => (outline.mat.uniforms.progress = easeInOut(k)))
  const cc = center ?? centroid(poly)
  const id = `hl-${n++}`
  // the selected problem already has its label pill on the marker: no second label for focus zones
  if (label && group !== 'focus') addOverlay({ id, kind: 'chip', pos: Cartesian3.fromDegrees(cc[0], cc[1], groundHeight(cc[0], cc[1]) + 60), title: label, tone: a.tone ?? 'danger', group: group as OverlayGroup })
  live.push({
    group,
    dispose: () => {
      stop()
      core.scene.groundPrimitives.remove(fill)
      outline.dispose()
      removeOverlay(id)
    },
  })
}

/** Selected problem's zone (and only that one). Idempotent; null clears it. */
let focused: string | null = null
export function focusZone(slug: string | null) {
  if (slug === focused) return
  clearAnnotations(['focus'])
  focused = slug
  if (slug) highlight({ problem_slug: slug, tone: 'danger' }, 'focus')
  core.request()
}

export function clearAnnotations(groups: Disposable['group'][] = ['route', 'highlight', 'focus']) {
  if (groups.includes('focus')) focused = null
  for (let i = live.length - 1; i >= 0; i--)
    if (groups.includes(live[i].group)) {
      live[i].dispose()
      live.splice(i, 1)
    }
}

export function callout(a: { at: { lon: number; lat: number; height?: number }; title: string; value?: string; unit?: string; tone?: Tone; id?: string }) {
  const h = a.at.height ?? groundHeight(a.at.lon, a.at.lat) + 40
  addOverlay({ id: a.id ?? `callout-${n++}`, kind: 'callout', pos: Cartesian3.fromDegrees(a.at.lon, a.at.lat, h), title: a.title, value: a.value, unit: a.unit, tone: a.tone ?? 'data', group: 'scenario' })
}

/** Soft density blobs per problem for non-PM layers (no fabricated values: uses problem severities only), coloured on RAMP. */
const heat: Record<string, () => void> = {}
export function heatmap(layer: string, enabled: boolean) {
  heat[layer]?.()
  delete heat[layer]
  if (!enabled) return
  const probs = useApp.getState().problems
  if (!probs.length) return
  const prims = probs.map((p) => {
    const t = Math.max(0, Math.min(1, p.severity / 100))
    const col = Color.fromCssColorString(RAMP[Math.min(RAMP.length - 1, 1 + Math.round(t * (RAMP.length - 2)))]).withAlpha(0.32 + 0.25 * t)
    const r = 600 + p.severity * 14
    const prim = new GroundPrimitive({
      geometryInstances: new GeometryInstance({
        geometry: new EllipseGeometry({ center: Cartesian3.fromDegrees(p.location.lon, p.location.lat), semiMajorAxis: r, semiMinorAxis: r, vertexFormat: MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat }),
      }),
      appearance: new MaterialAppearance({ material: discMaterial(col, 0.7) }),
    })
    core.scene.groundPrimitives.add(prim)
    return prim
  })
  core.request()
  heat[layer] = () => {
    for (const p of prims) core.scene.groundPrimitives.remove(p)
  }
}
export function clearHeatmaps() {
  for (const k of Object.keys(heat)) heatmap(k, false)
}
