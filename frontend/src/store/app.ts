import { create } from 'zustand'
import type { ProblemCard, SceneAction } from '@/types/contracts'

/**
 * Global app state + the "scene bus".
 * Anyone (UI, AI agent, autopilot) calls `dispatchScene([...])`;
 * the map (src/map) subscribes to `sceneQueue` and executes actions in order.
 */
export type Screen = 'intro' | 'city' | 'datalab' | 'decisions'
export type CameraStage = 'globe' | 'kazakhstan' | 'city'
type CitySceneStatus = 'loading' | 'ready' | 'failed'

interface AppState {
  screen: Screen
  mapOpened: boolean
  citySceneStatus: CitySceneStatus
  setCitySceneStatus: (status: CitySceneStatus) => void
  setScreen: (s: Screen) => void

  cameraStage: CameraStage
  setCameraStage: (s: CameraStage) => void

  problems: ProblemCard[]
  setProblems: (p: ProblemCard[]) => void

  selectedProblem: string | null // slug
  selectProblem: (slug: string | null) => void

  selectedSolution: string | null // solution id
  selectSolution: (id: string | null) => void

  sceneQueue: { id: number; actions: SceneAction[] }[]
  dispatchScene: (actions: SceneAction[]) => void
  consumeScene: (id: number) => void

  chatOpen: boolean
  setChatOpen: (v: boolean) => void

  textScale: number // 1 | 1.15 | 1.3 — "А+" for elderly users
  setTextScale: (v: number) => void

  lang: 'ru' | 'kk'
  setLang: (l: 'ru' | 'kk') => void
}

let seq = 0

export const useApp = create<AppState>((set) => ({
  screen: 'intro',
  mapOpened: false,
  citySceneStatus: 'loading',
  setCitySceneStatus: (citySceneStatus) => set({ citySceneStatus }),
  setScreen: (screen) => set((s) => ({ screen, mapOpened: s.mapOpened || screen === 'city' })),

  cameraStage: 'globe',
  setCameraStage: (cameraStage) => set({ cameraStage }),

  problems: [],
  setProblems: (problems) => set({ problems }),

  selectedProblem: null,
  selectProblem: (selectedProblem) => set({ selectedProblem, selectedSolution: null }),

  selectedSolution: null,
  selectSolution: (selectedSolution) => set({ selectedSolution }),

  sceneQueue: [],
  dispatchScene: (actions) => set((s) => ({ sceneQueue: [...s.sceneQueue, { id: ++seq, actions }] })),
  consumeScene: (id) => set((s) => ({ sceneQueue: s.sceneQueue.filter((q) => q.id !== id) })),

  chatOpen: true,
  setChatOpen: (chatOpen) => set({ chatOpen }),

  textScale: 1,
  setTextScale: (textScale) => {
    document.documentElement.style.setProperty('--qala-text-scale', String(textScale))
    set({ textScale })
  },

  lang: 'ru',
  setLang: (lang) => set({ lang }),
}))

export const dispatchScene = (actions: SceneAction[]) => useApp.getState().dispatchScene(actions)
