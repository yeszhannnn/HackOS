/** Owner: 3D/VFX. Full-screen Cesium digital twin. Listens to the scene bus (useApp.sceneQueue). */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Viewer, type CesiumComponentRef } from 'resium'
import { ScreenSpaceEventHandler, ScreenSpaceEventType, type Viewer as CViewer } from 'cesium'
import { useApp, dispatchScene } from '@/store/app'
import { core } from './core'
import { baseImagery, configureViewer, loadTerrain, previewImagery } from './setup'
import { SHOTS } from './geo'
import { groundHeight } from './ground'
import { applyShot, markUserInput, startSpin, flyTo } from './camera'
import { loadBuildings, growBuildings, setBuildingsVisible, buildings } from './layers/buildings'
import { setMarkers, setHover, setSelected, setMarkersVisible } from './layers/markers'
import { showRegions } from './layers/regions'
import { startExecutor, setTimeOfDay, updateNight, clearScenario, syncMapMode } from './executor'
import { Overlay, setSplit } from './overlay'
import './map.css'

function boot(viewer: CViewer) {
  core.attach(viewer)
  configureViewer(viewer)
  viewer.imageryLayers.add(baseImagery())
  const cam = viewer.scene.camera
  const initialStage = useApp.getState().cameraStage
  applyShot(SHOTS[initialStage === 'city' ? 'oskemen' : initialStage])
  if (initialStage === 'globe') startSpin()
  updateNight()
  const cleanups: (() => void)[] = []

  // The first frame uses the local basemap. Start heavy layers afterwards.
  const firstFrame = viewer.scene.postRender.addEventListener(() => {
    firstFrame()
    const detailTimer = window.setTimeout(() => {
      if (viewer.isDestroyed()) return
      const terrain = loadTerrain(viewer)
      void terrain.then(() => {
        if (!viewer.isDestroyed()) setMarkers(useApp.getState().problems)
      })
      void loadBuildings(viewer, terrain).then(() => {
        if (!viewer.isDestroyed()) updateNight()
      })
      syncMapMode()
    }, 0)
    cleanups.push(() => clearTimeout(detailTimer))
  })
  cleanups.push(firstFrame, startExecutor())

  // store → layers
  const applyScreen = (screen: string) => {
    viewer.useDefaultRenderLoop = screen === 'city'
    if (viewer.useDefaultRenderLoop) core.request()
  }
  applyScreen(useApp.getState().screen)
  cleanups.push(
    useApp.subscribe((s, p) => {
      if (s.problems !== p.problems) setMarkers(s.problems)
      if (s.screen !== p.screen) applyScreen(s.screen)
      if (s.cameraStage !== p.cameraStage || s.screen !== p.screen) syncMapMode()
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
  const [baseLayer] = useState(previewImagery)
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
