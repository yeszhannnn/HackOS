/**
 * Owner: UI. DEV-ONLY demo fixtures, used ONLY when the page is opened with `?mock=1` in `vite dev`.
 * Never imported in production builds (see ui/data.ts — dynamic import behind import.meta.env.DEV).
 * Numbers here are placeholders for layout work, NOT facts.
 */
import type {
  ChartSpec,
  Overview,
  PipelineEvent,
  ProblemCard,
  ProblemDetail,
  SolutionCard,
  SolutionDetail,
  SourceRef,
  SourceStatus,
} from '@/types/contracts'
import type { RadarItem, NmuForecast } from './data'

const now = Date.now()
const iso = (minAgo: number) => new Date(now - minAgo * 60000).toISOString()

const SRC: Record<string, SourceRef> = {
  kazhydromet: { id: 'kazhydromet', name: 'Казгидромет · посты мониторинга', rows: 412_880, period: '2019–2026', url: 'https://www.kazhydromet.kz' },
  stat: { id: 'stat', name: 'Бюро нац. статистики', rows: 58_210, period: '2010–2025', url: 'https://stat.gov.kz' },
  iqair: { id: 'iqair', name: 'AirKaz / IQAir датчики', rows: 1_204_330, period: '2021–2026', url: 'https://airkaz.org' },
  egov: { id: 'egov', name: 'data.egov.kz · открытые данные', rows: 36_118, period: '2015–2025', url: 'https://data.egov.kz' },
  osm: { id: 'osm', name: 'OpenStreetMap · здания и дороги', rows: 182_400, period: '2026', url: 'https://www.openstreetmap.org' },
  era5: { id: 'era5', name: 'ERA5 · метео (ветер, инверсии)', rows: 640_512, period: '2015–2026', url: 'https://cds.climate.copernicus.eu' },
  mchs: { id: 'mchs', name: 'МЧС РК · паводки', rows: 4_320, period: '2010–2025', url: 'https://www.gov.kz/memleket/entities/emer' },
  goszakup: { id: 'goszakup', name: 'Госзакупки · аналоги смет', rows: 2_918, period: '2018–2026', url: 'https://goszakup.gov.kz' },
}

const months = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек']

export const overview: Overview = {
  sources: 14,
  rows: 2_541_708,
  problems: 6,
  last_update: iso(12),
  headline: 'Зимой воздух в Оскемене в 4 раза грязнее нормы ВОЗ',
}

export const problems: ProblemCard[] = [
  {
    slug: 'air-winter-smog',
    title: 'Зимний смог',
    domain: 'ecology',
    severity: 91,
    summary: 'Зимой воздух в городе в 4 раза грязнее нормы ВОЗ — дым от ТЭЦ и печей не уходит из долины.',
    location: { lon: 82.615, lat: 49.965 },
    metrics: [
      { label: 'PM2.5 зимой', value: 61, unit: 'мкг/м³', delta: 0.18, tone: 'danger', source: 'Казгидромет' },
      { label: 'Дней НМУ', value: 47, unit: 'в год', tone: 'warning' },
      { label: 'Жителей в зоне', value: 212_000, unit: 'чел', tone: 'data' },
    ],
    detected_by: 'Problem Radar: z = 3.4 по PM2.5 (зима 2025/26)',
    sources: [SRC.kazhydromet, SRC.iqair, SRC.era5],
  },
  {
    slug: 'flood-ulba',
    title: 'Паводки на Ульбе',
    domain: 'water',
    severity: 74,
    summary: 'Весной Ульба и Иртыш подтапливают 3 района — дамбам больше 40 лет.',
    location: { lon: 82.64, lat: 49.98 },
    metrics: [
      { label: 'Домов в зоне', value: 3_840, unit: 'домов', tone: 'danger' },
      { label: 'Пик воды', value: 2.6, unit: 'м', tone: 'warning' },
    ],
    detected_by: 'Модель затопления DEM + уровни МЧС',
    sources: [SRC.mchs, SRC.osm],
  },
  {
    slug: 'heat-network',
    title: 'Изношенные теплосети',
    domain: 'energy',
    severity: 66,
    summary: 'Две трети труб отопления старше срока службы — каждую зиму аварии.',
    location: { lon: 82.6, lat: 49.95 },
    metrics: [{ label: 'Износ сетей', value: 68, unit: '%', tone: 'warning' }],
    detected_by: 'Аномалии аварий по районам, z = 2.6',
    sources: [SRC.egov, SRC.stat],
  },
  {
    slug: 'schools-overload',
    title: 'Переполненные школы',
    domain: 'education',
    severity: 57,
    summary: 'В новых микрорайонах школы заполнены на 140% — дети учатся в две смены.',
    location: { lon: 82.57, lat: 49.97 },
    metrics: [{ label: 'Загрузка', value: 140, unit: '%', tone: 'warning' }],
    detected_by: 'Сравнение мест и детей по районам',
    sources: [SRC.stat, SRC.egov],
  },
  {
    slug: 'clinics-load',
    title: 'Очереди в поликлиниках',
    domain: 'health',
    severity: 49,
    summary: 'На одного терапевта в левобережье приходится в 1,6 раза больше людей, чем по норме.',
    location: { lon: 82.63, lat: 49.94 },
    metrics: [{ label: 'Жителей на врача', value: 3_200, unit: 'чел', tone: 'warning' }],
    detected_by: 'Нормативы МЗ РК × население районов',
    sources: [SRC.stat],
  },
  {
    slug: 'bridges-traffic',
    title: 'Пробки на мостах',
    domain: 'transport',
    severity: 41,
    summary: 'Утром три моста через Иртыш перегружены — дорога занимает вдвое дольше.',
    location: { lon: 82.61, lat: 49.955 },
    metrics: [{ label: 'Задержка', value: 24, unit: 'мин', tone: 'data' }],
    detected_by: 'Скорости OSM-графа, час пик',
    sources: [SRC.osm],
  },
]

