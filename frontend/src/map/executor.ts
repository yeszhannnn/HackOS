/** Owner: 3D/VFX. Scene executor: drains useApp.sceneQueue in order and applies every SceneAction. */
import { JulianDate } from 'cesium'
import type { SceneAction } from '@/types/contracts'
import { useApp } from '@/store/app'
import { useUI } from '@/ui/uiStore'
import { core } from './core'
import { flyTo } from './camera'
import { hourToJulian, currentLocalHour, setImageryBrightness, setPhotorealMode } from './setup'
import { setWeather, clearWeather } from './fx/weather'
import { setPlume, clearPlume, setInversion, clearInversion, setFlood, clearFlood } from './fx/env'
import { build, clearBuilds } from './fx/construct'
import { route, highlight, callout, heatmap, clearAnnotations, clearHeatmaps, focusZone } from './fx/annotate'
import { clearOverlay } from './overlay'
import { setBuildingsNight } from './layers/buildings'
import { setSelected } from './layers/markers'

let busy = false
const done = new Set<number>()

export function setTimeOfDay(hour: number, seconds = 2.5) {
  const from = currentLocalHour()
  let to = hour
  if (to - from > 12) to -= 24
  if (from - to > 12) to += 24
  core.tween(seconds, (k) => {
    const e = k * k * (3 - 2 * k)
    const h = from + (to - from) * e
    core.viewer.clock.currentTime = hourToJulian(h)
    updateNight()
  })
}
export function updateNight() {
  const h = currentLocalHour()
  // dusk 18–20.5, dawn 4.5–6.5 (late-summer day)
  const n = h >= 12 ? Math.min(1, Math.max(0, (h - 18) / 2.5)) : Math.min(1, Math.max(0, (6.5 - h) / 2))
  setBuildingsNight(n)
  // the ground dims with the buildings so night reads as one coherent scene
  setImageryBrightness(1 - 0.62 * n)
}

/**
 * Photoreal Google tiles look like the real world but cannot carry our draped analytics
 * (plume raster, flood water, zones). For analytic actions we switch to "analysis mode":
 * terrain + satellite + data-driven extruded buildings; clearScenario returns to photoreal.
 */
const ANALYTIC = new Set(['flood', 'plume', 'inversion', 'heatmap', 'build', 'route', 'highlight'])
let analysisMode = false

export function syncMapMode() {
  const { screen, cameraStage, citySceneStatus } = useApp.getState()
  const touring = useUI.getState().autopilot.running
  setPhotorealMode(core.viewer, screen === 'city' && cameraStage === 'city' && citySceneStatus === 'ready' && !touring && !analysisMode)
}

export function setAnalysisMode(on: boolean) {
  analysisMode = on
  syncMapMode()
}

export function clearScenario() {
  setAnalysisMode(false)
  clearBuilds()
  // the selected problem's zone belongs to the selection, not to the scenario: keep it
  clearAnnotations(['route', 'highlight'])
  clearHeatmaps()
  clearWeather()
  clearFlood()
  clearPlume()
  clearInversion()
  clearOverlay(['scenario', 'highlight', 'fx'])
}

async function apply(a: SceneAction): Promise<number> {
  if (ANALYTIC.has(a.type) && !(a.type === 'plume' && !a.enabled)) setAnalysisMode(true)
  switch (a.type) {
    case 'flyTo': {
      const p = flyTo(a.target, a)
      // let following actions start while the camera is still gliding in
      await Promise.race([p, core.wait((a.duration ?? 3) * 600)])
      return 0
    }
    case 'weather':
      if (a.kind === 'clear') clearWeather()
      else setWeather(a.kind, a.intensity ?? 0.7)
      return 0
    case 'flood':
      await setFlood(a.level_m)
      return 300
    case 'plume':
      await setPlume(a)
      return 200
    case 'inversion':
      setInversion(a.enabled, a.height_m ?? 250)
      return 300
    case 'build':
      build(a)
      return 450
    case 'route':
      route(a)
      return 250
    case 'highlight':
      highlight(a)
      return 150
    case 'heatmap':
      if (a.layer === 'pm25') await setPlume({ enabled: a.enabled })
      else heatmap(a.layer, a.enabled)
      return 0
    case 'callout':
      callout(a)
      return 200
    case 'timeOfDay':
      setTimeOfDay(a.hour)
      return 0
    case 'focusProblem': {
      const p = useApp.getState().problems.find((x) => x.slug === a.slug)
      setSelected(a.slug)
      if (!p) return 0
      focusZone(a.slug)
      const fp = flyTo({ lon: p.location.lon, lat: p.location.lat }, { range: 5200, pitch: -38, heading: -20 })
      await Promise.race([fp, core.wait(1800)])
      return 0
    }
    case 'clearScenario':
      clearScenario()
      return 0
    case 'reset':
      clearScenario()
      clearAnnotations()
      clearOverlay(['focus'])
      setSelected(null)
      setTimeOfDay(15.5, 1.5)
      void flyTo('oskemen')
      return 0
    default:
      return 0
  }
}

async function drain() {
  if (busy) return
  busy = true
  try {
    for (;;) {
      const item = useApp.getState().sceneQueue.find((q) => !done.has(q.id))
      if (!item || !core.alive) break
      done.add(item.id)
      for (const a of item.actions) {
        try {
          const pause = await apply(a)
          if (pause) await core.wait(pause)
        } catch (e) {
          console.error('[map] scene action failed', a, e)
        }
      }
      useApp.getState().consumeScene(item.id)
      done.delete(item.id)
    }
  } finally {
    busy = false
  }
}

export function startExecutor() {
  void drain()
  const unsub = useApp.subscribe((s, prev) => {
    if (s.sceneQueue !== prev.sceneQueue && s.sceneQueue.some((q) => !done.has(q.id))) void drain()
    if (s.selectedProblem !== prev.selectedProblem) {
      setSelected(s.selectedProblem)
      focusZone(s.selectedProblem)
    }
  })
  return unsub
}

export { JulianDate }
