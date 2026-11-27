/** Owner: UI. User-flow actions shared by buttons, coach-marks and the autopilot. */
import { useApp, dispatchScene, type Screen } from '@/store/app'
import { getProblem, getSolution } from './data'
import { useUI } from './uiStore'

let timers: ReturnType<typeof setTimeout>[] = []
const later = (ms: number, f: () => void) => timers.push(setTimeout(f, ms))
export const cancelFlight = () => {
  timers.forEach(clearTimeout)
  timers = []
}

/** Open directly on the city. The guided tour uses the cinematic entrance. */
export function openCity(cinematic = false) {
  const s = useApp.getState()
  cancelFlight()
  s.setCameraStage(cinematic ? 'globe' : 'city')
  s.setScreen('city')
  if (!cinematic) return
  dispatchScene([{ type: 'flyTo', target: 'kazakhstan', duration: 2.4 }])
  later(2500, () => {
    useApp.getState().setCameraStage('kazakhstan')
    dispatchScene([{ type: 'flyTo', target: 'oskemen', duration: 2.8 }])
  })
  later(5400, () => useApp.getState().setCameraStage('city'))
}

export function goScreen(screen: Screen) {
  const s = useApp.getState()
  if (screen === s.screen) return
  if (screen === 'city' && s.screen === 'intro') return openCity()
  s.setScreen(screen)
  if (screen === 'city' && s.cameraStage !== 'city') {
    s.setCameraStage('city')
    dispatchScene([{ type: 'flyTo', target: 'oskemen', duration: 1.6 }])
  }
}

export async function openProblem(slug: string) {
  cancelFlight()
  const s = useApp.getState()
  if (s.screen !== 'city') s.setScreen('city')
  if (s.cameraStage !== 'city') s.setCameraStage('city')
  s.selectProblem(slug)
  useUI.getState().setSheetTab('overview')
  useUI.getState().setSmetaOpen(false)
  try {
    const d = await getProblem(slug)
    if (useApp.getState().selectedProblem !== slug) return
    dispatchScene([{ type: 'clearScenario' }, { type: 'focusProblem', slug }, ...(d.scene ?? [])])
  } catch {
    dispatchScene([{ type: 'focusProblem', slug }])
  }
}

export function closeProblem() {
  useApp.getState().selectProblem(null)
  useUI.getState().setSmetaOpen(false)
  dispatchScene([{ type: 'clearScenario' }])
}

export async function buildSolution(id: string) {
  const s = useApp.getState()
  s.selectSolution(id)
  useUI.getState().setSmetaOpen(true)
  try {
    const d = await getSolution(id)
    if (useApp.getState().selectedSolution !== id) return
    dispatchScene(d.scene ?? [])
  } catch {
    /* smeta overlay shows its own empty state */
  }
}

export function closeSmeta() {
  useUI.getState().setSmetaOpen(false)
}
