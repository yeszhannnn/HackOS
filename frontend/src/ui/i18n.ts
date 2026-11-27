/** Owner: UI. Minimal RU / ҚАЗ dictionary for the main labels. */
import { useApp } from '@/store/app'

const dict = {
  city: { ru: 'Город', kk: 'Қала' },
  datalab: { ru: 'Data Lab', kk: 'Data Lab' },
  decisions: { ru: 'Решения', kk: 'Шешімдер' },
  oskemen: { ru: 'Оскемен', kk: 'Өскемен' },
  autopilot: { ru: 'Автопилот', kk: 'Автопилот' },
  stop: { ru: 'Стоп', kk: 'Тоқтату' },
  updated: { ru: 'обновлено', kk: 'жаңартылды' },
  problem: { ru: 'Проблема', kk: 'Мәселе' },
  solution: { ru: 'Решение', kk: 'Шешім' },
  data: { ru: 'Данные', kk: 'Деректер' },
  money: { ru: 'Деньги', kk: 'Қаражат' },
  ai: { ru: 'ИИ', kk: 'ЖИ' },
  problems: { ru: 'Проблемы города', kk: 'Қала мәселелері' },
  foundByAlgo: { ru: 'найдено алгоритмом', kk: 'алгоритм тапты' },
  openCity: { ru: 'Открыть Оскемен', kk: 'Өскеменді ашу' },
  autopilot60: { ru: 'Автопилот за 60 секунд', kk: '60 секундтық автопилот' },
  tagline: { ru: 'Система, которая превращает данные о городе в решения', kk: 'Қала туралы деректерді шешімдерге айналдыратын жүйе' },
  sources: { ru: 'источников', kk: 'дереккөз' },
  rows: { ru: 'строк данных', kk: 'деректер жолы' },
  problemsFound: { ru: 'проблем найдено алгоритмом', kk: 'мәселені алгоритм тапты' },
  why: { ru: 'Почему так?', kk: 'Неге бұлай?' },
  showSolutions: { ru: 'Показать решения', kk: 'Шешімдерді көрсету' },
  buildOnMap: { ru: 'Построить на карте', kk: 'Картада салу' },
  accept: { ru: 'Удерживайте, чтобы принять решение', kk: 'Шешім қабылдау үшін басып тұрыңыз' },
  accepted: { ru: 'Решение принято', kk: 'Шешім қабылданды' },
  report: { ru: 'Скачать отчёт для акимата', kk: 'Әкімдікке есепті жүктеу' },
  close: { ru: 'Закрыть', kk: 'Жабу' },
  back: { ru: 'Назад', kk: 'Артқа' },
  askAi: { ru: 'Спросить ИИ', kk: 'ЖИ-ден сұрау' },
  hideChat: { ru: 'Скрыть чат', kk: 'Чатты жасыру' },
  recommended: { ru: 'Рекомендуем', kk: 'Ұсынамыз' },
  overview: { ru: 'Главное', kk: 'Негізгі' },
  refresh: { ru: 'Обновить данные', kk: 'Деректерді жаңарту' },
  textSize: { ru: 'Размер текста', kk: 'Мәтін өлшемі' },
  retry: { ru: 'Повторить', kk: 'Қайталау' },
  noApi: { ru: 'Сервер данных пока не отвечает', kk: 'Деректер сервері жауап бермейді' },
} as const

export type DictKey = keyof typeof dict

export function useT() {
  const lang = useApp((s) => s.lang)
  return (k: DictKey) => dict[k][lang]
}

export const tr = (k: DictKey, lang: 'ru' | 'kk' = 'ru') => dict[k][lang]
