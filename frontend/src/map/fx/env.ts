/** Owner: 3D/VFX. Environment overlays: pollution plume (grey haze + smoke columns), inversion lid, flood water. Natural tones only. */
import {
  Cartesian2,
  Cartesian3,
  Color,
  CornerType,
  CorridorGeometry,
  EllipseGeometry,
  EllipsoidSurfaceAppearance,
  GeometryInstance,
  ImageryLayer,
  MaterialAppearance,
  Matrix4,
  ParticleSystem,
  PolygonGeometry,
  PolygonHierarchy,
  Primitive,
  Rectangle,
  SingleTileImageryProvider,
  SphereEmitter,
  SplitDirection,
  VertexFormat,
  type Particle,
} from 'cesium'
import type { LonLat } from '@/types/contracts'
import { C, SCENE } from '@/ui/tokens'
import { core } from '../core'
import { EMITTERS, OSKEMEN, RIVERS, densify, distToPolyline, easeOutCubic, enu, pointInPolygon } from '../geo'
import { groundHeight, minGround } from '../ground'
import { sprites } from '../icons'
import { lidMaterial, waterMaterial } from '../materials'
import { addOverlay, removeOverlay, setSplit, useOverlay } from '../overlay'
import { buildingsWhere, clearTint, tintBuildings } from '../layers/buildings'

