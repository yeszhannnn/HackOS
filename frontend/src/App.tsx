/** Owner: UI/UX. App shell: intro → city / datalab / decisions screens. The Cesium map is ALWAYS mounted. */
import { useEffect, useRef } from 'react'
import { AnimatePresence, MotionConfig } from 'motion/react'
import CityMap from '@/map/CityMap'
import { useApp } from '@/store/app'
import Intro from '@/ui/intro/Intro'
import TopBar from '@/ui/shell/TopBar'
import ChatDock, { CHAT_W } from '@/ui/shell/ChatDock'
import AutopilotPill from '@/ui/shell/AutopilotPill'
import Coachmarks from '@/ui/shell/Coachmarks'
import { EDGE } from '@/ui/shell/layout'
import ProblemRail, { RAIL_W } from '@/ui/city/ProblemRail'
import Legend from '@/ui/city/Legend'
import ProblemSheet, { SHEET_W } from '@/ui/problem/ProblemSheet'
import SmetaOverlay from '@/ui/solution/SmetaOverlay'
import DataLab from '@/ui/datalab/DataLab'
import Decisions from '@/ui/decisions/Decisions'
import ReportView from '@/ui/report/ReportView'
import { useProblems, isMock } from '@/ui/data'
import { useUI } from '@/ui/uiStore'

if (import.meta.env.DEV && typeof window !== 'undefined') {
  // dev-only handle for Playwright checks
  ;(window as unknown as Record<string, unknown>).__qala = { useApp, useUI }
}

export default function App() {
  const screen = useApp((s) => s.screen)
  const selected = useApp((s) => s.selectedProblem)
  const chatOpen = useApp((s) => s.chatOpen)
  const smeta = useUI((s) => s.smetaOpen)
  const touring = useUI((s) => s.autopilot.running)
  const problems = useProblems()

  // keep the store's problem list in sync (the map and the agent read it from there)
  useEffect(() => {
    if (problems.data) useApp.getState().setProblems(problems.data)
  }, [problems.data])

  // chat: open on the city, tucked away on the full-screen screens
  useEffect(() => {
    if (screen === 'datalab' || screen === 'decisions') useApp.getState().setChatOpen(false)
    if (screen === 'city' && !useApp.getState().selectedProblem) useApp.getState().setChatOpen(true)
  }, [screen])

  // the map is the hero: while a problem sheet is open the chat folds into a compact button,
  // and comes back when the sheet closes (if it was open before)
  const chatWasOpen = useRef(false)
  useEffect(() => {
    const s = useApp.getState()
    if (selected) {
      chatWasOpen.current = chatWasOpen.current || s.chatOpen
      s.setChatOpen(false)
    } else {
      if (chatWasOpen.current && s.screen === 'city') s.setChatOpen(true)
      chatWasOpen.current = false
    }
  }, [selected])

  // restore A+ preference
  useEffect(() => {
    const v = Number(localStorage.getItem('qala.textScale'))
    if (v) useApp.getState().setTextScale(v)
    return useApp.subscribe((s, prev) => {
      if (s.textScale !== prev.textScale) localStorage.setItem('qala.textScale', String(s.textScale))
    })
  }, [])

  const onCity = screen === 'city'
  const leftW = chatOpen ? CHAT_W + EDGE * 2 : 0
  const rightW = onCity ? (selected ? SHEET_W : RAIL_W) + EDGE * 2 : 0

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative h-full w-full overflow-hidden bg-paper">
        {/* 3D city — never unmounted (Cesium must survive) */}
        <div className="absolute inset-0" aria-hidden={!onCity}>
          <CityMap />
        </div>

        <AnimatePresence>{screen === 'intro' && <Intro key="intro" />}</AnimatePresence>

        {screen !== 'intro' && (
          <div className="pointer-events-none absolute inset-0 z-10">
            <AnimatePresence initial={false}>
              {onCity && !selected && <ProblemRail key="rail" />}
              {onCity && selected && <ProblemSheet key={`sheet-${selected}`} slug={selected} />}
            </AnimatePresence>
            <AnimatePresence>
              {onCity && !smeta && !touring && <Legend key="legend" offsetLeft={leftW} offsetRight={rightW} />}
            </AnimatePresence>

            <AnimatePresence>
              {screen === 'datalab' && <DataLab key="datalab" />}
              {screen === 'decisions' && <Decisions key="decisions" />}
            </AnimatePresence>

            <AnimatePresence>{onCity && smeta && <SmetaOverlay key="smeta" />}</AnimatePresence>

            <ChatDock />
            <TopBar />
            <AutopilotPill />
          </div>
        )}

        <Coachmarks />
        <ReportView />

        {isMock && (
          <div className="pointer-events-none fixed bottom-1 right-2 z-[80] text-caption text-ink-45">DEV · ?mock=1 · демо-данные</div>
        )}
      </div>
    </MotionConfig>
  )
}
