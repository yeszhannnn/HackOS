/** Owner: 3D/VFX. Viewer look & feel: natural imagery, terrain, a calm light stage, time of day, optional keyed providers. */
import {
  Cartesian3,
  Cesium3DTileset,
  Color,
  ColorGeometryInstanceAttribute,
  Credit,
  EllipseGeometry,
  GeometryInstance,
  PerInstanceColorAppearance,
  Primitive,
  ImageryLayer,
  Ion,
  JulianDate,
  PostProcessStage,
  UrlTemplateImageryProvider,
  createGooglePhotorealistic3DTileset,
  createOsmBuildingsAsync,
  createWorldTerrainAsync,
  type TerrainProvider,
  type Viewer,
} from 'cesium'
import { core } from './core'
import { terrariumTerrain } from './terrarium'
import { sampleGround } from './ground'
import { OSKEMEN } from './geo'
import { SCENE } from '@/ui/tokens'

const ION_TOKEN = import.meta.env.VITE_CESIUM_ION_TOKEN as string | undefined
const GOOGLE_KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined
// Google Photorealistic 3D Tiles can also be streamed through Cesium ion (asset 2275207) — no Google key needed
const PHOTOREAL = import.meta.env.VITE_PHOTOREAL === '1'

export const keyed = { ion: !!ION_TOKEN, google: !!GOOGLE_KEY }
export let googleTileset: Cesium3DTileset | null = null

/** Neutral imagery settings (weather may dim brightness temporarily and restores it from here). */
export const IMAGERY = { brightness: 1.02, contrast: 1.02, saturation: 0.9, gamma: 1.0 }
/** Resting values of the atmosphere (weather darkens relative to these). */
export const SKY = { brightness: 0.05, saturation: -0.35, hue: 0, ground: 0.05 }

export function baseImagery() {
  const layer = ImageryLayer.fromProviderAsync(
    Promise.resolve(
      new UrlTemplateImageryProvider({
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        maximumLevel: 19,
        credit: new Credit('Imagery © Esri, Maxar, Earthstar Geographics'),
      }),
    ),
    {},
  )
  // natural satellite: no tint, no grading — just a touch calmer than the raw tiles
  layer.brightness = IMAGERY.brightness
  layer.contrast = IMAGERY.contrast
  layer.saturation = IMAGERY.saturation
  layer.gamma = IMAGERY.gamma
  return layer
}

export function initialTerrain(): TerrainProvider {
  return terrariumTerrain()
}

/** Local (UTC+5) hour → Julian date on a fixed late-summer day (green imagery, long shadows). */
export function hourToJulian(hour: number) {
  const h = ((hour % 24) + 24) % 24
  const utc = h - 5
  const d = new Date(Date.UTC(2026, 7, 28, 0, 0, 0) + utc * 3600_000)
  return JulianDate.fromDate(d)
}
export function currentLocalHour() {
  const d = JulianDate.toDate(core.viewer.clock.currentTime)
  return (((d.getUTCHours() + d.getUTCMinutes() / 60 + 5) % 24) + 24) % 24
}

/** Depth-based atmospheric stage used by fog / smog / storm / rain haze / lightning. */
const ATMOS_GLSL = /* glsl */ `
uniform sampler2D colorTexture;
uniform sampler2D depthTexture;
uniform vec4 fogColor;
uniform float density;
uniform float groundH;
uniform float layerH;
uniform float earthR;
uniform float flash;
uniform float darken;
in vec2 v_textureCoordinates;
void main() {
  vec4 color = texture(colorTexture, v_textureCoordinates);
  float depth = czm_readDepth(depthTexture, v_textureCoordinates);
  float f;
  if (depth >= 1.0) {
    f = clamp(density * 9000.0, 0.0, 0.92);
  } else {
    vec4 posEC = czm_windowToEyeCoordinates(gl_FragCoord.xy, depth);
    float dist = length(posEC.xyz);
    vec4 posWC = czm_inverseView * vec4(posEC.xyz, 1.0);
    float h = length(posWC.xyz) - earthR;
    float heightK = exp(-max(h - groundH, 0.0) / layerH);
    f = (1.0 - exp(-dist * density)) * mix(0.35, 1.0, heightK);
  }
  vec3 c = mix(color.rgb, fogColor.rgb, clamp(f * fogColor.a, 0.0, 1.0));
  c *= (1.0 - darken);
  c += flash * vec3(0.72, 0.78, 1.0) * 0.55;
  out_FragColor = vec4(c, color.a);
}`

export let atmosStage: PostProcessStage