const BASE = import.meta.env.VITE_API_URL ?? ''
async function getJSON<T>(path: string, ms = 8000): Promise<T | null> {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), ms)
  try {
    const r = await fetch(`${BASE}${path}`, { signal: c.signal })
    if (!r.ok) return null
    return (await r.json()) as T
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

// ───────────────────────── plume
interface PlumeGrid {
  bbox: [number, number, number, number]
  width: number
  height: number
  values: number[]
  max: number
  order?: string
}
const plume: { layer: ImageryLayer | null; prev: ImageryLayer | null; smoke: ParticleSystem | null; release?: () => void; stopTick?: () => void; scale: number; wind: Cartesian3; inversionH: number | null } = {
  layer: null,
  prev: null,
  smoke: null,
  scale: 1,
  wind: new Cartesian3(),
  inversionH: null,
}

/** concentration 0..1 → translucent grey haze (denser = darker and more opaque). No heat-map hues. */
const HAZE_LO = Color.fromCssColorString(SCENE.smokeLight)
const HAZE_HI = Color.fromCssColorString(SCENE.smoke)
function ramp(t: number): [number, number, number, number] {
  const k = Math.max(0, Math.min(1, t))
  const c = Color.lerp(HAZE_LO, HAZE_HI, k, new Color())
  const a = k < 0.06 ? 0 : 40 + 150 * Math.pow(k, 0.8)
  return [c.red * 255, c.green * 255, c.blue * 255, a]
}

function gridToCanvas(g: PlumeGrid, refMax: number) {
  const src = document.createElement('canvas')
  src.width = g.width
  src.height = g.height
  const ctx = src.getContext('2d')!
  const img = ctx.createImageData(g.width, g.height)
  const southFirst = /row 0\s*=\s*south/i.test(g.order ?? '')
  for (let r = 0; r < g.height; r++)
    for (let c = 0; c < g.width; c++) {
      const v = g.values[r * g.width + c] ?? 0
      const t = Math.pow(Math.max(0, Math.min(1, v / (refMax || 1))), 0.55)
      const [R, G, B, A] = ramp(t)
      const rr = southFirst ? g.height - 1 - r : r
      const k = (rr * g.width + c) * 4
      img.data[k] = R
      img.data[k + 1] = G
      img.data[k + 2] = B
      img.data[k + 3] = A
    }
  ctx.putImageData(img, 0, 0)
  const big = document.createElement('canvas')
  big.width = g.width * 6
  big.height = g.height * 6
  const b = big.getContext('2d')!
  b.imageSmoothingEnabled = true
  b.imageSmoothingQuality = 'high'
  b.filter = 'blur(6px)'
  b.drawImage(src, 0, 0, big.width, big.height)
  return big
}

let plumeRefMax = 0
export async function setPlume(a: { enabled: boolean; wind_dir_deg?: number; wind_speed?: number; emission_scale?: number }, compare = false) {
  if (!a.enabled) return clearPlume()
  const q = new URLSearchParams()
  if (a.wind_dir_deg !== undefined) q.set('wind_dir_deg', String(a.wind_dir_deg))
  if (a.wind_speed !== undefined) q.set('wind_speed', String(a.wind_speed))
  if (a.emission_scale !== undefined) q.set('emission_scale', String(a.emission_scale))
  const grid = await getJSON<PlumeGrid>(`/api/plume?${q}`, 12000)
  const scale = a.emission_scale ?? 1
  // wind vector (meteorological "from" direction → smoke moves toward dir+180)
  const dir = (((a.wind_dir_deg ?? 250) + 180) * Math.PI) / 180
  const sp = Math.max(0.5, a.wind_speed ?? 2)
  const m = enu(OSKEMEN.lon, OSKEMEN.lat, 0)
  plume.wind = Matrix4.multiplyByPointAsVector(m, new Cartesian3(Math.sin(dir) * sp * 7, Math.cos(dir) * sp * 7, 0), new Cartesian3())
  smoke(scale)
  if (!grid || !grid.values?.length) {
    console.warn('[map] /api/plume unavailable — showing smoke columns only')
    return
  }
  // keep the colour scale of the first ("before") plume so "after" visibly shrinks
  if (!plume.layer || scale >= 1) plumeRefMax = grid.max
  const canvas = gridToCanvas(grid, plumeRefMax || grid.max)
  const provider = new SingleTileImageryProvider({
    url: canvas.toDataURL('image/png'),
    rectangle: Rectangle.fromDegrees(...grid.bbox),
    tileWidth: canvas.width,
    tileHeight: canvas.height,
  })
  const layer = new ImageryLayer(provider, { alpha: 0 })
  core.scene.imageryLayers.add(layer)
  const old = plume.layer
  if (old && (compare || useOverlay.getState().split !== null)) {
    if (plume.prev) core.scene.imageryLayers.remove(plume.prev, true)
    plume.prev = old
    old.splitDirection = SplitDirection.LEFT
    layer.splitDirection = SplitDirection.RIGHT
    setSplit(0.5)
  } else if (old) {
    core.tween(1.2, (k) => (old.alpha = 0.85 * (1 - k)), () => core.scene.imageryLayers.remove(old, true))
  }
  plume.layer = layer
  core.tween(1.4, (k) => (layer.alpha = 0.85 * easeOutCubic(k)))
}

function smoke(scale: number) {
  plume.scale = scale
  if (plume.smoke) {
    plume.smoke.emissionRate = 36 * scale * EMITTERS.length
    return
  }
  const tops = EMITTERS.map((e) => Cartesian3.fromDegrees(e.lon, e.lat, groundHeight(e.lon, e.lat) + e.stackH))
  const up = core.cityUp
  const tmp = new Cartesian3()
  const ps = new ParticleSystem({
    modelMatrix: Matrix4.fromTranslation(tops[0]),
    emitter: new SphereEmitter(4),
    emissionRate: 36 * scale * EMITTERS.length,
    lifetime: 14,
    image: sprites.smoke,
    sizeInMeters: true,
    imageSize: new Cartesian2(55, 55),
    startScale: 0.7,
    endScale: 7,
    startColor: Color.fromCssColorString(SCENE.smoke).withAlpha(0.45),
    endColor: Color.fromCssColorString(SCENE.smokeLight).withAlpha(0),
    updateCallback: (p: Particle, dt: number) => {
      const s = p as unknown as { _sm?: number }
      if (s._sm === undefined) {
        s._sm = 1
        const top = tops[Math.floor(Math.random() * tops.length)]
        Cartesian3.clone(top, p.position)
        p.velocity = Cartesian3.multiplyByScalar(up, 14 + Math.random() * 10, new Cartesian3())
        const sc = 0.4 + 0.6 * plume.scale
        p.startScale = 0.7 * sc
        p.endScale = 7 * sc
      }
      // buoyancy decays, wind takes over; an inversion lid stops the rise
      const h = Cartesian3.magnitude(p.position) - core.earthR - 300
      let vUp = Cartesian3.dot(p.velocity, up)
      vUp *= 1 - dt * 0.25
      if (plume.inversionH !== null && h > plume.inversionH - 20) vUp = Math.min(vUp, -0.5)
      Cartesian3.multiplyByScalar(up, vUp, tmp)
      const horiz = Cartesian3.subtract(p.velocity, Cartesian3.multiplyByScalar(up, Cartesian3.dot(p.velocity, up), new Cartesian3()), new Cartesian3())
      Cartesian3.lerp(horiz, plume.wind, Math.min(1, dt * 0.6), horiz)
      Cartesian3.add(horiz, tmp, p.velocity)
    },
  })
  core.scene.primitives.add(ps)
  plume.smoke = ps
  plume.release = core.hold()
}

export function clearPlume() {
  for (const l of [plume.layer, plume.prev]) {
    if (!l) continue
    const layer = l
    core.tween(0.8, (k) => (layer.alpha = 0.85 * (1 - k)), () => core.scene.imageryLayers.remove(layer, true))
  }
  plume.layer = plume.prev = null
  if (plume.smoke) {
    core.scene.primitives.remove(plume.smoke)
    plume.smoke = null
    plume.release?.()
  }
  if (useOverlay.getState().split !== null) setSplit(null)
}

// ───────────────────────── inversion lid
const inv: { prim: Primitive | null; stop?: () => void } = { prim: null }
export function setInversion(enabled: boolean, height = 250) {
  clearInversion()
  plume.inversionH = enabled ? height : null
  if (!enabled) return
  const g = groundHeight(OSKEMEN.lon, OSKEMEN.lat)
  // a faint translucent sheet: physically a warm-air lid, visually just a quiet plane
  const mat = lidMaterial(Color.fromCssColorString(SCENE.lid).withAlpha(0.22))
  const prim = new Primitive({
    geometryInstances: new GeometryInstance({
      geometry: new EllipseGeometry({
        center: Cartesian3.fromDegrees(OSKEMEN.lon + 0.01, OSKEMEN.lat - 0.005),
        semiMajorAxis: 8500,
        semiMinorAxis: 6000,
        rotation: 0.6,
        height: g + height,
        vertexFormat: VertexFormat.POSITION_NORMAL_AND_ST,
      }),
    }),
    appearance: new MaterialAppearance({ material: mat, translucent: true, faceForward: true, closed: false }),
    asynchronous: false,
  })
  core.scene.primitives.add(prim)
  inv.prim = prim
  const stopMat = core.animate(mat)
  const up = core.cityUp
  core.tween(2.6, (k) => {
    const e = easeOutCubic(k)
    mat.uniforms.fade = e
    prim.modelMatrix = Matrix4.fromTranslation(Cartesian3.multiplyByScalar(up, -height * (1 - e), new Cartesian3()))
  })
  addOverlay({
    id: 'inversion',
    kind: 'chip',
    pos: Cartesian3.fromDegrees(OSKEMEN.lon + 0.07, OSKEMEN.lat - 0.035, g + height),
    title: 'Инверсия: «крышка» над городом',
    value: `${Math.round(height)} м`,
    tone: 'data',
    group: 'fx',
  })
  inv.stop = () => {
    stopMat()
    core.scene.primitives.remove(prim)
    removeOverlay('inversion')
  }
}
export function clearInversion() {
  inv.stop?.()
  inv.stop = undefined
  inv.prim = null
  plume.inversionH = null
}

// ───────────────────────── flood
const flood: { prims: Primitive[]; stop?: () => void } = { prims: [] }
interface FloodResp {
  polygon?: LonLat[] | LonLat[][]
  normal_level_m_asl?: number
  buildings?: number
  residents_est?: number
}
function ringArea(r: LonLat[]) {
  let a = 0
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1])
  return Math.abs(a / 2) * 111000 * 71000
}

