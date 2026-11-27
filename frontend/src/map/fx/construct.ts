/** Owner: 3D/VFX. "Construction movie": procedural clay buildings rise inside a thin green scaffold (new construction = green). */
import {
  BoxGeometry,
  Cartesian3,
  Color,
  ColorGeometryInstanceAttribute,
  CylinderGeometry,
  EllipsoidGeometry,
  GeometryInstance,
  Material,
  Matrix3,
  Matrix4,
  PerInstanceColorAppearance,
  PolylineCollection,
  Primitive,
  ShadowMode,
  type Geometry,
} from 'cesium'
import type { BuildKind, GeoPoint, LonLat, Tone } from '@/types/contracts'
import { core } from '../core'
import { OSKEMEN, ZONES, centroid, easeOutCubic, enu, offset } from '../geo'
import { groundHeight } from '../ground'
import { addOverlay, removeOverlay } from '../overlay'
import { buildingsWhere, hideBuildings, unhideAll } from '../layers/buildings'
import { discMaterial } from '../materials'
import { C, SCENE } from '@/ui/tokens'
import { EllipseGeometry, GroundPrimitive, MaterialAppearance } from 'cesium'
import { useApp } from '@/store/app'

type Shape = 'box' | 'cyl' | 'cone' | 'sphere'
interface Part {
  s: Shape
  x: number
  y: number
  z: number
  w: number // x size (or diameter)
  d: number // y size
  h: number // height
  rot?: number // deg around Z
  tilt?: number // deg around X
  c: string
  glow?: boolean
  top?: number // cylinder top diameter
}

// clay model like the rest of the city; the only accent is green (new construction = solution)
const WHITE: string = SCENE.clay
const GLASS: string = SCENE.glazing
const SLATE: string = SCENE.clayDark
const GREEN: string = C.green

