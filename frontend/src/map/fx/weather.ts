/** Owner: 3D/VFX. Weather: rain/snow particles around the camera, fog/smog post-process, storm with lightning, tornado. */
import {
  Cartesian2,
  Cartesian3,
  Color,
  CylinderGeometry,
  GeometryInstance,
  Material,
  MaterialAppearance,
  Math as CMath,
  Matrix3,
  Matrix4,
  ParticleSystem,
  PolylineCollection,
  Primitive,
  SphereEmitter,
  CircleEmitter,
  Transforms,
  type Particle,
} from 'cesium'
import type { WeatherKind } from '@/types/contracts'
import { core } from '../core'
import { atmosStage } from '../setup'
import { sprites } from '../icons'
import { swirlMaterial } from '../materials'
import { OSKEMEN, offset } from '../geo'
import { groundHeight } from '../ground'

let disposers: (() => void)[] = []
let current: WeatherKind = 'clear'
export const weatherState = { kind: 'clear' as WeatherKind }

function addSystem(ps: ParticleSystem) {
  core.scene.primitives.add(ps)
  const release = core.hold()
  disposers.push(() => {
    release()
    if (!ps.isDestroyed()) core.scene.primitives.remove(ps)
  })
  return ps
}

function precipitation(kind: 'rain' | 'snow', intensity: number) {
  const radius = 1800
  const g = new Cartesian3()
  const isRain = kind === 'rain'
  const size = isRain ? new Cartesian2(3, 34) : new Cartesian2(7, 7)
  const ps = addSystem(
    new ParticleSystem({
      modelMatrix: Matrix4.fromTranslation(core.scene.camera.positionWC),
      emitter: new SphereEmitter(radius),
      emissionRate: (isRain ? 3500 : 1200) * (0.3 + 0.7 * intensity),
      lifetime: isRain ? 1.6 : 8,
      minimumSpeed: -1,
      maximumSpeed: 0,
      image: isRain ? sprites.rain : sprites.snow,
      minimumImageSize: size,
      maximumImageSize: Cartesian2.multiplyByScalar(size, 1.6, new Cartesian2()),
      startColor: Color.WHITE.withAlpha(0),
      endColor: Color.WHITE.withAlpha(isRain ? 0.55 : 0.9),
      startScale: 1,
      endScale: 1,
      updateCallback: (p: Particle) => {
        Cartesian3.normalize(p.position, g)
        Cartesian3.multiplyByScalar(g, isRain ? -1050 : CMath.randomBetween(-24, -60), g)
        if (isRain) p.velocity = g
        else {
          Cartesian3.add(p.velocity, Cartesian3.multiplyByScalar(g, 0.02, g), p.velocity)
        }
        const d = Cartesian3.distance(core.scene.camera.positionWC, p.position)
        p.endColor.alpha = d > radius ? 0 : (isRain ? 0.55 : 0.9) * (1 - d / radius)
      },
    }),
  )
  disposers.push(
    core.tick(() => {
      ps.modelMatrix = Matrix4.fromTranslation(core.scene.camera.positionWC, ps.modelMatrix)
    }),
  )
}

type Atmos = { color: Color; density: number; layerH: number; darken?: number }
function atmos(a: Atmos | null) {
  if (!atmosStage) return
  if (!a) {
    atmosStage.enabled = false
    return
  }
  const u = atmosStage.uniforms as Record<string, unknown>
  u.fogColor = a.color
  u.layerH = a.layerH
  u.groundH = groundHeight(OSKEMEN.lon, OSKEMEN.lat)
  u.flash = 0
  atmosStage.enabled = true
  const d0 = 0
  core.tween(2.2, (k) => {
    u.density = d0 + (a.density - d0) * k
    u.darken = (a.darken ?? 0) * k
  })
}

function sky(dark: number) {
  const s = core.scene
  if (s.skyAtmosphere) s.skyAtmosphere.brightnessShift = -0.12 - dark * 0.6
  s.globe.atmosphereBrightnessShift = -0.05 - dark * 0.4
  const base = s.imageryLayers.get(0)
  if (base) base.brightness = 0.82 * (1 - dark * 0.45)
}

function lightning() {
  const u = atmosStage.uniforms as Record<string, number>
  let next = 1.5
  let flashT = -1
  const lines = new PolylineCollection()
  core.scene.primitives.add(lines)
  disposers.push(() => core.scene.primitives.remove(lines))
  disposers.push(
    core.tick((dt, t) => {
      next -= dt
      if (next <= 0) {
        next = 2 + Math.random() * 4.5
        flashT = t
        lines.removeAll()
        const [lon, lat] = offset(OSKEMEN.lon, OSKEMEN.lat, (Math.random() - 0.5) * 9000, (Math.random() - 0.5) * 9000)
        const g = groundHeight(lon, lat)
        const pts: Cartesian3[] = []
        let e = 0
        let n = 0
        for (let i = 0; i <= 14; i++) {
          const ll = offset(lon, lat, e, n)
          pts.push(Cartesian3.fromDegrees(ll[0], ll[1], g + 2600 * (1 - i / 14)))
          e += (Math.random() - 0.5) * 220
          n += (Math.random() - 0.5) * 220
        }
        lines.add({ positions: pts, width: 5, material: Material.fromType('PolylineGlow', { color: new Color(0.85, 0.88, 1, 1), glowPower: 0.3 }) })
      }
      if (flashT >= 0) {
        const e = t - flashT
        u.flash = e < 0.08 ? 1 : e < 0.16 ? 0.2 : e < 0.24 ? 0.8 : Math.max(0, 0.8 - (e - 0.24) * 4)
        if (e > 0.35) {
          u.flash = 0
          flashT = -1
          lines.removeAll()
        }
      }
    }),
  )
}

