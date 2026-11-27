/** Owner: 3D/VFX. City buildings: footprints extruded into batched Primitives with a light "clay model" shader. */
import {
  Appearance,
  Cartesian3,
  Color,
  ColorGeometryInstanceAttribute,
  ComponentDatatype,
  GeometryInstance,
  GeometryInstanceAttribute,
  Material,
  PolygonGeometry,
  PolygonHierarchy,
  Primitive,
  ShadowMode,
  ShowGeometryInstanceAttribute,
  VertexFormat,
  type Viewer,
} from 'cesium'
import { SCENE } from '@/ui/tokens'
import { core } from '../core'
import { OSKEMEN, type Shot } from '../geo'
import { groundHeight } from '../ground'
import type { LonLat } from '@/types/contracts'

const URL = '/data/oskemen_buildings.geojson'
const MAX_BUILDINGS = 40000

export interface BuildingRec {
  id: number
  c: LonLat // centroid
  base: number
  h: number
  color: Color
  chunk: number
}

const state: {
  prims: Primitive[]
  recs: BuildingRec[]
  material: Material | null
  uni: Record<string, string>
  loaded: boolean
  visible: boolean
  hidden: Set<number>
  tinted: Map<number, Color>
} = { prims: [], recs: [], material: null, uni: {}, loaded: false, visible: true, hidden: new Set(), tinted: new Map() }

export const buildings = state

function vs(u: Record<string, string>) {
  return /* glsl */ `
in vec3 position3DHigh;
in vec3 position3DLow;
in vec3 normal;
in vec4 color;
in float batchId;
uniform vec3 ${u.centerRTE};
uniform vec3 ${u.up};
uniform float ${u.centerH};
uniform float ${u.grow};
uniform float ${u.growWidth};
out vec3 v_positionEC;
out vec3 v_normalEC;
out vec4 v_color;
out float v_h;
out float v_top;
out float v_wave;
out vec3 v_low;
out vec3 v_nWC;
void main() {
  vec4 p = czm_computePosition();
  vec2 hgt = czm_batchTable_hgt(batchId);
  vec3 rel = p.xyz - ${u.centerRTE};
  float upd = dot(rel, ${u.up});
  vec3 horiz = rel - ${u.up} * upd;
  float d2 = dot(horiz, horiz);
  float hEll = ${u.centerH} + upd + d2 / 12742000.0;
  float hv = max(hEll - hgt.x, 0.0);
  float dist = sqrt(d2);
  float g = clamp((${u.grow} - dist) / ${u.growWidth}, 0.0, 1.0);
  g = g * g * (3.0 - 2.0 * g);
  p.xyz -= ${u.up} * hv * (1.0 - g);
  v_h = hv * g;
  v_top = max(hgt.y - hgt.x, 1.0) * g;
  v_wave = (1.0 - smoothstep(0.0, ${u.growWidth} * 0.6, abs(${u.grow} - ${u.growWidth} * 0.3 - dist))) * step(${u.grow}, 40000.0);
  v_low = position3DLow;
  v_nWC = normal;
  v_positionEC = (czm_modelViewRelativeToEye * p).xyz;
  v_normalEC = czm_normal * normal;
  v_color = color;
  gl_Position = czm_modelViewProjectionRelativeToEye * p;
}`
}

function fs(u: Record<string, string>) {
  return /* glsl */ `
in vec3 v_positionEC;
in vec3 v_normalEC;
in vec4 v_color;
in float v_h;
in float v_top;
in float v_wave;
in vec3 v_low;
in vec3 v_nWC;
float qhash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  // architectural clay model: soft sky light + one neutral sun, gentle contact shadow at the base
  vec3 n = normalize(v_normalEC);
  vec3 upEC = normalize(czm_normal * ${u.up});
  float roof = smoothstep(0.75, 0.9, dot(n, upEC));
  vec3 base = czm_gammaCorrect(v_color.rgb);
  float night = ${u.night};
  float diff = max(dot(n, czm_lightDirectionEC), 0.0);
  float sky = 0.5 + 0.5 * dot(n, upEC);
  vec3 amb = mix(vec3(0.79, 0.81, 0.8), vec3(0.12, 0.14, 0.17), night);
  vec3 sun = mix(vec3(0.4, 0.39, 0.37), vec3(0.03, 0.035, 0.05), night);
  vec3 lit = base * (amb * (0.75 + 0.25 * sky) + sun * diff);
  lit *= mix(0.82, 1.0, smoothstep(0.0, 7.0, v_h));
  // quiet warm windows only after dusk
  vec3 tangent = normalize(cross(v_nWC, ${u.up}) + vec3(1e-5));
  float along = dot(v_low, tangent);
  float fl = v_h / 3.2;
  float col = along / 3.6;
  float win = step(0.3, fract(fl)) * step(fract(fl), 0.78) * step(0.22, fract(col)) * step(fract(col), 0.72);
  win *= (1.0 - roof) * step(1.6, v_h) * step(v_h, v_top - 1.2) * step(8.5, v_top);
  float rnd = qhash(vec3(floor(fl), floor(col), v_color.b * 97.0 + v_color.r * 31.0));
  lit += ${u.windowColor}.rgb * win * step(0.45, rnd) * night * 0.9;
  out_FragColor = vec4(min(lit, vec3(1.0)), 1.0);
}`
}