function kindParts(kind: BuildKind, rnd: () => number): { parts: Part[]; r: number; tone: Tone; name: string } {
  const P: Part[] = []
  const box = (x: number, y: number, z: number, w: number, d: number, h: number, c = WHITE, extra: Partial<Part> = {}) => P.push({ s: 'box', x, y, z, w, d, h, c, ...extra })
  const cyl = (x: number, y: number, z: number, dia: number, h: number, c = WHITE, extra: Partial<Part> = {}) => P.push({ s: 'cyl', x, y, z, w: dia, d: dia, h, c, ...extra })
  switch (kind) {
    case 'hospital':
      box(0, 0, 0, 64, 22, 20)
      box(0, -24, 0, 22, 30, 14, GLASS)
      box(0, 0, 20, 30, 16, 6, WHITE)
      box(0, 0, 26.2, 14, 3, 0.8, GREEN, { glow: true })
      box(0, 0, 26.2, 3, 14, 0.8, GREEN, { glow: true })
      cyl(24, 0, 20, 12, 0.6, GREEN, { glow: true })
      return { parts: P, r: 50, tone: 'success', name: 'Больница' }
    case 'school':
      box(-6, 0, 0, 56, 14, 13)
      box(-27, 22, 0, 14, 32, 13)
      box(16, 24, 0, 24, 20, 8, GLASS)
      box(-6, 0, 13, 56, 2, 0.6, GREEN, { glow: true })
      cyl(30, -14, 0, 0.6, 16, SLATE)
      return { parts: P, r: 45, tone: 'success', name: 'Школа' }
    case 'kindergarten':
      box(0, 0, 0, 30, 16, 7)
      box(18, 14, 0, 16, 16, 7, SCENE.clayCool)
      box(0, 0, 7, 30, 16, 3, SCENE.clayCool, { tilt: 0 })
      cyl(-22, 16, 0, 14, 0.5, GREEN, { glow: true })
      return { parts: P, r: 32, tone: 'success', name: 'Детский сад' }
    case 'housing': {
      const h = 27 + Math.round(rnd() * 3) * 9
      box(0, 0, 0, 14, 48, h)
      box(0, 0, h, 14.6, 48.6, 0.8, GREEN, { glow: true })
      return { parts: P, r: 30, tone: 'success', name: 'Жильё' }
    }
    case 'factory':
      box(0, 0, 0, 64, 30, 14, SLATE)
      box(-10, 26, 0, 30, 18, 9, WHITE)
      cyl(26, -8, 0, 6, 46, WHITE)
      cyl(34, -8, 0, 6, 40, WHITE)
      cyl(26, -8, 42, 6.4, 2, GREEN, { glow: true })
      return { parts: P, r: 50, tone: 'success', name: 'Завод' }
    case 'filter':
      box(0, 0, 0, 26, 14, 12, SCENE.clayCool)
      for (let i = 0; i < 3; i++) cyl(-8 + i * 8, 14, 0, 6, 18, SCENE.clayCool)
      box(0, -0, 12, 26.4, 14.4, 0.7, GREEN, { glow: true })
      return { parts: P, r: 26, tone: 'success', name: 'Фильтр' }
    case 'solar':
      for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) box(-50 + j * 25, -45 + i * 18, 1.2, 22, 7, 0.3, SCENE.panel, { tilt: 25, glow: false })
      for (let j = 0; j < 5; j++) box(-50 + j * 25, 47, 0, 22, 0.6, 0.6, GREEN, { glow: true })
      return { parts: P, r: 70, tone: 'success', name: 'Солнечная станция' }
    case 'sensor':
      cyl(0, 0, 0, 0.8, 14, WHITE)
      P.push({ s: 'sphere', x: 0, y: 0, z: 14, w: 2.6, d: 2.6, h: 2.6, c: GREEN, glow: true })
      cyl(0, 0, 0, 8, 0.4, GREEN, { glow: true })
      return { parts: P, r: 12, tone: 'success', name: 'Датчик воздуха' }
    case 'tets':
      box(0, 0, 0, 90, 40, 32, SLATE)
      box(-20, 36, 0, 40, 26, 22, WHITE)
      cyl(52, -10, 0, 10, 150, WHITE)
      cyl(52, -10, 120, 10.4, 6, GREEN, { glow: true })
      P.push({ s: 'cone', x: -70, y: -10, z: 0, w: 60, d: 60, h: 45, top: 36, c: SCENE.clayCool })
      P.push({ s: 'cone', x: -70, y: -10, z: 45, w: 36, d: 36, h: 25, top: 42, c: SCENE.clayCool })
      return { parts: P, r: 110, tone: 'success', name: 'ТЭЦ' }
    case 'boiler':
      box(0, 0, 0, 24, 16, 11, WHITE)
      cyl(14, 0, 0, 3, 36, WHITE)
      cyl(14, 0, 33, 3.2, 1.5, GREEN, { glow: true })
      return { parts: P, r: 22, tone: 'success', name: 'Котельная' }
    case 'bridge':
      box(0, 0, 14, 16, 420, 2.5, WHITE)
      for (let k = -2; k <= 2; k++) box(0, k * 80, 0, 6, 6, 14, SLATE)
      box(-8, 0, 16.5, 0.6, 420, 0.6, GREEN, { glow: true })
      box(8, 0, 16.5, 0.6, 420, 0.6, GREEN, { glow: true })
      return { parts: P, r: 210, tone: 'success', name: 'Мост' }
    case 'dam':
      box(0, 0, 0, 320, 14, 18, SCENE.clayDark)
      box(0, -6, 18, 320, 1, 0.8, GREEN, { glow: true })
      return { parts: P, r: 160, tone: 'success', name: 'Дамба' }
    case 'park':
    default:
      for (let i = 0; i < 26; i++) {
        const a = rnd() * Math.PI * 2
        const r = Math.sqrt(rnd()) * 60
        const x = Math.cos(a) * r
        const y = Math.sin(a) * r
        const th = 6 + rnd() * 9
        cyl(x, y, 0, 0.8, th * 0.4, SCENE.trunk)
        if (rnd() < 0.5) P.push({ s: 'cone', x, y, z: th * 0.3, w: th * 0.55, d: th * 0.55, h: th, top: 0, c: SCENE.foliage })
        else P.push({ s: 'sphere', x, y, z: th * 0.4, w: th * 0.7, d: th * 0.7, h: th * 0.7, c: SCENE.foliageLight })
      }
      return { parts: P, r: 65, tone: 'success', name: 'Парк' }
  }
}

