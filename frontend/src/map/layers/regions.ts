/** Owner: 3D/VFX. Kazakhstan regions: flat choropleth on the sequential RAMP, white hairline borders, white pill labels (collision-aware). */
import { Cartesian3, Color, ColorMaterialProperty, CustomDataSource, PolygonHierarchy } from 'cesium'
import type { LonLat } from '@/types/contracts'
import { useApp } from '@/store/app'
import { C, RAMP } from '@/ui/tokens'
import { core } from '../core'
import { centroid, thinRing } from '../geo'
import { addOverlays, clearOverlay, type OverlayItem } from '../overlay'

let ds: CustomDataSource | null = null
let loading: Promise<void> | null = null
interface RegionLabel {
  id: string
  pos: Cartesian3
  ru: string
  kk: string
  value: number | null
  swatch: string
  area: number
}
let labels: RegionLabel[] = []

const RAMP_C = RAMP.map((h) => Color.fromCssColorString(h))
/** t ∈ [0,1] → colour on the sequential ramp (green-tint → green → green-press) */
function ramp(t: number) {
  const x = Math.max(0, Math.min(1, t)) * (RAMP_C.length - 1)
  const i = Math.min(RAMP_C.length - 2, Math.floor(x))
  return Color.lerp(RAMP_C[i], RAMP_C[i + 1], x - i, new Color())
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

const short = (s: string) => s.replace(/\s+(область|облысы)$/i, '')
function ringArea(r: LonLat[]) {
  let a = 0
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1])
  return Math.abs(a / 2)
}

async function load() {
  const BASE = import.meta.env.VITE_API_URL ?? ''
  const api = await fetchFC(`${BASE}/api/regions`)
  const file = api?.features?.length ? null : await fetchFC('/data/kz_regions.geojson')
  const fc = api?.features?.length ? api : file
  if (!fc || !core.alive) return
  ds = new CustomDataSource('regions')
  // 0 / null = no data (never a misleading "0")
  const valid = (v: number) => Number.isFinite(v) && v > 0
  const idxs = fc.features.map((f) => Number(f.properties?.problem_index ?? NaN)).filter(valid)
  const lo = idxs.length ? Math.min(...idxs) : 0
  const hi = idxs.length ? Math.max(...idxs) : 100
  const border = Color.WHITE
  const empty = Color.fromCssColorString(C.paper).withAlpha(0.82)
  labels = []
  for (const f of fc.features) {
    const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon
    if (!g) continue
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
    const raw = Number(f.properties?.problem_index ?? NaN)
    const has = valid(raw)
    const fill = has ? ramp((raw - lo) / (hi - lo || 1)).withAlpha(0.84) : empty
    let biggest: LonLat[] = []
    for (const poly of polys) {
      const ring = thinRing(poly[0] as LonLat[], 260)
      if (ringArea(ring) > ringArea(biggest)) biggest = ring
      const pos = Cartesian3.fromDegreesArray(ring.flat())
      // no height → draped on terrain (works with relief, no extrusion)
      ds.entities.add({ polygon: { hierarchy: new PolygonHierarchy(pos), material: new ColorMaterialProperty(fill), outline: false } })
      ds.entities.add({ polyline: { positions: Cartesian3.fromDegreesArray([...ring, ring[0]].flat()), width: 1, material: border, clampToGround: true } })
    }
    const ru = String(f.properties?.name_ru ?? f.properties?.name ?? '')
    const kk = String(f.properties?.name_kz ?? f.properties?.name_kk ?? ru)
    const c = centroid(biggest)
    labels.push({
      id: `region-${f.properties?.code ?? ru}`,
      pos: Cartesian3.fromDegrees(c[0], c[1], 0),
      ru: short(ru),
      kk: short(kk),
      value: has ? raw : null,
      swatch: has ? fill.withAlpha(1).toCssHexString() : C.line,
      area: ringArea(biggest),
    })
  }
  ds.show = false
  await core.viewer.dataSources.add(ds)
}

function labelItems(): OverlayItem[] {
  const kk = useApp.getState().lang === 'kk'
  return labels.map((l) => ({
    id: l.id,
    kind: 'label',
    anchor: 'center',
    pos: l.pos,
    title: kk ? l.kk : l.ru,
    value: l.value !== null ? String(Math.round(l.value)) : undefined,
    swatch: l.swatch,
    tone: 'danger',
    group: 'regions',
    maxDist: 2.2e7,
    // most pressing regions win the space; regions without data come last; big regions before small cities
    priority: (l.value ?? -50) + Math.min(10, Math.log10(1 + l.area * 100) * 3),
  }))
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
  ds.show = v
  clearOverlay(['regions'])
  if (v) addOverlays(labelItems())
  core.request()
}
