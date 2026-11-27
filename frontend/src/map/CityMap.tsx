/** Owner: 3D/VFX. Full-screen Cesium digital twin. Listens to the scene bus (useApp.sceneQueue). */
import { useCallback, useEffect, useRef } from 'react'
import { Viewer, type CesiumComponentRef } from 'resium'
import { Cartesian3, ScreenSpaceEventHandler, ScreenSpaceEventType, type Viewer as CViewer } from 'cesium'
import { useApp, dispatchScene } from '@/store/app'
import { core } from './core'
import { baseImagery, configureViewer, applyKeyedProviders, initialTerrain, googleTileset } from './setup'
import { SHOTS } from './geo'
import { groundHeight } from './ground'
import { markUserInput, startSpin, flyTo } from './camera'
import { loadBuildings, growBuildings, setBuildingsVisible, buildings } from './layers/buildings'
import { setMarkers, setHover, setSelected, setMarkersVisible } from './layers/markers'
import { showRegions } from './layers/regions'
import { startExecutor, setTimeOfDay, updateNight, clearScenario } from './executor'
import { Overlay, setSplit } from './overlay'
import './map.css'

const baseLayer = baseImagery()
const terrain = initialTerrain()

function boot(viewer: CViewer) {
  core.attach(viewer)
  configureViewer(viewer)
  const cam = viewer.scene.camera
  cam.setView({ destination: Cartesian3.fromDegrees(SHOTS.globe.lon, SHOTS.globe.lat, SHOTS.globe.range) })
  startSpin()
  updateNight()
  const cleanups: (() => void)[] = []

  // ground heights → buildings + markers
  void applyKeyedProviders(viewer).then(() => {
    if (!core.alive) return
    setMarkers(useApp.getState().problems)
    void loadBuildings(() => {
      if (useApp.getState().cameraStage === 'city') growBuildings()
    })
  })
  cleanups.push(startExecutor())

  // store → layers
  let prevStage = useApp.getState().cameraStage
  const applyStage = (stage: string) => {
    const city = stage === 'city'
    if (googleTileset) {
      googleTileset.show = city
      viewer.scene.globe.show = !city
      setBuildingsVisible(!city) // photoreal mesh already contains buildings
    }
    if (city && prevStage !== 'city') growBuildings()
    prevStage = stage as typeof prevStage
    core.request()
  }
  const applyScreen = (screen: string) => {
    viewer.useDefaultRenderLoop = screen === 'city'
    if (viewer.useDefaultRenderLoop) core.request()
  }
  applyScreen(useApp.getState().screen)
  cleanups.push(
    useApp.subscribe((s, p) => {
      if (s.problems !== p.problems) setMarkers(s.problems)
      if (s.cameraStage !== p.cameraStage) applyStage(s.cameraStage)
      if (s.screen !== p.screen) applyScreen(s.screen)
    }),
  )
  setSelected(useApp.getState().selectedProblem)

  // altitude-driven layers: regions choropleth from high up, city detail when low
  let high: boolean | null = null
  let low: boolean | null = null
  cleanups.push(
    core.tick(() => {
      const h = cam.positionCartographic.height
      const isHigh = h > 420000 && h < 1.4e7
      if (isHigh !== high) {
        high = isHigh
        void showRegions(isHigh)
      }
      const isLow = h < 250000
      if (isLow !== low) {
        low = isLow
        setMarkersVisible(isLow)
        setBuildingsVisible(isLow && !(googleTileset && googleTileset.show))
      }
    }),
  )

  // picking: click → selectProblem, hover → cursor + node scale
  const handler = new ScreenSpaceEventHandler(viewer.scene.canvas)
  const pickSlug = (pos: { x: number; y: number }) => {
    const hit = viewer.scene.pick(pos as never)
    const id = hit?.id as { kind?: string; slug?: string } | undefined
    return id?.kind === 'problem' ? id.slug ?? null : null
  }
  handler.setInputAction((e: { position: { x: number; y: number } }) => {
    markUserInput()
    const slug = pickSlug(e.position)
    if (slug) useApp.getState().selectProblem(slug)
  }, ScreenSpaceEventType.LEFT_CLICK)
  let lastHover = 0
  handler.setInputAction((e: { endPosition: { x: number; y: number } }) => {
    const now = performance.now()
    if (now - lastHover < 60) return
    lastHover = now
    const slug = pickSlug(e.endPosition)
    setHover(slug)
    viewer.scene.canvas.style.cursor = slug ? 'pointer' : ''
  }, ScreenSpaceEventType.MOUSE_MOVE)
  for (const t of [ScreenSpaceEventType.LEFT_DOWN, ScreenSpaceEventType.RIGHT_DOWN, ScreenSpaceEventType.MIDDLE_DOWN, ScreenSpaceEventType.WHEEL, ScreenSpaceEventType.PINCH_START])
    handler.setInputAction(() => markUserInput(), t)
  cleanups.push(() => handler.destroy())

  if (import.meta.env.DEV) {
    const w = window as unknown as Record<string, unknown>
    w.__qala = Object.assign((w.__qala as object) ?? {}, {
      dispatch: dispatchScene,
      viewer,
      map: { flyTo, setTimeOfDay, clearScenario, setSplit, growBuildings, groundHeight, buildings },
    })
  }
  return () => cleanups.forEach((f) => f())
}

export default function CityMap() {
  const teardown = useRef<(() => void) | null>(null)
  const booted = useRef<CViewer | null>(null)

  const ref = useCallback((r: CesiumComponentRef<CViewer> | null) => {
    const tryBoot = (n = 0) => {
      const v = r?.cesiumElement
      if (!v) {
        if (r && n < 120) requestAnimationFrame(() => tryBoot(n + 1))
        return
      }
      if (booted.current === v) return
      teardown.current?.()
      booted.current = v
      teardown.current = boot(v)
    }
    tryBoot()
  }, [])

  useEffect(
    () => () => {
      teardown.current?.()
      teardown.current = null
      booted.current = null
      core.detach()
    },
    [],
  )

  return (
    <div className="qala-map absolute inset-0 bg-paper">
      <Viewer
        ref={ref}
        full
        baseLayer={baseLayer}
        terrainProvider={terrain}
        baseLayerPicker={false}
        geocoder={false}
        timeline={false}
        animation={false}
        homeButton={false}
        sceneModePicker={false}
        navigationHelpButton={false}
        infoBox={false}
        selectionIndicator={false}
        fullscreenButton={false}
        skyBox={false}
        vrButton={false}
        projectionPicker={false}
        requestRenderMode
        maximumRenderTimeChange={Infinity}
        msaaSamples={1}
        shadows={false}
      />
      <Overlay />
    </div>
  )
}