function geom(p: Part): Geometry | undefined {
  const vf = PerInstanceColorAppearance.VERTEX_FORMAT
  if (p.s === 'box') return BoxGeometry.createGeometry(BoxGeometry.fromDimensions({ dimensions: new Cartesian3(p.w, p.d, p.h), vertexFormat: vf }))
  if (p.s === 'sphere') return EllipsoidGeometry.createGeometry(new EllipsoidGeometry({ radii: new Cartesian3(p.w / 2, p.d / 2, p.h / 2), vertexFormat: vf, stackPartitions: 12, slicePartitions: 16 }))
  return CylinderGeometry.createGeometry(new CylinderGeometry({ length: p.h, topRadius: (p.top ?? p.w) / 2, bottomRadius: p.w / 2, slices: 24, vertexFormat: vf }))
}
function partMatrix(p: Part) {
  const z = p.s === 'sphere' ? p.z + p.h / 2 : p.z + p.h / 2
  let rot = Matrix3.fromRotationZ(((p.rot ?? 0) * Math.PI) / 180)
  if (p.tilt) rot = Matrix3.multiply(rot, Matrix3.fromRotationX((p.tilt * Math.PI) / 180), new Matrix3())
  return Matrix4.fromRotationTranslation(rot, new Cartesian3(p.x, p.y, z))
}

const live: { items: { dispose: () => void }[] } = { items: [] }
let seq = 0

function siteOf(a: { at?: GeoPoint; zone?: string }): LonLat {
  if (a.at) return [a.at.lon, a.at.lat]
  if (a.zone) {
    const z = ZONES[a.zone]
    if (z) return z.center
    const p = useApp.getState().problems.find((x) => x.slug === a.zone)
    if (p) return p.zone?.length ? centroid(p.zone) : [p.location.lon, p.location.lat]
  }
  return offset(OSKEMEN.lon, OSKEMEN.lat, (Math.random() - 0.5) * 3000, (Math.random() - 0.5) * 3000)
}