const CLAY = Color.fromCssColorString(SCENE.clay)
const CLAY_COOL = Color.fromCssColorString(SCENE.clayCool)
const CLAY_DARK = Color.fromCssColorString(SCENE.clayDark)
function palette(h: number, area: number, seed: number) {
  // paper-white clay: tall = cool white, homes = warm paper, big low footprints (industrial) = quiet grey
  const r = Math.abs((Math.sin(seed * 12.9898) * 43758.5453) % 1)
  const j = (r - 0.5) * 0.03
  const pick = area > 4000 && h <= 14 ? CLAY_DARK : h >= 24 ? CLAY_COOL : CLAY
  return new Color(pick.red + j, pick.green + j, pick.blue + j, 1)
}

async function fetchGeojson(): Promise<GeoJSON.FeatureCollection | null> {
  try {
    const r = await fetch(URL)
    if (!r.ok) return null
    const txt = await r.text()
    if (!txt.trimStart().startsWith('{')) return null
    return JSON.parse(txt)
  } catch {
    return null
  }
}

/** Fetch footprints while terrain loads, then submit geometry in batches. */
export async function loadBuildings(viewer: Viewer, terrain: Promise<void>) {
  const [fc] = await Promise.all([fetchGeojson(), terrain])
  if (!fc || viewer.isDestroyed()) return
  const feats = fc.features
    .filter((f) => f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'))
    .map((f) => ({ f, area: Number(f.properties?.area_m2 ?? 0) }))
    .sort((a, b) => b.area - a.area)
    .slice(0, MAX_BUILDINGS)

  const material = new Material({
    fabric: {
      type: 'QalaBuildings',
      uniforms: { centerRTE: new Cartesian3(), up: core.cityUp, centerH: 0, grow: 1e7, growWidth: 900, night: 0, windowColor: Color.fromCssColorString(SCENE.window) },
      source: 'czm_material czm_getMaterial(czm_materialInput m) { return czm_getDefaultMaterial(m); }',
    },
  })
  const uni: Record<string, string> = {}
  for (const k of Object.keys((material as unknown as { _uniforms: Record<string, unknown> })._uniforms)) uni[k.replace(/_\d+$/, '')] = k
  state.uni = uni
  state.material = material
  state.prims = []
  state.recs = []
  state.loaded = false

  // Keep relative-to-eye uniforms current without requesting extra frames.
  const centerWC = Cartesian3.fromDegrees(OSKEMEN.lon, OSKEMEN.lat, 0)
  viewer.scene.preRender.addEventListener(() => {
    Cartesian3.subtract(centerWC, viewer.scene.camera.positionWC, material.uniforms.centerRTE)
  })

  const appearance = new Appearance({
    material,
    vertexShaderSource: vs(uni),
    fragmentShaderSource: fs(uni),
    translucent: false,
    closed: true,
    renderState: (Appearance as unknown as { getDefaultRenderState(t: boolean, c: boolean, r?: unknown): unknown }).getDefaultRenderState(false, true),
  })

  const BATCH = 4000
  const recs = state.recs
  let instances: GeometryInstance[] = []
  const flush = () => {
    if (!instances.length) return
    const prim = new Primitive({
      geometryInstances: instances,
      appearance,
      asynchronous: true,
      releaseGeometryInstances: true,
      compressVertices: true,
      allowPicking: false,
      shadows: ShadowMode.ENABLED,
      show: state.visible,
    })
    viewer.scene.primitives.add(prim)
    state.prims.push(prim)
    instances = []
    core.request()
  }
  let sliceStart = performance.now()
  for (let i = 0; i < feats.length; i++) {
    if (i % 256 === 0 && performance.now() - sliceStart >= 6) {
      await core.wait(0)
      if (viewer.isDestroyed()) return
      sliceStart = performance.now()
    }
    const { f, area } = feats[i]
    const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon
    const rings = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates[0][0]
    if (!rings || rings.length < 4) continue
    let cx = 0
    let cy = 0
    for (const p of rings) {
      cx += p[0]
      cy += p[1]
    }
    cx /= rings.length
    cy /= rings.length
    const h = Math.max(3, Number(f.properties?.h ?? f.properties?.height ?? 9))
    const base = groundHeight(cx, cy) - 4
    const id = Number(f.properties?.id ?? i)
    const color = palette(h, area, id)
    const rec: BuildingRec = { id: recs.length, c: [cx, cy], base, h, color, chunk: state.prims.length }
    recs.push(rec)
    try {
      instances.push(
        new GeometryInstance({
          id: rec.id,
          geometry: new PolygonGeometry({
            polygonHierarchy: new PolygonHierarchy(Cartesian3.fromDegreesArray(rings.slice(0, -1).flat() as number[])),
            height: base,
            extrudedHeight: base + 4 + h,
            vertexFormat: VertexFormat.POSITION_AND_NORMAL,
          }),
          attributes: {
            color: ColorGeometryInstanceAttribute.fromColor(color),
            show: new ShowGeometryInstanceAttribute(true),
            hgt: new GeometryInstanceAttribute({
              componentDatatype: ComponentDatatype.FLOAT,
              componentsPerAttribute: 2,
              value: [base + 4, base + 4 + h],
            }),
          },
        }),
      )
    } catch {
      recs.pop()
    }
    if (instances.length >= (state.prims.length ? BATCH : 1000)) flush()
  }
  flush()
  state.loaded = true
}

export function setBuildingsNight(night: number) {
  if (state.material) state.material.uniforms.night = night
}

export function setBuildingsVisible(v: boolean) {
  state.visible = v
  for (const p of state.prims) p.show = v
}

/** Radial "the city grows out of the ground" reveal. */
let stopGrowth: (() => void) | undefined

export function growBuildings() {
  const material = state.material
  if (!material) return
  stopGrowth?.()
  material.uniforms.grow = 0
  stopGrowth = core.tween(9, (k) => {
    material.uniforms.grow = k * 23400
  }, () => {
    material.uniforms.grow = 1e7
    stopGrowth = undefined
  })
}

function forEachInstance(fn: (prim: Primitive, rec: BuildingRec) => void, ids: Iterable<number>) {
  for (const id of ids) {
    const rec = state.recs[id]
    const prim = rec && state.prims[rec.chunk]
    if (!prim || !prim.ready) continue
    try {
      if (prim.getGeometryInstanceAttributes(id)) fn(prim, rec)
    } catch {
      /* not ready */
    }
  }
}

export function tintBuildings(ids: number[], color: Color) {
  forEachInstance((prim, rec) => {
    const a = prim.getGeometryInstanceAttributes(rec.id)
    a.color = ColorGeometryInstanceAttribute.toValue(color)
    state.tinted.set(rec.id, color)
  }, ids)
  core.request()
}
export function clearTint() {
  forEachInstance((prim, rec) => {
    prim.getGeometryInstanceAttributes(rec.id).color = ColorGeometryInstanceAttribute.toValue(rec.color)
  }, [...state.tinted.keys()])
  state.tinted.clear()
  core.request()
}
export function hideBuildings(ids: number[]) {
  forEachInstance((prim, rec) => {
    prim.getGeometryInstanceAttributes(rec.id).show = ShowGeometryInstanceAttribute.toValue(false)
    state.hidden.add(rec.id)
  }, ids)
}
export function unhideAll() {
  forEachInstance((prim, rec) => {
    prim.getGeometryInstanceAttributes(rec.id).show = ShowGeometryInstanceAttribute.toValue(true)
  }, [...state.hidden])
  state.hidden.clear()
}
export function buildingsWhere(pred: (r: BuildingRec) => boolean) {
  return state.recs.filter(pred).map((r) => r.id)
}
export type { Shot }
