/** Owner: UI. User-flow actions shared by buttons, coach-marks and the autopilot. */
import { useApp, dispatchScene, type Screen } from '@/store/app'
import { getProblem, getSolution } from './data'
import { useUI } from './uiStore'

/** Both the city button and the guided tour start at the city view. */
export function openCity() {
  const s = useApp.getState()
  s.setCameraStage('city')
  s.setScreen('city')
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
