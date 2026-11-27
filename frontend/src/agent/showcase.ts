import { CalendarClock, CloudRain, Factory, Hospital, School, Tornado, Users, BarChart3, type LucideIcon } from 'lucide-react'

export interface ShowcasePrompt {
  prompt: string
  short: string
  icon: LucideIcon
  tone: 'data' | 'danger' | 'success' | 'ai' | 'warning'
}

/** Must stay in sync with backend/app/agent/cache.py SHOWCASE (those prompts have a recorded demo stream). */
export const SHOWCASE: ShowcasePrompt[] = [
  { prompt: 'Что будет, если население вырастет на 500 тысяч?', short: 'Население +500 тыс.', icon: Users, tone: 'data' },
  { prompt: 'Начинается сильный дождь', short: 'Сильный дождь', icon: CloudRain, tone: 'data' },
  { prompt: 'Почему зимой смог?', short: 'Почему зимой смог', icon: Factory, tone: 'danger' },
  { prompt: 'Где строить новую школу?', short: 'Где строить школу', icon: School, tone: 'success' },
  { prompt: 'Что если построить 100 больниц?', short: '100 новых больниц', icon: Hospital, tone: 'success' },
  { prompt: 'Над городом торнадо', short: 'Торнадо', icon: Tornado, tone: 'warning' },
  { prompt: 'Прогноз НМУ на 3 дня', short: 'Прогноз смога', icon: CalendarClock, tone: 'ai' },
  { prompt: 'Сравни регионы по демографии', short: 'Регионы: демография', icon: BarChart3, tone: 'data' },
]
