/** Owner: UI/UX. App shell: intro → city / datalab / decisions screens. */
import CityMap from '@/map/CityMap'
import AgentPanel from '@/agent/AgentPanel'

export default function App() {
  return (
    <div className="relative h-full w-full overflow-hidden">
      <CityMap />
      <aside className="absolute left-4 top-4 bottom-4 w-[400px]">
        <AgentPanel />
      </aside>
    </div>
  )
}
