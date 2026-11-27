/** Owner: UI. View-only state that other agents don't need (sheet tabs, overlays, autopilot, coach-marks). */
import { create } from 'zustand'

export type SheetTab = 'overview' | 'why' | 'solutions'

interface UIState {
  sheetTab: SheetTab
  setSheetTab: (t: SheetTab) => void
  smetaOpen: boolean
  setSmetaOpen: (v: boolean) => void
  accepted: Record<string, boolean> // solution id → accepted
  accept: (id: string) => void
  reportOpen: boolean
  setReportOpen: (v: boolean) => void
  autopilot: { running: boolean; step: number; total: number; label: string; ms: number }
  setAutopilot: (a: Partial<UIState['autopilot']>) => void
  coachStep: number | null
  setCoachStep: (n: number | null) => void
}

export const useUI = create<UIState>((set) => ({
  sheetTab: 'overview',
  setSheetTab: (sheetTab) => set({ sheetTab }),
  smetaOpen: false,
  setSmetaOpen: (smetaOpen) => set({ smetaOpen }),
  accepted: {},
  accept: (id) => set((s) => ({ accepted: { ...s.accepted, [id]: true } })),
  reportOpen: false,
  setReportOpen: (reportOpen) => set({ reportOpen }),
  autopilot: { running: false, step: 0, total: 0, label: '', ms: 0 },
  setAutopilot: (a) => set((s) => ({ autopilot: { ...s.autopilot, ...a } })),
  coachStep: null,
  setCoachStep: (coachStep) => set({ coachStep }),
}))