function buildOne(kind: BuildKind, lon: number, lat: number, heading: number, delay: number, label: string | undefined, labelId: string | null) {
  let s = (seq + 1) * 9301
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
  const spec = kindParts(kind, rnd)
  const g = groundHeight(lon, lat)
  const frame = Matrix4.multiply(enu(lon, lat, g - 0.5), Matrix4.fromRotationTranslation(Matrix3.fromRotationZ((heading * Math.PI) / 180)), new Matrix4())
  const H = Math.max(...spec.parts.map((p) => p.z + p.h))
  const mk = (glow: boolean) => {
    const inst = spec.parts
      .filter((p) => !!p.glow === glow)
      .map((p) => {
        const geometry = geom(p)
        return geometry
          ? new GeometryInstance({ geometry, modelMatrix: partMatrix(p), attributes: { color: ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString(p.c)) } })
          : null
      })
      .filter((x): x is GeometryInstance => !!x)
    if (!inst.length) return null
    const prim = new Primitive({
      geometryInstances: inst,
      appearance: new PerInstanceColorAppearance({ flat: glow, translucent: false, closed: true }),
      asynchronous: false,
      shadows: glow ? ShadowMode.DISABLED : ShadowMode.ENABLED,
      modelMatrix: Matrix4.multiplyByTranslation(frame, new Cartesian3(0, 0, -H - 2), new Matrix4()),
    })
    core.scene.primitives.add(prim)
    return prim
  }
  const body = mk(false)
  const accents = mk(true)
  // scaffold: thin green envelope edges + floor rings
  const scaffold = new PolylineCollection({ modelMatrix: frame })
  // each polyline owns (and destroys) its material — never share one instance between polylines
  const sCol = Color.fromCssColorString(C.green).withAlpha(0.85)
  const sMats: Material[] = []
  const sMat = () => {
    const m = Material.fromType('Color', { color: sCol.clone() })
    sMats.push(m)
    return m
  }
  const xs = spec.parts.filter((p) => p.s !== 'sphere' && p.h > 3)
  const env = xs.length ? xs : spec.parts
  const minX = Math.min(...env.map((p) => p.x - p.w / 2)) - 1.5
  const maxX = Math.max(...env.map((p) => p.x + p.w / 2)) + 1.5
  const minY = Math.min(...env.map((p) => p.y - p.d / 2)) - 1.5
  const maxY = Math.max(...env.map((p) => p.y + p.d / 2)) + 1.5
  const topZ = Math.min(H, 60)
  const ring = (z: number) => [
    new Cartesian3(minX, minY, z), new Cartesian3(maxX, minY, z), new Cartesian3(maxX, maxY, z), new Cartesian3(minX, maxY, z), new Cartesian3(minX, minY, z),
  ]
  for (let z = 0; z <= topZ; z += Math.max(3.5, topZ / 8)) scaffold.add({ positions: ring(z), width: 1.5, material: sMat() })
  for (const [x, y] of [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]]) scaffold.add({ positions: [new Cartesian3(x, y, 0), new Cartesian3(x, y, topZ)], width: 2, material: sMat() })
  core.scene.primitives.add(scaffold)
  // construction plot: a quiet green-tinted footprint
  const ringMat = discMaterial(Color.fromCssColorString(C.green).withAlpha(0.16), 0.35)
  const ground = new GroundPrimitive({
    geometryInstances: new GeometryInstance({
      geometry: new EllipseGeometry({ center: Cartesian3.fromDegrees(lon, lat), semiMajorAxis: spec.r * 1.6, semiMinorAxis: spec.r * 1.6, vertexFormat: MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat }),
    }),
    appearance: new MaterialAppearance({ material: ringMat }),
  })
  core.scene.primitives.add(ground)
  hideBuildings(buildingsWhere((b) => Math.abs(b.c[0] - lon) * 71000 < spec.r * 1.1 && Math.abs(b.c[1] - lat) * 111000 < spec.r * 1.1))

  const prims = [body, accents]
  for (const p of prims) if (p) p.show = false
  scaffold.modelMatrix = Matrix4.multiply(frame, Matrix4.fromScale(new Cartesian3(1, 1, 0.001)), new Matrix4())
  let disposed = false
  const T = 3.6
  const stop = core.tween(T + delay, (k) => {
    const e = k * (T + delay) - delay
    if (e < 0) return
    // scaffold grows 0–0.7 s
    const sk = easeOutCubic(Math.min(1, e / 0.7))
    scaffold.modelMatrix = Matrix4.multiply(frame, Matrix4.fromScale(new Cartesian3(1, 1, Math.max(0.001, sk))), scaffold.modelMatrix)
    // body rises 0.5–2.8 s
    const bk = easeOutCubic(Math.max(0, Math.min(1, (e - 0.5) / 2.3)))
    for (const p of prims) {
      if (!p) continue
      p.show = e > 0.5
      p.modelMatrix = Matrix4.multiplyByTranslation(frame, new Cartesian3(0, 0, -(H + 2) * (1 - bk)), p.modelMatrix)
    }
    // scaffold fades 2.6–3.6 s
    const fade = 0.9 * (1 - Math.max(0, Math.min(1, (e - 2.6) / 1)))
    for (const m of sMats) m.uniforms.color.alpha = fade
  }, () => {
    scaffold.show = false
    if (labelId && !disposed)
      addOverlay({ id: labelId, kind: 'chip', pos: Cartesian3.fromDegrees(lon, lat, g + H + 8), title: label ?? spec.name, tone: 'success', group: 'scenario', maxDist: 40000 })
  })
  live.items.push({
    dispose: () => {
      disposed = true
      stop()
      for (const p of [body, accents, scaffold, ground]) if (p) core.scene.primitives.remove(p)
      if (labelId) removeOverlay(labelId)
    },
  })
  seq++
}

export function build(a: { kind: BuildKind; count?: number; at?: GeoPoint; zone?: string; label?: string; id?: string }) {
  const [lon, lat] = siteOf(a)
  const n = Math.max(1, Math.min(24, a.count ?? (a.kind === 'housing' ? 4 : 1)))
  const spacing = a.kind === 'housing' ? 70 : a.kind === 'sensor' ? 260 : a.kind === 'park' ? 150 : 170
  const cols = Math.ceil(Math.sqrt(n))
  const id = a.id ?? `build-${seq}`
  for (let i = 0; i < n; i++) {
    const cx = (i % cols) - (cols - 1) / 2
    const cy = Math.floor(i / cols) - (Math.ceil(n / cols) - 1) / 2
    const [x, y] = n === 1 ? [lon, lat] : offset(lon, lat, cx * spacing, cy * spacing * (a.kind === 'housing' ? 1.3 : 1))
    const isLabel = i === Math.floor((n - 1) / 2)
    buildOne(a.kind, x, y, a.kind === 'bridge' || a.kind === 'dam' ? 0 : -15, i * 0.28, a.label ? (n > 1 ? `${a.label} ×${n}` : a.label) : undefined, isLabel ? id : null)
  }
}

export function clearBuilds() {
  for (const it of live.items.splice(0)) it.dispose()
  unhideAll()
}
