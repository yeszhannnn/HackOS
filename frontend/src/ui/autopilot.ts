/** Owner: UI. Scripted ~60 s guided tour, driven only by the store + scene bus. */
import { useApp } from '@/store/app'
import { getProblem, getProblems } from './data'
import { buildSolution, goScreen, openProblem } from './flow'
import { useUI } from './uiStore'

let run = 0

const sleep = (ms: number, id: number) =>
  new Promise<void>((res, rej) => {
    const t0 = Date.now()
    const tick = () => {
      if (id !== run) return rej(new Error('stopped'))
      if (Date.now() - t0 >= ms) return res()
      setTimeout(tick, 100)
    }
    tick()
  })

interface Step {
  label: string
  ms: number
  do: () => Promise<void> | void
}

export async function startAutopilot() {
  const id = ++run
  const ui = useUI.getState()
  let slug: string | undefined
  let solId: string | undefined

  const steps: Step[] = [
    {
      label: 'Оскемен на карте',
      ms: 4500,
      do: async () => {
        goScreen('city')
        const deadline = performance.now() + 25000
        while (useApp.getState().citySceneStatus === 'loading' && performance.now() < deadline) {
          await sleep(100, id)
        }
      },
    },
    {
      label: 'Алгоритм нашёл главную проблему',
      ms: 7000,
      do: async () => {
        const ps = await getProblems().catch(() => [])
        slug = [...ps].sort((a, b) => b.severity - a.severity)[0]?.slug
        if (slug) await openProblem(slug)
      },
    },
    { label: 'Почему так происходит', ms: 8000, do: () => useUI.getState().setSheetTab('why') },
    {
      label: 'Сравниваем решения',
      ms: 7000,
      do: async () => {
        useUI.getState().setSheetTab('solutions')
        if (slug) {
          const d = await getProblem(slug).catch(() => null)
          solId = (d?.solutions.find((s) => s.recommended) ?? d?.solutions[0])?.id
        }
      },
    },
    {
      label: 'Строим решение на карте',
      ms: 12000,
      do: async () => {
        if (solId) await buildSolution(solId)
      },
    },
    {
      label: 'Откуда данные — Data Lab',
      ms: 9000,
      do: () => {
        useUI.getState().setSmetaOpen(false)
        goScreen('datalab')
      },
    },
    { label: 'Все решения и бюджет', ms: 7000, do: () => goScreen('decisions') },
    { label: 'Готово — теперь попробуйте сами', ms: 2500, do: () => goScreen('city') },
  ]

  ui.setAutopilot({ running: true, step: 0, total: steps.length, label: steps[0].label, ms: steps[0].ms })
  try {
    for (let i = 0; i < steps.length; i++) {
      if (id !== run) return
      const openingMap = i === 0 && useApp.getState().citySceneStatus === 'loading'
      useUI.getState().setAutopilot({ step: i, label: steps[i].label, ms: openingMap ? 0 : steps[i].ms })
      await steps[i].do()
      if (id !== run) return
      if (openingMap) useUI.getState().setAutopilot({ ms: steps[i].ms })
      await sleep(steps[i].ms, id)
    }
  } catch {
    /* stopped */
  } finally {
    if (id === run) useUI.getState().setAutopilot({ running: false, step: 0, label: '' })
  }
}

export function stopAutopilot() {
  run++
  useUI.getState().setAutopilot({ running: false, step: 0, label: '' })
}