function tornado(intensity: number) {
  let [lon, lat] = [OSKEMEN.lon - 0.035, OSKEMEN.lat - 0.02]
  const H = 1500
  const mat = swirlMaterial(new Color(0.55, 0.52, 0.5, 1))
  const cone = new Primitive({
    geometryInstances: new GeometryInstance({
      geometry: new CylinderGeometry({ length: H, topRadius: 420, bottomRadius: 30, slices: 48, vertexFormat: MaterialAppearance.MaterialSupport.TEXTURED.vertexFormat }),
    }),
    appearance: new MaterialAppearance({ material: mat, translucent: true, closed: false, faceForward: true }),
    asynchronous: false,
  })
  core.scene.primitives.add(cone)
  const stopMat = core.animate(mat)
  core.tween(2, (k) => (mat.uniforms.fade = k))
  let frame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(lon, lat, groundHeight(lon, lat)))
  const local = new Cartesian3()
  const ps = addSystem(
    new ParticleSystem({
      modelMatrix: frame,
      emitter: new CircleEmitter(60),
      emissionRate: 380 * (0.4 + 0.6 * intensity),
      lifetime: 6,
      image: sprites.smoke,
      sizeInMeters: true,
      imageSize: new Cartesian2(70, 70),
      startScale: 0.6,
      endScale: 2.6,
      startColor: new Color(0.42, 0.38, 0.34, 0.6),
      endColor: new Color(0.6, 0.58, 0.55, 0),
      updateCallback: (p: Particle, dt: number) => {
        const s = p as unknown as { _tw?: number[] }
        if (!s._tw) {
          const debris = Math.random() < 0.3
          s._tw = [Math.random() * Math.PI * 2, 0, 60 + Math.random() * 140, debris ? 1 : 0]
          if (debris) {
            p.image = sprites.debris
            p.startColor = new Color(0.16, 0.13, 0.11, 1)
            p.endColor = new Color(0.16, 0.13, 0.11, 0)
            p.imageSize = new Cartesian2(14, 14)
          }
        }
        const st = s._tw
        st[1] += st[2] * dt
        const y = st[1]
        const r = 30 + 390 * Math.pow(Math.min(1, y / H), 1.4) + (st[3] ? 60 : 0)
        st[0] += dt * (3.2 - 1.8 * (y / H))
        local.x = Math.cos(st[0]) * r
        local.y = Math.sin(st[0]) * r
        local.z = y
        Matrix4.multiplyByPoint(frame, local, p.position)
        p.velocity = Cartesian3.clone(Cartesian3.ZERO, new Cartesian3())
        if (y > H) p.life = 0
      },
    }),
  )
  const dir = Math.random() * Math.PI * 2
  disposers.push(
    core.tick((dt, t) => {
      ;[lon, lat] = offset(lon, lat, Math.cos(dir + Math.sin(t * 0.3)) * 28 * dt, Math.sin(dir + Math.sin(t * 0.3)) * 28 * dt)
      frame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(lon, lat, groundHeight(lon, lat)), undefined, frame)
      ps.modelMatrix = frame
      const m = Matrix4.multiplyByTranslation(frame, new Cartesian3(0, 0, H / 2), new Matrix4())
      cone.modelMatrix = Matrix4.multiply(m, Matrix4.fromRotationTranslation(Matrix3.fromRotationZ(t * 2)), new Matrix4())
    }),
    () => {
      stopMat()
      core.scene.primitives.remove(cone)
    },
  )
}

export function clearWeather() {
  for (const d of disposers.splice(0)) d()
  atmos(null)
  sky(0)
  current = 'clear'
  weatherState.kind = 'clear'
  core.request()
}

export function setWeather(kind: WeatherKind, intensity = 0.7) {
  clearWeather()
  const i = Math.max(0, Math.min(1, intensity))
  current = kind
  weatherState.kind = kind
  switch (kind) {
    case 'rain':
      precipitation('rain', i)
      atmos({ color: new Color(0.42, 0.48, 0.52, 1), density: 4e-5 + 8e-5 * i, layerH: 3000 })
      sky(0.25 * i)
      break
    case 'snow':
      precipitation('snow', i)
      atmos({ color: new Color(0.78, 0.82, 0.86, 1), density: 4e-5 + 9e-5 * i, layerH: 3000 })
      sky(0.1)
      break
    case 'fog':
      atmos({ color: new Color(0.7, 0.74, 0.76, 1), density: 1.2e-4 + 3e-4 * i, layerH: 350 })
      break
    case 'smog':
      atmos({ color: new Color(0.55, 0.47, 0.37, 1), density: 1e-4 + 2.6e-4 * i, layerH: 260, darken: 0.12 * i })
      sky(0.2 * i)
      break
    case 'storm':
      precipitation('rain', Math.max(0.8, i))
      atmos({ color: new Color(0.2, 0.23, 0.27, 1), density: 1.2e-4, layerH: 4000, darken: 0.32 })
      sky(0.85)
      lightning()
      break
    case 'tornado':
      atmos({ color: new Color(0.36, 0.36, 0.34, 1), density: 9e-5, layerH: 3000, darken: 0.25 })
      sky(0.7)
      tornado(i)
      break
    default:
      break
  }
  return current
}
