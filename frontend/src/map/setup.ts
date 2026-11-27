/** Owner: 3D/VFX. Viewer look & feel: imagery, terrain, atmosphere, colour grade, time of day, optional keyed providers. */
import {
  Cartesian3,
  Cesium3DTileset,
  Color,
  Credit,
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

const ION_TOKEN = import.meta.env.VITE_CESIUM_ION_TOKEN as string | undefined
const GOOGLE_KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY as string | undefined
// Google Photorealistic 3D Tiles can also be streamed through Cesium ion (asset 2275207) — no Google key needed
const PHOTOREAL = import.meta.env.VITE_PHOTOREAL === '1'

export const keyed = { ion: !!ION_TOKEN, google: !!GOOGLE_KEY }
export let googleTileset: Cesium3DTileset | null = null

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
  // moody, slightly desaturated satellite look
  layer.brightness = 0.82
  layer.contrast = 1.18
  layer.saturation = 0.72
  layer.gamma = 1.04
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

const GRADE_GLSL = /* glsl */ `
uniform sampler2D colorTexture;
uniform float vignette;
uniform float saturation;
uniform float contrast;
in vec2 v_textureCoordinates;
void main() {
  vec4 c = texture(colorTexture, v_textureCoordinates);
  vec3 col = c.rgb;
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, saturation);
  // split-tone: teal shadows, warm highlights
  col += vec3(-0.018, 0.012, 0.03) * (1.0 - smoothstep(0.0, 0.5, l));
  col += vec3(0.03, 0.014, -0.012) * smoothstep(0.55, 1.0, l);
  col = (col - 0.5) * contrast + 0.5;
  vec2 uv = v_textureCoordinates - 0.5;
  uv.x *= 1.15;
  float v = smoothstep(0.95, 0.25, length(uv));
  col *= mix(1.0 - vignette, 1.0, v);
  out_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
}`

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

export let gradeStage: PostProcessStage
export let atmosStage: PostProcessStage

export function configureViewer(viewer: Viewer) {
  const scene = viewer.scene
  scene.backgroundColor = Color.fromCssColorString('#03070a')
  scene.requestRenderMode = true
  scene.maximumRenderTimeChange = Infinity
  scene.highDynamicRange = false
  if (scene.moon) scene.moon.show = false
  if (scene.sun) scene.sun.glowFactor = 0.6

  const sky = scene.skyAtmosphere
  if (sky) {
    sky.show = true
    sky.hueShift = -0.02
    sky.saturationShift = -0.12
    sky.brightnessShift = -0.12
  }
  const g = scene.globe
  g.baseColor = Color.fromCssColorString('#0b161d')
  g.enableLighting = true
  g.dynamicAtmosphereLighting = true
  g.dynamicAtmosphereLightingFromSun = true
  g.showGroundAtmosphere = true
  g.atmosphereBrightnessShift = -0.05
  g.depthTestAgainstTerrain = true
  g.maximumScreenSpaceError = 2
  g.tileCacheSize = 400
  g.preloadSiblings = false
  g.showWaterEffect = false
  scene.fog.enabled = true
  scene.fog.density = 2.2e-4
  scene.fog.minimumBrightness = 0.04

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
        fogColor: new Color(0.6, 0.66, 0.7, 1),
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
  gradeStage = <PostProcessStage>scene.postProcessStages.add(
    new PostProcessStage({
      name: 'qala_grade',
      fragmentShader: GRADE_GLSL,
      uniforms: { vignette: 0.42, saturation: 0.92, contrast: 1.06 },
    }),
  )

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
