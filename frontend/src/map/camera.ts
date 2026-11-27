/** Owner: 3D/VFX. Cinematic camera: shot interpolation (no stop-and-go), globe spin, idle orbit. */
import {
  Cartesian2,
  Cartesian3,
  Cartographic,
  HeadingPitchRange,
  Math as CMath,
  Matrix4,
  Ellipsoid,
} from 'cesium'
import type { FlyTarget } from '@/types/contracts'
import { core } from './core'
import { SHOTS, type Shot, easeInOut } from './geo'
import { groundHeight } from './ground'

let cancelFlight: (() => void) | null = null
let mode: 'idle' | 'spin' | 'orbit' | 'flying' = 'idle'
let orbitShot: Shot | null = null
let lastInput = 0
const RESUME_AFTER = 45 // s of no input before the idle orbit resumes

export function markUserInput() {
  lastInput = core.t
  if (cancelFlight && mode === 'flying') {
    cancelFlight()
    cancelFlight = null
    mode = 'idle'
  }
}

function shotTargetHeight(s: Shot) {
  if (s.h !== undefined) return s.h
  return s.range < 200000 ? groundHeight(s.lon, s.lat) : 0
}

export function applyShot(s: Shot) {
  const cam = core.scene.camera
  const target = Cartesian3.fromDegrees(s.lon, s.lat, shotTargetHeight(s))
  cam.lookAt(target, new HeadingPitchRange(CMath.toRadians(s.heading), CMath.toRadians(s.pitch), s.range))
  cam.lookAtTransform(Matrix4.IDENTITY)
}

/** Describe the current camera as a Shot (target = what's in the centre of the screen). */
export function currentShot(): Shot {
  const scene = core.scene
  const cam = scene.camera
  const c = cam.positionCartographic
  const heading = CMath.toDegrees(cam.heading)
  const pitch = CMath.toDegrees(cam.pitch)
  const canvas = scene.canvas
  const hit = pitch < -12 ? cam.pickEllipsoid(new Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2), Ellipsoid.WGS84) : undefined
  if (hit) {
    const t = Cartographic.fromCartesian(hit)
    return {
      lon: CMath.toDegrees(t.longitude),
      lat: CMath.toDegrees(t.latitude),
      h: 0,
      heading,
      pitch,
      range: Cartesian3.distance(hit, cam.positionWC),
    }
  }
  return { lon: CMath.toDegrees(c.longitude), lat: CMath.toDegrees(c.latitude), h: 0, heading, pitch: -90, range: Math.max(c.height, 1000) }
}

const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t
  const t3 = t2 * t
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
}

/** Fly through a list of shots along a smooth Catmull-Rom path in shot-space (log range). */
export function flyPath(keys: Shot[], duration: number): Promise<void> {
  cancelFlight?.()
  const start = currentShot()
  const all = [start, ...keys]
  // unwrap headings so we always turn the short way
  const heads = [all[0].heading]
  for (let i = 1; i < all.length; i++) heads.push(heads[i - 1] + wrap180(all[i].heading - heads[i - 1]))
  const P = all.map((s, i) => [s.lon, s.lat, Math.log(s.range), heads[i], s.pitch, shotTargetHeight(s)])
  const n = P.length - 1
  mode = 'flying'
  return new Promise((resolve) => {
    let done = false
    const stop = core.tween(duration, (k) => {
      const e = easeInOut(k) * n
      const i = Math.min(n - 1, Math.floor(e))
      const t = e - i
      const v = P[0].map((_, d) =>
        catmull(P[Math.max(0, i - 1)][d], P[i][d], P[i + 1][d], P[Math.min(n, i + 2)][d], t),
      )
      applyShot({ lon: v[0], lat: v[1], range: Math.exp(v[2]), heading: v[3], pitch: Math.max(-90, Math.min(-5, v[4])), h: v[5] })
    }, () => {
      done = true
      cancelFlight = null
      mode = 'idle'
      resolve()
    })
    cancelFlight = () => {
      stop()
      if (!done) resolve()
    }
  })
}

export function resolveTarget(target: FlyTarget, o: { heading?: number; pitch?: number; range?: number } = {}): Shot {
  let s: Shot
  if (typeof target === 'string') s = { ...(SHOTS[target] ?? SHOTS.oskemen) }
  else s = { lon: target.lon, lat: target.lat, heading: -25, pitch: -40, range: target.height ? Math.max(800, target.height * 2.2) : 3500 }
  if (o.heading !== undefined) s.heading = o.heading
  if (o.pitch !== undefined) s.pitch = o.pitch
  if (o.range !== undefined) s.range = o.range
  return s
}

/** Main camera command. City-scale targets coming from far away get the multi-stage cinematic swoop. */
export async function flyTo(target: FlyTarget, o: { duration?: number; heading?: number; pitch?: number; range?: number } = {}) {
  stopIdle()
  const dest = resolveTarget(target, o)
  const from = currentShot()
  const far = from.range > 400000
  let p: Promise<void>
  if (target === 'globe') {
    p = flyPath([dest], o.duration ?? 3.5)
  } else if (dest.range < 100000 && far) {
    // over Kazakhstan → toward the Altai → swoop into the basin at ~40°
    p = flyPath(
      [
        { lon: 78.5, lat: 47.6, heading: 20, pitch: -70, range: 1.5e6 },
        { lon: 82.75, lat: 49.55, heading: -10, pitch: -38, range: 110000 },
        dest,
      ],
      Math.max(o.duration ?? 0, 5.5),
    )
  } else {
    const d = o.duration ?? Math.min(4.5, 1.8 + Math.abs(Math.log(dest.range / from.range)) * 0.35)
    p = flyPath([dest], d)
  }
  await p
  if (dest.range < 100000) startOrbit(dest)
  else if (target === 'globe') startSpin()
}

// ───────────────────────── idle motion
let idleStop: (() => void) | null = null
function stopIdle() {
  idleStop?.()
  idleStop = null
  mode = mode === 'flying' ? mode : 'idle'
}

export function startSpin() {
  stopIdle()
  mode = 'spin'
  let speed = 0
  idleStop = core.tick((dt) => {
    if (core.t - lastInput < 6) {
      speed = 0
      return
    }
    speed = Math.min(1, speed + dt * 0.4)
    core.scene.camera.rotate(Cartesian3.UNIT_Z, -0.045 * dt * speed)
  })
}

export function startOrbit(shot: Shot) {
  stopIdle()
  mode = 'orbit'
  orbitShot = { ...shot }
  let speed = 0
  let resumed = false
  idleStop = core.tick((dt) => {
    if (!orbitShot) return false
    if (core.t - lastInput < RESUME_AFTER && lastInput > 0) {
      speed = 0
      resumed = false
      return
    }
    if (!resumed && lastInput > 0) {
      // user moved the camera: orbit around whatever is in the middle now
      orbitShot = currentShot()
      if (orbitShot.range > 60000) return
      orbitShot.h = groundHeight(orbitShot.lon, orbitShot.lat)
      resumed = true
    }
    speed = Math.min(1, speed + dt * 0.25)
    orbitShot.heading += dt * 0.9 * speed // ~1°/s: slow drift
    applyShot(orbitShot)
  })
}

export function cameraMode() {
  return mode
}