const airSolutions: SolutionCard[] = [
  {
    id: 'sol-gasification',
    problem_slug: 'air-winter-smog',
    title: 'Газифицировать частный сектор',
    summary: 'Перевести 18 тыс. домов с угля на газ — главный источник дыма на уровне дыхания.',
    capex_kzt: 41_500_000_000,
    opex_kzt_year: 1_200_000_000,
    payback_years: 9,
    effect_text: '−38% PM2.5 зимой',
    lenses: { ecology: 88, health: 84, economy: 52, society: 76, risk: 61 },
    recommended: true,
  },
  {
    id: 'sol-tets-filters',
    problem_slug: 'air-winter-smog',
    title: 'Новые фильтры на ТЭЦ',
    summary: 'Электрофильтры и мониторинг выбросов на двух ТЭЦ.',
    capex_kzt: 18_200_000_000,
    payback_years: 14,
    effect_text: '−17% PM2.5 зимой',
    lenses: { ecology: 64, health: 58, economy: 44, society: 50, risk: 78 },
  },
  {
    id: 'sol-greenbelt',
    problem_slug: 'air-winter-smog',
    title: 'Датчики НМУ + зелёный пояс',
    summary: '120 датчиков, предупреждения жителям и 40 га деревьев вдоль промзоны.',
    capex_kzt: 3_900_000_000,
    payback_years: 6,
    effect_text: '−6% PM2.5, предупреждение за 48 ч',
    lenses: { ecology: 46, health: 52, economy: 70, society: 82, risk: 86 },
  },
]

const pmLine: ChartSpec = {
  kind: 'area',
  title: 'PM2.5 по месяцам',
  subtitle: 'Зимой концентрация растёт в 4 раза',
  unit: 'мкг/м³',
  x: months,
  series: [
    { name: '2025', data: [64, 58, 39, 21, 14, 11, 12, 13, 18, 31, 49, 66], tone: 'danger' },
    { name: 'Норма ВОЗ', data: Array(12).fill(15), tone: 'success' },
  ],
  source: 'Казгидромет, 5 постов · 2025',
}