export async function setFlood(level: number) {
  clearFlood()
  if (!level || level <= 0) return
  const resp = await getJSON<FloodResp>(`/api/analytics/flood?level_m=${level}`)
  const riverBase = resp?.normal_level_m_asl ?? minGround(RIVERS.irtysh.filter((p) => p[0] > 82.5 && p[0] < 82.7))
  // API polygon (if it is a real polygon); otherwise a buffered river corridor
  let rings: LonLat[][] = []
  const poly = resp?.polygon
  if (poly && poly.length) {
    const rs = (typeof poly[0][0] === 'number' ? [poly as LonLat[]] : (poly as LonLat[][])).filter((r) => r.length >= 4 && ringArea(r) > 20000)
    // use the API polygon only if it is a real flood extent (not degenerate rings)
    rings = rs.reduce((a, r) => a + ringArea(r), 0) > 1e6 ? rs : []
  }
  const fromApi = rings.length > 0
  const half = 140 + level * 210
  const waterH = (lon: number, lat: number) => Math.max(riverBase, Math.min(groundHeight(lon, lat), riverBase + 6)) + level
  const mat = waterMaterial()
  const stopMat = core.animate(mat)
  const up = core.cityUp
  const instances: GeometryInstance[] = []
  if (fromApi) {
    for (const r of rings)
      instances.push(
        new GeometryInstance({
          geometry: new PolygonGeometry({
            polygonHierarchy: new PolygonHierarchy(Cartesian3.fromDegreesArray(r.flat())),
            height: riverBase + level,
            vertexFormat: EllipsoidSurfaceAppearance.VERTEX_FORMAT,
          }),
        }),
      )
  } else {
    // river corridors in short chunks, each at its own water height (follows the river slope)
    for (const [line, w] of [[RIVERS.irtysh, half], [RIVERS.ulba, half * 0.7]] as const) {
      const pts = densify(line as LonLat[], 250)
      for (let i = 0; i < pts.length - 1; i += 6) {
        const seg = pts.slice(i, Math.min(pts.length, i + 7))
        const mid = seg[Math.floor(seg.length / 2)]
        instances.push(
          new GeometryInstance({
            geometry: new CorridorGeometry({
              positions: Cartesian3.fromDegreesArray(seg.flat()),
              width: w * 2,
              height: waterH(mid[0], mid[1]),
              cornerType: CornerType.ROUNDED,
              vertexFormat: EllipsoidSurfaceAppearance.VERTEX_FORMAT,
            }),
          }),
        )
      }
    }
  }
  const prim = new Primitive({
    geometryInstances: instances,
    appearance: new EllipsoidSurfaceAppearance({ material: mat, aboveGround: true }),
    asynchronous: false,
  })
  prim.modelMatrix = Matrix4.fromTranslation(Cartesian3.multiplyByScalar(up, -level - 2, new Cartesian3()))
  core.scene.primitives.add(prim)
  flood.prims.push(prim)
  core.tween(3.2, (k) => {
    prim.modelMatrix = Matrix4.fromTranslation(Cartesian3.multiplyByScalar(up, (-level - 2) * (1 - easeOutCubic(k)), new Cartesian3()))
  })
  // flooded buildings read darker in the clay city (centroid in polygon / low & near river)
  const timer = setTimeout(() => {
    const ids = fromApi
      ? buildingsWhere((b) => rings.some((r) => pointInPolygon(b.c, r)))
      : buildingsWhere((b) => b.base + 4 < riverBase + level + 1 && Math.min(distToPolyline(b.c, RIVERS.irtysh), distToPolyline(b.c, RIVERS.ulba) * 1.4) < half)
    tintBuildings(ids, Color.fromCssColorString(C.ink70))
    const at = Cartesian3.fromDegrees(82.6, 49.946, riverBase + level + 20)
    addOverlay({
      id: 'flood',
      kind: 'callout',
      pos: at,
      title: `Подъём воды на ${level} м — под водой`,
      value: resp?.buildings ? String(resp.buildings) : String(ids.length),
      unit: 'зданий',
      tone: 'danger',
      group: 'fx',
    })
  }, 2000)
  flood.stop = () => {
    clearTimeout(timer)
    stopMat()
    for (const p of flood.prims) core.scene.primitives.remove(p)
    flood.prims = []
    clearTint()
    removeOverlay('flood')
  }
}
export function clearFlood() {
  flood.stop?.()
  flood.stop = undefined
}
