import type { ChartSpec, DIReceipt, Metric, SceneAction } from '@/types/contracts'

export type StepStatus = 'active' | 'completed' | 'error'

export interface UIStep {
  id: string
  label: string
  status: StepStatus
  detail?: string
}

export interface UITool {
  id: string
  name: string
  args: Record<string, unknown>
  status: StepStatus
  summary?: string
  startedAt: number
  endedAt?: number
}

export interface UIMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  status: 'streaming' | 'done' | 'error' | 'stopped'
  steps: UIStep[]
  tools: UITool[]
  charts: ChartSpec[]
  metrics: Metric[]
  receipt?: DIReceipt
  scenes: SceneAction[]
  suggestions: string[]
  error?: string
  offline?: boolean
  startedAt: number
  endedAt?: number
}