export const problemDetails: Record<string, ProblemDetail> = Object.fromEntries(
  problems.map((p) => {
    const isAir = p.slug === 'air-winter-smog'
    const d: ProblemDetail = {
      ...p,
      why: isAir
        ? {
            name: 'Зимний смог',
            children: [
              {
                name: 'Печное отопление частного сектора',
                share: 0.41,
                evidence: 'Корреляция PM2.5 с температурой воздуха r = −0.71',
                children: [
                  { name: 'Уголь низкого качества', share: 0.26 },
                  { name: 'Нет газа в 18 тыс. домов', share: 0.15 },
                ],
              },
              { name: 'ТЭЦ и котельные', share: 0.27, evidence: 'Шлейф по ветру, модель Гаусса' },
              { name: 'Промышленность', share: 0.19, evidence: 'Выбросы по отчётам предприятий' },
              { name: 'Транспорт', share: 0.13, evidence: 'Пики в час пик' },
            ],
          }
        : { name: p.title, children: [{ name: 'Основная причина', share: 0.6 }, { name: 'Прочее', share: 0.4 }] },
      charts: isAir ? [pmLine] : [{ ...pmLine, title: p.title, subtitle: undefined }],
      receipt: {
        question: `Почему «${p.title.toLowerCase()}»?`,
        data: p.sources,
        pattern: isAir
          ? { text: 'Смог появляется в морозные безветренные дни — дым «запирает» инверсия', stat: 'r = −0.71, p < 0.001' }
          : { text: 'Аномалия по сравнению с городами-аналогами', stat: 'z = 2.6' },
        problem: { text: p.summary, causes: [{ name: 'Печи', share: 0.41 }, { name: 'ТЭЦ', share: 0.27 }, { name: 'Промышленность', share: 0.19 }] },
        solutions: airSolutions.map((s) => ({ title: s.title, cost_kzt: s.capex_kzt, effect: s.effect_text, score: s.lenses.ecology })),
        confidence: { value: isAir ? 0.82 : 0.64, method: 'Бэктест 2019–2025, кросс-валидация', limitations: ['5 постов на весь город', 'Нет данных по частным котельным'] },
      },
      solutions: isAir ? airSolutions : airSolutions.slice(0, 2).map((s, i) => ({ ...s, id: `${s.id}-${p.slug}`, problem_slug: p.slug, title: i ? 'Ремонт и модернизация' : 'Комплексная программа' })),
      scene: [
        { type: 'flyTo', target: { lon: p.location.lon, lat: p.location.lat, height: 4000 }, duration: 2.5 },
        { type: 'highlight', problem_slug: p.slug, tone: 'danger', label: p.title },
        ...(isAir ? [{ type: 'weather' as const, kind: 'smog' as const, intensity: 0.8 }, { type: 'inversion' as const, enabled: true, height_m: 250 }] : []),
      ],
    }
    return [p.slug, d]
  }),
)

function solDetail(s: SolutionCard): SolutionDetail {
  const samples: number[] = []
  for (let i = 0; i < 1200; i++) {
    const u = Math.random() + Math.random() + Math.random() + Math.random() - 2
    samples.push(s.capex_kzt / 1e9 * (1 + u * 0.18))
  }
  const sorted = [...samples].sort((a, b) => a - b)
  return {
    ...s,
    costs: [
      { name: 'Газовые сети', value_kzt: s.capex_kzt * 0.46, analog: 'Газификация Семея, 2022' },
      { name: 'Подключение домов', value_kzt: s.capex_kzt * 0.27, analog: 'Программа «Газ в каждый дом»' },
      { name: 'Котлы для семей', value_kzt: s.capex_kzt * 0.15 },
      { name: 'Проект и экспертиза', value_kzt: s.capex_kzt * 0.05 },
      { name: 'Резерв на риски', value_kzt: s.capex_kzt * 0.07 },
    ],
    timeline: [
      { phase: 'Проект и экспертиза', start_month: 0, months: 6 },
      { phase: 'Магистральные сети', start_month: 4, months: 14 },
      { phase: 'Подключение домов', start_month: 12, months: 18 },
      { phase: 'Замена котлов', start_month: 16, months: 14 },
    ],
    risks: [
      { name: 'Рост цен на трубы', probability: 0.45, impact: 'medium', mitigation: 'Фиксированные цены в договоре' },
      { name: 'Задержка экспертизы', probability: 0.3, impact: 'low', mitigation: 'Параллельная подготовка' },
      { name: 'Низкое подключение домов', probability: 0.35, impact: 'high', mitigation: 'Субсидии на котлы' },
      { name: 'Нехватка подрядчиков', probability: 0.2, impact: 'medium', mitigation: 'Лоты по районам' },
    ],
    affected: [
      { label: 'Жителей станут дышать чище', value: 212_000, unit: 'чел', tone: 'success' },
      { label: 'Домов подключат', value: 18_000, unit: 'домов', tone: 'data' },
      { label: 'Рабочих мест', value: 1_400, unit: 'мест', tone: 'money' },
    ],
    before_after: [
      { label: 'PM2.5 зимой', value: 38, unit: 'мкг/м³', delta: -0.38, tone: 'success' },
      { label: 'Дней НМУ', value: 29, unit: 'в год', delta: -0.38, tone: 'success' },
      { label: 'Обращения с астмой', value: 0, unit: '', delta: -0.21, tone: 'success' },
    ],
    monte_carlo: {
      p10: sorted[Math.floor(sorted.length * 0.1)],
      p50: sorted[Math.floor(sorted.length * 0.5)],
      p90: sorted[Math.floor(sorted.length * 0.9)],
      unit: 'млрд ₸',
      samples,
    },
    analogs: [SRC.goszakup, { id: 'semey', name: 'Газификация г. Семей (2022)', url: 'https://goszakup.gov.kz', period: '2020–2023' }],
    scene: [
      { type: 'clearScenario' },
      { type: 'route', kind: 'pipeline', coords: [[82.56, 49.97], [82.6, 49.965], [82.64, 49.96]], label: 'Газопровод' },
      { type: 'build', kind: 'boiler', count: 6, zone: 'private-sector', label: 'Газовые котельные' },
      { type: 'weather', kind: 'clear' },
    ],
    receipt: problemDetails['air-winter-smog'].receipt,
  }
}

