/** Owner: 3D/VFX. Kazakhstan regions choropleth extruded by problem_index (mint → amber → coral), glowing rims, labels. */
import {
  CallbackProperty,
  Cartesian2,
  Cartesian3,
  Color,
  ColorMaterialProperty,
  ConstantProperty,
  CustomDataSource,
  DistanceDisplayCondition,
  LabelStyle,
  PolygonHierarchy,
  PolylineGlowMaterialProperty,
  VerticalOrigin,
} from 'cesium'
import type { LonLat } from '@/types/contracts'
import { core } from '../core'
import { centroid, easeOutCubic, thinRing } from '../geo'

let ds: CustomDataSource | null = null
let grow = 0
let loading: Promise<void> | null = null

function ramp(t: number) {
  const a = Color.fromCssColorString('#5cf2c2')
  const b = Color.fromCssColorString('#ffc24b')
  const c = Color.fromCssColorString('#ff7a6b')
  return t < 0.5 ? Color.lerp(a, b, t * 2, new Color()) : Color.lerp(b, c, (t - 0.5) * 2, new Color())
}

async function fetchFC(url: string): Promise<GeoJSON.FeatureCollection | null> {
  try {
    const r = await fetch(url)
    if (!r.ok) return null
    const t = await r.text()
    return t.trimStart().startsWith('{') ? JSON.parse(t) : null
  } catch {
    return null
  }
}

async function load() {
  const BASE = import.meta.env.VITE_API_URL ?? ''
  const api = await fetchFC(`${BASE}/api/regions`)
  const file = api?.features?.length ? null : await fetchFC('/data/kz_regions.geojson')
  const fc = api?.features?.length ? api : file
  if (!fc || !core.alive) return
  ds = new CustomDataSource('regions')
  const idxs = fc.features.map((f) => Number(f.properties?.problem_index ?? NaN)).filter(Number.isFinite)
  const lo = idxs.length ? Math.min(...idxs) : 0
  const hi = idxs.length ? Math.max(...idxs) : 100
  for (const f of fc.features) {
    const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon
    if (!g) continue
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
    const idx = Number(f.properties?.problem_index ?? NaN)
    const t = Number.isFinite(idx) ? (idx - lo) / (hi - lo || 1) : 0.3
    const col = ramp(t)
    const top = 25000 + (Number.isFinite(idx) ? t : 0.2) * 260000
    let biggest: LonLat[] = []
    for (const poly of polys) {
      const ring = thinRing(poly[0] as LonLat[], 260)
      if (ring.length > biggest.length) biggest = ring
      const pos = Cartesian3.fromDegreesArray(ring.flat())
      ds.entities.add({
        polygon: {
          hierarchy: new PolygonHierarchy(pos),
          height: 0,
          extrudedHeight: new CallbackProperty(() => 1000 + top * easeOutCubic(grow), false),
          material: new ColorMaterialProperty(col.withAlpha(0.62)),
          outline: false,
        },
      })
      ds.entities.add({
        polyline: {
          positions: new CallbackProperty(() => Cartesian3.fromDegreesArrayHeights(ring.flatMap((p) => [p[0], p[1], 1200 + top * easeOutCubic(grow)])), false),
          width: 3,
          material: new PolylineGlowMaterialProperty({ color: col.withAlpha(0.95), glowPower: 0.25 }),
        },
      })
    }
    const name = String(f.properties?.name_ru ?? f.properties?.name ?? '')
    const c = centroid(biggest)
    ds.entities.add({
      position: new CallbackProperty(() => Cartesian3.fromDegrees(c[0], c[1], 8000 + top * easeOutCubic(grow)), false) as unknown as never,
      label: {
        text: Number.isFinite(idx) ? `${name}\n${Math.round(idx)}` : name,
        font: '600 14px "Inter Variable", Inter, sans-serif',
        fillColor: Color.fromCssColorString('#e3edf0'),
        outlineColor: Color.fromCssColorString('#03070a'),
        outlineWidth: 3,
        style: LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin: VerticalOrigin.BOTTOM,
        showBackground: true,
        backgroundColor: Color.fromCssColorString('#060d12').withAlpha(0.6),
        backgroundPadding: new Cartesian2(8, 5),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: new DistanceDisplayCondition(0, 9e6),
      },
    })
  }
  ds.show = false
  await core.viewer.dataSources.add(ds)
}

let want = false
export async function showRegions(v: boolean) {
  want = v
  if (!ds) {
    if (!v) return
    loading ??= load()
    await loading
    if (!ds || !want) return
  }
  if (v !== want) return
  const d = ds
  if (v) {
    d.show = true
    grow = 0
    core.tween(1.8, (k) => (grow = k), freeze)
  } else d.show = false
  core.request()
}

/** After the grow animation replace callbacks with constants (no per-frame geometry rebuilds). */
function freeze() {
  if (!ds) return
  grow = 1
  for (const e of ds.entities.values) {
    if (e.polygon) e.polygon.extrudedHeight = new ConstantProperty(e.polygon.extrudedHeight?.getValue(core.viewer.clock.currentTime))
    if (e.polyline) e.polyline.positions = new ConstantProperty(e.polyline.positions?.getValue(core.viewer.clock.currentTime))
    if (e.label && e.position) e.position = new ConstantProperty(e.position.getValue(core.viewer.clock.currentTime)) as never
  }
}
