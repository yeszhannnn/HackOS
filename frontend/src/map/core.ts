/** Owner: 3D/VFX. Shared runtime: the viewer handle, a frame ticker and the animated-material clock. */
import { Cartesian3, Ellipsoid, type Material, type CesiumWidget } from 'cesium'
import { OSKEMEN } from './geo'

export type Ticker = (dt: number, t: number) => boolean | void

class Core {
  viewer!: CesiumWidget
  /** seconds since start (monotonic, independent of the Cesium clock) */
  t = 0
  private last = performance.now()
  private tickers = new Set<Ticker>()
  private mats = new Set<Material>()
  private holds = 0
  /** Radius of the ellipsoid surface under the city (used by height-based shaders). */
  earthR = Cartesian3.magnitude(Cartesian3.fromDegrees(OSKEMEN.lon, OSKEMEN.lat, 0))
  cityUp = Ellipsoid.WGS84.geodeticSurfaceNormal(Cartesian3.fromDegrees(OSKEMEN.lon, OSKEMEN.lat, 0))

  get scene() {
    return this.viewer.scene
  }
  get alive() {
    return !!this.viewer && !this.viewer.isDestroyed()
  }

  attach(viewer: CesiumWidget) {
    this.viewer = viewer
    this.last = performance.now()
    viewer.scene.preUpdate.addEventListener(this.onPre)
    viewer.scene.postRender.addEventListener(this.onPost)
  }
  detach() {
    if (this.alive) {
      this.viewer.scene.preUpdate.removeEventListener(this.onPre)
      this.viewer.scene.postRender.removeEventListener(this.onPost)
    }
    this.tickers.clear()
    this.mats.clear()
    this.holds = 0
  }

  private onPre = () => {
    const now = performance.now()
    const dt = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    this.t += dt
    for (const m of this.mats) {
      if ((m as unknown as { isDestroyed(): boolean }).isDestroyed?.()) this.mats.delete(m)
      else m.uniforms.time = this.t
    }
    for (const fn of this.tickers) {
      try {
        if (fn(dt, this.t) === false) this.tickers.delete(fn)
      } catch (e) {
        console.error('[map] ticker failed', e)
        this.tickers.delete(fn)
      }
    }
  }
  private onPost = () => {
    if (this.tickers.size || this.mats.size || this.holds > 0) this.viewer.scene.requestRender()
  }

  /** Run fn every frame until it returns false or the returned disposer is called. */
  tick(fn: Ticker) {
    this.tickers.add(fn)
    this.request()
    return () => {
      this.tickers.delete(fn)
    }
  }
  /** Animate t∈[0,1] over `seconds`. */
  tween(seconds: number, fn: (k: number) => void, done?: () => void) {
    let e = 0
    return this.tick((dt) => {
      e += dt
      const k = Math.min(1, e / seconds)
      fn(k)
      if (k >= 1) {
        done?.()
        return false
      }
    })
  }
  wait(ms: number) {
    return new Promise<void>((r) => setTimeout(r, ms))
  }
  animate(m: Material) {
    this.mats.add(m)
    this.request()
    return () => {
      this.mats.delete(m)
    }
  }
  /** Keep rendering continuously while held (e.g. particles, water). */
  hold() {
    this.holds++
    this.request()
    let released = false
    return () => {
      if (!released) {
        released = true
        this.holds--
      }
    }
  }
  request() {
    if (this.alive) this.viewer.scene.requestRender()
  }
}

export const core = new Core()