export const solutionDetails: Record<string, SolutionDetail> = Object.fromEntries(
  Object.values(problemDetails)
    .flatMap((p) => p.solutions)
    .map((s) => [s.id, solDetail(s)]),
)

export const sources: SourceStatus[] = [
  { id: 'kazhydromet', name: 'Казгидромет · посты воздуха', kind: 'api', url: 'https://www.kazhydromet.kz', domain: 'ecology', rows: 412_880, period: '2019–2026', last_fetched: iso(12), status: 'ok', quality: 0.93, license: 'Открытые данные' },
  { id: 'iqair', name: 'AirKaz · народные датчики', kind: 'api', url: 'https://airkaz.org', domain: 'ecology', rows: 1_204_330, period: '2021–2026', last_fetched: iso(12), status: 'ok', quality: 0.78, license: 'CC BY 4.0' },
  { id: 'era5', name: 'ERA5 · метео', kind: 'api', url: 'https://cds.climate.copernicus.eu', domain: 'ecology', rows: 640_512, period: '2015–2026', last_fetched: iso(60 * 6), status: 'ok', quality: 0.97, license: 'Copernicus' },
  { id: 'stat', name: 'Бюро нац. статистики', kind: 'file', url: 'https://stat.gov.kz', domain: 'demography', rows: 58_210, period: '2010–2025', last_fetched: iso(60 * 24 * 2), status: 'offline_snapshot', quality: 0.9, license: 'Открытые данные' },
  { id: 'egov', name: 'data.egov.kz', kind: 'api', url: 'https://data.egov.kz', domain: 'society', rows: 36_118, period: '2015–2025', last_fetched: iso(60 * 30), status: 'stale', quality: 0.71, license: 'Открытые данные' },
  { id: 'osm', name: 'OpenStreetMap', kind: 'api', url: 'https://www.openstreetmap.org', domain: 'geo', rows: 182_400, period: '2026', last_fetched: iso(60 * 20), status: 'ok', quality: 0.86, license: 'ODbL' },
  { id: 'mchs', name: 'МЧС РК · паводки', kind: 'pdf', url: 'https://www.gov.kz', domain: 'water', rows: 4_320, period: '2010–2025', last_fetched: iso(60 * 24 * 5), status: 'offline_snapshot', quality: 0.66, license: 'Гос. информация' },
  { id: 'goszakup', name: 'Госзакупки · аналоги смет', kind: 'html', url: 'https://goszakup.gov.kz', domain: 'economy', rows: 2_918, period: '2018–2026', last_fetched: iso(60 * 3), status: 'ok', quality: 0.82, license: 'Открытые данные' },
  { id: 'adilet', name: 'Нормативы (Әділет)', kind: 'html', url: 'https://adilet.zan.kz', domain: 'meta', rows: 312, period: '2026', status: 'error', quality: 0.4, license: 'Гос. информация' },
]

export const datalabCharts: ChartSpec[] = [
  {
    kind: 'sankey',
    title: 'Откуда берётся смог',
    subtitle: 'Вклад источников в PM2.5 зимой',
    nodes: [
      { name: 'Печи частного сектора', tone: 'danger' },
      { name: 'ТЭЦ', tone: 'warning' },
      { name: 'Промышленность', tone: 'money' },
      { name: 'Транспорт', tone: 'data' },
      { name: 'PM2.5 зимой', tone: 'ai' },
    ],
    links: [
      { source: 'Печи частного сектора', target: 'PM2.5 зимой', value: 41 },
      { source: 'ТЭЦ', target: 'PM2.5 зимой', value: 27 },
      { source: 'Промышленность', target: 'PM2.5 зимой', value: 19 },
      { source: 'Транспорт', target: 'PM2.5 зимой', value: 13 },
    ],
    source: 'Модель рассеяния + инвентаризация выбросов',
  },
  {
    kind: 'bar',
    title: 'Население по районам',
    unit: 'тыс. чел',
    x: ['Ульбинский', 'Защита', 'Левобережье', 'Центр', 'Аблакетка', 'Новая Согра'],
    series: [{ name: '2025', data: [61, 54, 88, 72, 39, 47], tone: 'data' }],
    source: 'stat.gov.kz · 2025',
  },
  {
    kind: 'stacked_bar',
    title: 'Аварии теплосетей',
    x: ['2021', '2022', '2023', '2024', '2025'],
    series: [
      { name: 'Порывы труб', data: [42, 51, 58, 66, 71], tone: 'danger' },
      { name: 'Котельные', data: [12, 10, 14, 15, 13], tone: 'warning' },
    ],
    source: 'data.egov.kz',
  },
  {
    kind: 'pie',
    title: 'Чем отапливают дома',
    x: ['Центральное', 'Уголь', 'Электричество', 'Газ'],
    series: [{ name: 'доля', data: [64, 27, 6, 3] }],
    unit: '%',
    source: 'Перепись 2021',
  },
]

