/** Owner: 3D/VFX. Routes (animated glowing lines), highlight zones, heatmaps, callouts. */
import {
  Cartesian3,
  Color,
  EllipseGeometry,
  GeometryInstance,
  GroundPolylineGeometry,
  GroundPolylinePrimitive,
  GroundPrimitive,
  MaterialAppearance,
  PolygonGeometry,
  PolygonHierarchy,
  PolylineMaterialAppearance,
} from 'cesium'
import type { LonLat, RouteKind, Tone } from '@/types/contracts'
import { useApp } from '@/store/app'
import { core } from '../core'
import { TONE_HEX, centroid, densify, easeInOut, lineLength, offset, toneColor, severityTone } from '../geo'
import { groundHeight } from '../ground'
import { flowLineMaterial, zoneFillMaterial } from '../materials'
import { addOverlay, removeOverlay, type OverlayGroup } from '../overlay'

type Disposable = { dispose: () => void; group: 'route' | 'highlight' | 'focus' }
const live: Disposable[] = []
let n = 0

const ROUTE_STYLE: Record<RouteKind, { c1: string; c2?: string; w: number; tone: Tone; speed?: number; name: string }> = {
  pipeline: { c1: TONE_HEX.money, w: 7, tone: 'money', name: 'Газопровод' },
  heatnet: { c1: TONE_HEX.danger, c2: TONE_HEX.success, w: 7, tone: 'success', name: 'Теплосеть' },
  greenbelt: { c1: TONE_HEX.success, w: 22, tone: 'success', speed: 0.12, name: 'Зелёный пояс' },
  road: { c1: TONE_HEX.data, w: 9, tone: 'data', name: 'Дорога' },
  bridge: { c1: TONE_HEX.data, w: 10, tone: 'data', name: 'Мост' },
  tram: { c1: TONE_HEX.data, c2: TONE_HEX.ai, w: 6, tone: 'data', name: 'Трамвай' },
  levee: { c1: TONE_HEX.data, w: 14, tone: 'data', speed: 0.15, name: 'Дамба' },
}

function groundLine(coords: LonLat[], width: number, c1: Color, c2: Color, opts: { dash?: number; speed?: number } = {}) {
  const pts = densify(coords, 120)
  const mat = flowLineMaterial(c1, c2, { dash: opts.dash ?? Math.max(3, lineLength(coords) / 160), speed: opts.speed })
  const prim = new GroundPolylinePrimitive({
    geometryInstances: new GeometryInstance({
      geometry: new GroundPolylineGeometry({ positions: pts.map((p) => Cartesian3.fromDegrees(p[0], p[1])), width }),
    }),
    appearance: new PolylineMaterialAppearance({ material: mat, translucent: true }),
  })
  core.scene.groundPrimitives.add(prim)
  const stop = core.animate(mat)
  return { prim, mat, dispose: () => (stop(), core.scene.groundPrimitives.remove(prim)) }
}

export function route(a: { kind: RouteKind; coords: LonLat[]; label?: string; id?: string }) {
  if (!a.coords || a.coords.length < 2) return
  const st = ROUTE_STYLE[a.kind] ?? ROUTE_STYLE.road
  const id = a.id ?? `route-${n++}`
  const c1 = Color.fromCssColorString(st.c1)
  const c2 = Color.fromCssColorString(st.c2 ?? st.c1)
  const line = groundLine(a.coords, st.w, c1, c2, { speed: st.speed })
  const len = lineLength(a.coords)
  const stop = core.tween(Math.min(4, 1.2 + len / 3000), (k) => (line.mat.uniforms.progress = easeInOut(k)))
  const mid = a.coords[Math.floor(a.coords.length / 2)]
  setTimeout(() => {
    addOverlay({ id, kind: 'chip', pos: Cartesian3.fromDegrees(mid[0], mid[1], groundHeight(mid[0], mid[1]) + 25), title: a.label ?? st.name, value: len > 900 ? `${(len / 1000).toFixed(1)} км` : `${Math.round(len)} м`, tone: st.tone, group: 'scenario' })
  }, 900)
  live.push({ group: 'route', dispose: () => (stop(), line.dispose(), removeOverlay(id)) })
}

/** Zone fill + pulsing outline + label chip. */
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
    for (let i = 0; i < 48; i++) ring.push(offset(center[0], center[1], Math.cos((i / 48) * Math.PI * 2) * 900, Math.sin((i / 48) * Math.PI * 2) * 900))
    poly = ring
  }
  const tone = a.tone ?? 'danger'
  const c = toneColor(tone, 1)
  const fillMat = zoneFillMaterial(c)
  const fill = new GroundPrimitive({
    geometryInstances: new GeometryInstance({
      geometry: new PolygonGeometry({ polygonHierarchy: new PolygonHierarchy(poly.map((p) => Cartesian3.fromDegrees(p[0], p[1]))), vertexFormat: MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat }),
    }),
    appearance: new MaterialAppearance({ material: fillMat }),
  })
  core.scene.groundPrimitives.add(fill)
  const stopFill = core.animate(fillMat)
  const closed = [...poly, poly[0]]
  const outline = groundLine(closed, 4, c, c, { dash: Math.max(4, lineLength(closed) / 220), speed: 0.25 })
  const stop = core.tween(1.6, (k) => {
    outline.mat.uniforms.progress = easeInOut(k)
    fillMat.uniforms.fade = k
  })
  const cc = center ?? centroid(poly)
  const id = `hl-${n++}`
  if (label) addOverlay({ id, kind: 'chip', pos: Cartesian3.fromDegrees(cc[0], cc[1], groundHeight(cc[0], cc[1]) + 60), title: label, tone, group: group as OverlayGroup })
  live.push({
    group,
    dispose: () => {
      stop()
      stopFill()
      core.scene.groundPrimitives.remove(fill)
      outline.dispose()
      removeOverlay(id)
    },
  })
}

export function clearAnnotations(groups: Disposable['group'][] = ['route', 'highlight', 'focus']) {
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

/** Simple density heat disc per problem for non-PM layers (no fabricated values: uses problem severities only). */
const heat: Record<string, () => void> = {}
export function heatmap(layer: string, enabled: boolean) {
  heat[layer]?.()
  delete heat[layer]
  if (!enabled) return
  const probs = useApp.getState().problems
  if (!probs.length) return
  const insts = probs.map(
    (p) =>
      new GeometryInstance({
        geometry: new EllipseGeometry({ center: Cartesian3.fromDegrees(p.location.lon, p.location.lat), semiMajorAxis: 600 + p.severity * 14, semiMinorAxis: 600 + p.severity * 14, vertexFormat: MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat }),
      }),
  )
  const mat = zoneFillMaterial(toneColor(severityTone(70), 1))
  const prim = new GroundPrimitive({ geometryInstances: insts, appearance: new MaterialAppearance({ material: mat }) })
  core.scene.groundPrimitives.add(prim)
  const stop = core.animate(mat)
  heat[layer] = () => (stop(), core.scene.groundPrimitives.remove(prim))
}
export function clearHeatmaps() {
  for (const k of Object.keys(heat)) heatmap(k, false)
}