export function configureViewer(viewer: Viewer) {
  const scene = viewer.scene
  // a calm light stage: the Earth floats on the page colour, no stars, no sun disc, no moon
  scene.backgroundColor = Color.fromCssColorString(SCENE.space)
  scene.requestRenderMode = true
  scene.maximumRenderTimeChange = Infinity
  scene.highDynamicRange = false
  if (scene.skyBox) scene.skyBox.show = false
  if (scene.moon) scene.moon.show = false
  if (scene.sun) scene.sun.show = false

  const sky = scene.skyAtmosphere
  if (sky) {
    // thin, desaturated limb only
    sky.show = true
    sky.hueShift = SKY.hue
    sky.saturationShift = SKY.saturation
    sky.brightnessShift = SKY.brightness
  }
  const g = scene.globe
  // shown while imagery streams in: a quiet light tone instead of a dark void
  g.baseColor = Color.fromCssColorString(SCENE.globe)
  // an evenly lit Earth (no heavy night side on the light page); city-scale night is handled by the scene itself
  g.enableLighting = true
  g.lightingFadeOutDistance = 1e9
  g.lightingFadeInDistance = 2e9
  g.dynamicAtmosphereLighting = false
  g.showGroundAtmosphere = true
  g.atmosphereBrightnessShift = SKY.ground
  g.atmosphereSaturationShift = -0.3
  g.depthTestAgainstTerrain = true
  g.maximumScreenSpaceError = 2
  g.tileCacheSize = 400
  g.preloadSiblings = false
  g.showWaterEffect = false
  scene.fog.enabled = true
  scene.fog.density = 2.2e-4
  scene.fog.minimumBrightness = 0.6

  scene.postProcessStages.fxaa.enabled = true
  // HiDPI: Cesium already renders at CSS pixel density (useBrowserRecommendedResolution); cap anyway.
  const dpr = window.devicePixelRatio || 1
  viewer.useBrowserRecommendedResolution = false
  viewer.resolutionScale = Math.min(dpr, 1.5) / dpr // render at most 1.5× CSS pixels

  atmosStage = <PostProcessStage>scene.postProcessStages.add(
    new PostProcessStage({
      name: 'qala_atmos',
      fragmentShader: ATMOS_GLSL,
      uniforms: {
        fogColor: Color.fromCssColorString(SCENE.fog),
        density: 0,
        groundH: 300,
        layerH: 600,
        earthR: core.earthR,
        flash: 0,
        darken: 0,
      },
    }),
  )
  atmosStage.enabled = false

  addPoleCaps(viewer)

  viewer.clock.currentTime = hourToJulian(15.5)
  viewer.clock.shouldAnimate = true
  viewer.clock.multiplier = 1

  // credits: keep, but small (styles in map.css)
  viewer.cesiumWidget.creditContainer.classList.add('qala-credits')
}

/** Upgrade to keyed providers if keys are present. Returns the terrain provider to sample heights from. */
export async function applyKeyedProviders(viewer: Viewer): Promise<void> {
  let terrain: TerrainProvider = viewer.terrainProvider
  if (ION_TOKEN) {
    try {
      Ion.defaultAccessToken = ION_TOKEN
      terrain = await createWorldTerrainAsync({ requestVertexNormals: true, requestWaterMask: false })
      viewer.terrainProvider = terrain
      removePoleCaps() // world terrain covers the poles itself
    } catch (e) {
      console.warn('[map] Ion terrain failed, keeping Terrarium', e)
    }
  }
  if (GOOGLE_KEY || (ION_TOKEN && PHOTOREAL)) {
    try {
      googleTileset = GOOGLE_KEY
        ? await createGooglePhotorealistic3DTileset({ key: GOOGLE_KEY })
        : await createGooglePhotorealistic3DTileset()
      googleTileset.show = false // shown in city stage only (see camera stage handler)
      viewer.scene.primitives.add(googleTileset)
    } catch (e) {
      console.warn('[map] Google 3D tiles failed', e)
      googleTileset = null
    }
  }
  await sampleGround(terrain)
}

/**
 * The key-less Terrarium terrain is Web-Mercator, so the globe has no tiles beyond ±85.05° —
 * a hole that showed the page through it ("white oval" at the North Pole). Close it with quiet ice caps.
 */
let poleCaps: Primitive | null = null
export function addPoleCaps(viewer: Viewer) {
  if (poleCaps) return
  const r = 562000 // pole → 85.05° ≈ 551 km, plus a small overlap
  const cap = (lat: number, h: number, hex: string) =>
    new GeometryInstance({
      geometry: new EllipseGeometry({ center: Cartesian3.fromDegrees(0, lat), semiMajorAxis: r, semiMinorAxis: r, height: h, granularity: 0.02, vertexFormat: PerInstanceColorAppearance.FLAT_VERTEX_FORMAT }),
      attributes: { color: ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString(hex)) },
    })
  poleCaps = viewer.scene.primitives.add(
    new Primitive({
      geometryInstances: [cap(90, 0, SCENE.poleNorth), cap(-90, 2700, SCENE.poleSouth)],
      appearance: new PerInstanceColorAppearance({ flat: true, translucent: false }),
      asynchronous: false,
    }),
  )
}
function removePoleCaps() {
  if (poleCaps && core.alive) core.scene.primitives.remove(poleCaps)
  poleCaps = null
}

export async function addOsmBuildings(viewer: Viewer) {
  if (!ION_TOKEN) return null
  try {
    const t = await createOsmBuildingsAsync()
    viewer.scene.primitives.add(t)
    return t
  } catch {
    return null
  }
}

export const CITY_CENTER = Cartesian3.fromDegrees(OSKEMEN.lon, OSKEMEN.lat, 300)