export const correlations: ChartSpec = (() => {
  const vars = ['PM2.5', 'Температура', 'Ветер', 'Инверсия', 'Астма', 'Уголь']
  const M = [
    [1, -0.71, -0.58, 0.66, 0.49, 0.62],
    [-0.71, 1, 0.21, -0.52, -0.31, -0.68],
    [-0.58, 0.21, 1, -0.61, -0.22, -0.05],
    [0.66, -0.52, -0.61, 1, 0.35, 0.29],
    [0.49, -0.31, -0.22, 0.35, 1, 0.33],
    [0.62, -0.68, -0.05, 0.29, 0.33, 1],
  ]
  const values: [number, number, number][] = []
  M.forEach((row, y) => row.forEach((v, x) => values.push([x, y, v])))
  return { kind: 'heatmap', title: 'Что связано со смогом', subtitle: 'Корреляция Пирсона, зима 2019–2026', matrix: { x: vars, y: vars, values }, source: 'Казгидромет + ERA5 + МЗ РК' }
})()

export const nmu: NmuForecast = (() => {
  const hours: string[] = []
  const risk: number[] = []
  for (let i = 0; i < 72; i++) {
    const d = new Date(now + i * 3600_000)
    hours.push(`${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:00`)
    risk.push(Math.max(0.05, Math.min(0.97, 0.45 + 0.35 * Math.sin(i / 9) + (i > 30 && i < 50 ? 0.25 : 0))))
  }
  return {
    hours,
    risk,
    summary: 'Через 36 часов ожидается штиль и инверсия — высокий риск смога (НМУ).',
    auc: 0.87,
    charts: [],
  }
})()

export const radar: RadarItem[] = [
  { id: 'r1', title: 'PM2.5 зимой выше нормы', metric: 'pm25', z: 3.4, domain: 'ecology', direction: 'up', problem_slug: 'air-winter-smog' },
  { id: 'r2', title: 'Аварии теплосетей в Ульбинском', metric: 'heat_incidents', z: 2.6, domain: 'energy', direction: 'up', problem_slug: 'heat-network' },
  { id: 'r3', title: 'Дети на одно место в школе', metric: 'school_load', z: 2.2, domain: 'education', direction: 'up', problem_slug: 'schools-overload' },
  { id: 'r4', title: 'Уровень Ульбы в апреле', metric: 'river_level', z: 1.9, domain: 'water', direction: 'up', problem_slug: 'flood-ulba' },
  { id: 'r5', title: 'Скорость на мостах в час пик', metric: 'speed', z: -1.7, domain: 'transport', direction: 'down', problem_slug: 'bridges-traffic' },
]

export async function* pipelineRun(): AsyncGenerator<PipelineEvent> {
  const steps: [PipelineEvent['stage'], string, string | undefined, number | undefined][] = [
    ['fetch', 'Скачиваем посты Казгидромета', 'kazhydromet', 4120],
    ['fetch', 'Скачиваем метео ERA5', 'era5', 2304],
    ['parse', 'Читаем таблицы и PDF', 'mchs', 312],
    ['clean', 'Убираем дубли и выбросы', undefined, 1180],
    ['load', 'Загружаем в PostgreSQL', undefined, 7916],
    ['analyze', 'Ищем закономерности (корреляции, z-score)', undefined, undefined],
    ['analyze', 'Пересчитываем прогноз НМУ', undefined, undefined],
    ['done', 'Готово: данные обновлены', undefined, undefined],
  ]
  for (const [stage, message, source, rows] of steps) {
    await new Promise((r) => setTimeout(r, 650))
    yield { ts: new Date().toISOString(), stage, message, source, rows }
  }
}
