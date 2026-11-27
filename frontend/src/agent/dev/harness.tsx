/** Dev-only harness (not part of the build): renders the agent panel alone over a dark backdrop
 *  and logs scene actions dispatched to the map. Open /src/agent/dev/index.html on the vite dev server. */
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@/index.css'
import AgentPanel from '../AgentPanel'
import { useApp } from '@/store/app'

function SceneLog() {
  const queue = useApp((s) => s.sceneQueue)
  const [log, setLog] = useState<string[]>([])
  useEffect(() => {
    if (!queue.length) return
    const q = queue[0]
    setLog((l) => [...l, ...q.actions.map((a) => JSON.stringify(a))].slice(-14))
    useApp.getState().consumeScene(q.id)
  }, [queue])
  return (
    <pre id="scene-log" className="absolute right-4 top-4 w-[460px] whitespace-pre-wrap rounded-xl bg-black/50 p-3 text-[11px] text-cyan-300">
      {'scene bus:\n' + log.join('\n')}
    </pre>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <div className="relative h-full w-full overflow-hidden" style={{ background: 'radial-gradient(circle at 70% 40%, #12303a, #03070a 70%)' }}>
      <aside className="glass absolute left-4 top-4 bottom-4 w-[400px] overflow-hidden">
        <AgentPanel />
      </aside>
      <SceneLog />
    </div>
  </StrictMode>,
)
