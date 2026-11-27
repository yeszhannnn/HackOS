/** Owner: 3D/VFX. Full-screen Cesium digital twin. Listens to the scene bus (useApp.sceneQueue). */
import { useEffect, useRef } from 'react'
import { Cartographic, CesiumWidget, ScreenSpaceEventHandler, ScreenSpaceEventType } from 'cesium'
import { useApp, dispatchScene } from '@/store/app'
import { useUI } from '@/ui/uiStore'
import { core } from './core'
import { baseImagery, cityImagery, configureViewer, loadTerrain, previewImagery } from './setup'
import { OSKEMEN, SHOTS } from './geo'
import { cityTerrain, groundHeight } from './ground'
import { loadCityDetail, loadCityPreview } from './cityAssets'
import { applyShot, markUserInput, startSpin, flyTo } from './camera'
import { loadBuildings, growBuildings, setBuildingsVisible, buildings } from './layers/buildings'
import { setMarkers, setHover, setSelected, setMarkersVisible } from './layers/markers'
import { showRegions } from './layers/regions'
import { startExecutor, setTimeOfDay, updateNight, clearScenario, syncMapMode } from './executor'
import { Overlay, setSplit } from './overlay'
import './map.css'

function boot(viewer: CesiumWidget) {
  core.attach(viewer)
  configureViewer(viewer)
  viewer.imageryLayers.add(cityImagery())
  const cam = viewer.scene.camera
  const initialStage = useApp.getState().cameraStage
  applyShot(SHOTS[initialStage === 'city' ? 'oskemen' : initialStage])
  if (initialStage === 'globe') startSpin()
  updateNight()
  const cleanups: (() => void)[] = []

  const showCity = () => {
    if (viewer.isDestroyed() || !viewer.useDefaultRenderLoop) return
    cleanups.push(startExecutor())
    viewer.scene.globe.maximumScreenSpaceError = 2
    viewer.imageryLayers.add(baseImagery())
    updateNight()
    useApp.getState().setCitySceneStatus('ready')
    void loadCityDetail()
      .then((footprints) => loadBuildings(viewer, footprints))
      .catch((error) => console.warn('[map] detailed buildings unavailable', error))
  }

  const center = Cartographic.fromDegrees(OSKEMEN.lon, OSKEMEN.lat)
  const waitForCity = (hasPreview: boolean) => {
    const afterRender = viewer.scene.postRender.addEventListener(() => {
      const height = viewer.scene.globe.getHeight(center) ?? 0
      if (hasPreview && (!buildings.prims[0]?.ready || height <= 0)) return
      afterRender()
      showCity()
    })
    cleanups.push(afterRender)
    core.request()
  }
  void loadCityPreview().then(async ({ elevation, footprints }) => {
    if (viewer.isDestroyed()) return
    viewer.terrainProvider = cityTerrain(elevation)
    setMarkers(useApp.getState().problems)
    await loadBuildings(viewer, footprints, true)
    if (!viewer.isDestroyed()) waitForCity(buildings.prims.length > 0)
  }).catch(async (error) => {
    if (viewer.isDestroyed()) return
    console.warn('[map] local city preview unavailable', error)
    await loadTerrain(viewer)
    if (!viewer.isDestroyed()) waitForCity(false)
  })
  cleanups.push(viewer.scene.renderError.addEventListener(() => useApp.getState().setCitySceneStatus('failed')))

  // store → layers
  const applyScreen = (screen: string) => {
    viewer.useDefaultRenderLoop = screen === 'city'
    if (viewer.useDefaultRenderLoop) core.request()
  }
  applyScreen(useApp.getState().screen)
  cleanups.push(
    useApp.subscribe((s, p) => {
      if (s.problems !== p.problems) setMarkers(s.problems)
      if (s.selectedProblem !== p.selectedProblem) setSelected(s.selectedProblem)
      if (s.screen !== p.screen) applyScreen(s.screen)
      if (s.cameraStage !== p.cameraStage || s.screen !== p.screen || s.citySceneStatus !== p.citySceneStatus) syncMapMode()
    }),
    useUI.subscribe((s, p) => {
      if (s.autopilot.running !== p.autopilot.running) syncMapMode()
    }),
  )
  setMarkers(useApp.getState().problems)
  setSelected(useApp.getState().selectedProblem)

  // altitude-driven layers: regions choropleth from high up, city detail when low
  let high: boolean | null = null
  let low: boolean | null = null
  let buildingsVisible: boolean | null = null
  cleanups.push(
    viewer.scene.preUpdate.addEventListener(() => {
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
      }
      const showBuildings = isLow && viewer.scene.globe.show
      if (showBuildings === buildingsVisible) return
      buildingsVisible = showBuildings
      setBuildingsVisible(showBuildings)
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
    if (!low) return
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
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!container.current) return
    let viewer: CesiumWidget
    try {
      viewer = new CesiumWidget(container.current, {
        baseLayer: previewImagery(),
        skyBox: false,
        requestRenderMode: true,
        maximumRenderTimeChange: Infinity,
        msaaSamples: 1,
        shadows: false,
        showRenderLoopErrors: false,
      })
    } catch (error) {
      console.warn('[map] WebGL unavailable', error)
      useApp.getState().setCitySceneStatus('failed')
      return
    }
    const teardown = boot(viewer)
    return () => {
      teardown()
      core.detach()
      if (!viewer.isDestroyed()) viewer.destroy()
    }
  }, [])

  return (
    <div className="qala-map absolute inset-0 bg-paper">
      <div className="absolute inset-0" ref={container} />
      <Overlay />
    </div>
  )
}
