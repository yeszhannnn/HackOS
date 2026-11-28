/**
 * Qala AI — pitch deck generator (pptxgenjs).
 * Canvas 1920×1080 px mapped to 20" × 11.25" (96 px per inch). All coordinates below are in px.
 * Motion: shapes named "a<N>-…", "r<N>-…", "s<N>-…" get entrance animations in add_motion.py
 * (fade-up / from-right / scale-in, staggered by N); "!!name" shapes morph between slides.
 *
 *   NODE_PATH=<dir with pptxgenjs, sharp, react, react-dom, react-icons> node build_deck.js
 */
const path = require('path')
const pptxgen = require('pptxgenjs')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const sharp = require('sharp')
const lu = require('react-icons/lu')
const si = require('react-icons/si')

const A = path.join(__dirname, 'assets')
const OUT = path.join(__dirname, 'Qala_AI_pitch.pptx')
const TOTAL = 8

// ───────────────────────────────── tokens
const T = {
  paper: 'F3F5F0', card: 'FFFFFF', ink: '10201A', inkTitle: '0B3B25', ink70: '46564F', ink45: '7A8781',
  green: '16794A', tint: 'EAF3EE', tintLine: 'C9E0D3', line: 'E4E9E5', dark: '0F3A26', darkSub: '1A4A34',
}
// fonts of the reference deck: Unbounded ExtraBold (titles), Onest (text), Inter Tight ExtraBold (numbers)
const F = { display: 'Unbounded ExtraBold', body: 'Onest', semi: 'Onest SemiBold', head: 'Onest', num: 'Inter Tight ExtraBold' }
const THEME = {
  name: 'Qala AI', headFontFace: F.display, bodyFontFace: F.body,
  colors: { dk1: T.ink, lt1: 'FFFFFF', dk2: T.inkTitle, lt2: T.paper, accent1: T.green, accent2: T.tint, accent3: T.ink70, accent4: T.ink45, accent5: T.tintLine, accent6: T.line, hlink: T.green, folHlink: T.ink70 },
}

const px = (v) => v / 96
const pt = (v) => +(v * 0.75).toFixed(2) // px → pt for font sizes
// non-breaking spaces: short words and numbers stick to the next word, units to numbers
const nb = (s) => s
  .replace(/(^|[\s«(])([А-Яа-яЁёA-Za-z]{1,2}|\d+[,.]?\d*|—|–)\s/g, (m, a, w) => `${a}${w} `)
  .replace(/(^|[\s«(])([А-Яа-яЁёA-Za-z]{1,2}|\d+[,.]?\d*|—|–)\s/g, (m, a, w) => `${a}${w} `)

const shadow = () => ({ type: 'outer', color: '1B3A26', blur: 54, offset: 26, angle: 90, opacity: 0.075 })

async function icon(name, color = T.green, set = lu, size = 256) {
  const C = set[name]
  const svg = renderToStaticMarkup(React.createElement(C, { size, color: `#${color}`, strokeWidth: 1.75 }))
  const buf = await sharp(Buffer.from(svg)).png().toBuffer()
  return 'image/png;base64,' + buf.toString('base64')
}

;(async () => {
  const pres = new pptxgen()
  pres.defineLayout({ name: 'QALA', width: 20, height: 11.25 })
  pres.layout = 'QALA'
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace }
  pres.title = 'Qala AI — от данных к решениям'
  pres.author = 'Команда Qala AI'
  pres.company = 'Qala AI'

  const logo = path.join(A, 'logo.png')
  const footer = [
    { image: { x: px(120), y: px(1002), w: px(30), h: px(30), path: logo } },
    { text: { text: 'Qala AI', options: { x: px(160), y: px(998), w: px(300), h: px(38), fontFace: F.head, bold: true, fontSize: pt(24), color: T.inkTitle, margin: 0, valign: 'middle' } } },
  ]
  pres.defineSlideMaster({
    title: 'QALA_CONTENT', background: { color: T.paper }, objects: [
      ...footer,
      { placeholder: { options: { name: 'kicker', type: 'body', x: px(120), y: px(92), w: px(1680), h: px(34), fontFace: F.semi, fontSize: pt(22), color: T.green, charSpacing: 3, margin: 0, valign: 'middle', align: 'left' }, text: '' } },
      { placeholder: { options: { name: 'title', type: 'title', x: px(120), y: px(132), w: px(1680), h: px(124), fontFace: F.display, fontSize: pt(52), color: T.inkTitle, charSpacing: -1.2, lineSpacingMultiple: 1.05, margin: 0, valign: 'top', align: 'left' }, text: '' } },
    ],
  })
  pres.defineSlideMaster({ title: 'QALA_HERO', background: { color: T.paper }, objects: [] })

  // ───────────────────────────── helpers
  const text = (s, str, x, y, w, h, o = {}) => s.addText(typeof str === 'string' ? nb(str) : str, {
    x: px(x), y: px(y), w: px(w), h: px(h), margin: 0, isTextBox: true, fontFace: F.body, fontSize: pt(26), color: T.ink70,
    lineSpacingMultiple: 1.3, valign: 'top', ...o,
  })
  const card = (s, x, y, w, h, name, o = {}) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: px(x), y: px(y), w: px(w), h: px(h), rectRadius: px(o.r ?? 32), fill: { color: o.fill ?? T.card },
    line: { color: o.line ?? 'EDF0EC', width: o.dark ? 0 : 0.5 }, shadow: o.noShadow ? undefined : shadow(), objectName: name,
  })
  const pill = (s, label, x, y, w, name, o = {}) => {
    const h = o.h ?? 50
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(x), y: px(y), w: px(w), h: px(h), rectRadius: px(h / 2), fill: { color: o.fill ?? T.tint }, line: { color: o.line ?? T.tintLine, width: 0.75 }, objectName: name + '-bg' })
    text(s, label, x, y, w, h, { fontFace: F.semi, fontSize: pt(o.size ?? 21), color: o.color ?? T.inkTitle, align: 'center', valign: 'middle', lineSpacingMultiple: 1, objectName: name + '-t' })
  }
  const tile = async (s, name, x, y, size, objName, o = {}) => {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(x), y: px(y), w: px(size), h: px(size), rectRadius: px(size * 0.28), fill: { color: o.fill ?? T.tint }, line: { color: o.line ?? T.tintLine, width: 0.75 }, objectName: objName + '-tile' })
    const pad = size * 0.24
    s.addImage({ data: await icon(name, o.color ?? T.green, o.set ?? lu), x: px(x + pad), y: px(y + pad), w: px(size - 2 * pad), h: px(size - 2 * pad), objectName: objName + '-ico', altText: name })
  }
  const kicker = (s, n, label) => s.addText([
    { text: `0${n}  `, options: { color: T.ink45 } },
    { text: label.toUpperCase(), options: { color: T.green } },
  ], { placeholder: 'kicker' })
  const title = (s, runs) => s.addText(runs.map((r, i) => (typeof r === 'string' ? { text: nb(r) } : { text: nb(r.text), options: { color: T.green, ...(r.br ? { breakLine: true } : {}) } }))
    .map((r, i, arr) => r), { placeholder: 'title' })
  const page = (s, n) => text(s, `0${n} / 0${TOTAL}`, 1600, 998, 200, 38, { fontFace: F.semi, fontSize: pt(22), color: T.ink45, align: 'right', valign: 'middle', objectName: '!!page' })
  const laptop = (s, name, x, y, w, objectName, rotate = 0) => s.addImage({
    path: path.join(A, `laptop_${name}.png`), x: px(x), y: px(y), w: px(w), h: px(w * 1297 / 1997), rotate, objectName, altText: `Скриншот Qala AI: ${name}`,
  })
  const stat = (s, num, label, x, y, w, name, o = {}) => {
    text(s, num, x, y, w, 80, { fontFace: F.num, fontSize: pt(o.size ?? 72), color: o.color ?? T.inkTitle, charSpacing: -1.5, lineSpacingMultiple: 1, valign: 'bottom', objectName: name + '-n' })
    text(s, label, x, y + 88, w, 70, { fontSize: pt(22), color: o.labelColor ?? T.ink70, lineSpacingMultiple: 1.35, objectName: name + '-l' })
  }

  // ═════════════════════════════ 01 HERO
  {
    const s = pres.addSlide({ masterName: 'QALA_HERO' })
    s.addImage({ path: path.join(A, 'dots.png'), x: px(1180), y: px(-120), w: px(860), h: px(860), objectName: 's0-dots', altText: 'Декоративный узор из точек данных' })
    s.addImage({ path: logo, x: px(120), y: px(104), w: px(64), h: px(64), objectName: '!!logo-img', altText: 'Логотип Qala AI' })
    text(s, 'Qala AI', 204, 100, 400, 72, { fontFace: F.head, bold: true, fontSize: pt(46), color: T.inkTitle, valign: 'middle', lineSpacingMultiple: 1, objectName: '!!logo-word' })
    s.addText([
      { text: nb('ИИ-аналитик, который превращает данные о городе '), options: {} },
      { text: nb('в решения на 3D-карте'), options: { color: T.green } },
    ], { x: px(120), y: px(250), w: px(930), h: px(400), margin: 0, isTextBox: true, fontFace: F.display, fontSize: pt(64), color: T.inkTitle, charSpacing: -2, lineSpacingMultiple: 1.04, valign: 'top', objectName: 'a1-title' })
    text(s, 'Qala AI собирает открытые данные из 12 источников, находит закономерности, объясняет причины проблем и строит решения со сметой прямо на цифровом двойнике города.',
      120, 668, 960, 170, { fontSize: pt(30), lineSpacingMultiple: 1.4, objectName: 'a2-body' })
    pill(s, 'qala-ai-olive.vercel.app', 120, 912, 400, 'a3-chip1', { fill: T.inkTitle, line: T.inkTitle, color: 'FFFFFF', h: 56, size: 22 })
    pill(s, 'Decision Intelligence', 552, 912, 330, 'a3-chip2', { h: 56, size: 22 })
    laptop(s, 'city', 1080, 190, 760, 'r4-lap-city')
    laptop(s, 'smeta', 1190, 452, 700, '!!lap-smeta', -2)
    s.addNotes('Qala AI — система Decision Intelligence для городов. Она сама собирает открытые данные, находит в них закономерности и причины проблем, а решения показывает прямо на 3D-двойнике Оскемена — со сметой, эффектом и рисками. Сайт работает: qala-ai-olive.vercel.app.')
  }

  // ═════════════════════════════ 02 ПРОБЛЕМА
  {
    const s = pres.addSlide({ masterName: 'QALA_CONTENT' })
    kicker(s, 2, 'Проблема')
    s.addText([{ text: nb('Данные о городе есть,'), options: { breakLine: true } }, { text: nb('но они '), options: {} }, { text: nb('разбросаны и молчат'), options: { color: T.green } }], { placeholder: 'title' })
    text(s, 'Воздух, погода, реки, статистика и новости лежат в разных форматах: API, PDF-бюллетени, таблицы, сайты. Акимат видит симптомы, но не причины, а решения принимаются без расчёта эффекта.',
      120, 300, 860, 220, { fontSize: pt(28), lineSpacingMultiple: 1.42, objectName: 'a1-body' })
    stat(s, '40', 'дней НМУ в Оскемене за январь–июнь 2026', 120, 560, 400, 'a2-st1')
    stat(s, '1,7×', 'грязнее воздух зимой при температурной инверсии', 548, 560, 420, 'a2-st2')
    stat(s, '122', 'смерти в год из-за PM2.5 — нижняя оценка по методике ВОЗ', 120, 770, 400, 'a3-st3')
    stat(s, '12', 'источников в 5 форматах: API, S3, PDF, HTML, файлы', 548, 770, 420, 'a3-st4')
    const src = [
      ['Казгидромет · бюллетень', 'Превышения ПДК по угарному газу до 4 раз', 'PDF', '0B3B25'],
      ['Open-Meteo · API', 'PM2.5 почасово: 37 845 строк', 'API', '16794A'],
      ['Бюро нацстатистики · таблица', 'Миграция ВКО за 2024: −3 382 человека', 'XLSX', '7AAA8C'],
      ['Tengrinews · новость', '«Привкус смога во рту»: жители о воздухе', 'HTML', '46564F'],
      ['GloFAS · API', 'Пик Иртыша в 2026: 2 103 м³/с', 'API', '468C64'],
    ]
    for (let i = 0; i < src.length; i++) {
      const [who, what, fmt, col] = src[i]
      const x = i % 2 ? 1200 : 1060, y = 292 + i * 136, w = 600, h = 120, n = `r${i + 1}-src${i}`
      card(s, x, y, w, h, n + '-card', { r: 28 })
      s.addShape(pres.shapes.OVAL, { x: px(x + 28), y: px(y + 24), w: px(34), h: px(34), fill: { color: col }, line: { color: col, width: 0 }, objectName: n + '-dot' })
      text(s, who, x + 76, y + 22, 380, 38, { fontSize: pt(20), color: T.ink45, valign: 'middle', lineSpacingMultiple: 1, objectName: n + '-who' })
      pill(s, fmt, x + w - 112, y + 22, 84, n + '-fmt', { h: 38, size: 17, fill: i === 0 ? 'F6F1E3' : T.tint, line: i === 0 ? 'EADFC2' : T.tintLine })
      text(s, what, x + 28, y + 66, w - 56, 40, { fontFace: F.semi, fontSize: pt(24), color: T.inkTitle, valign: 'middle', lineSpacingMultiple: 1, objectName: n + '-what' })
    }
    page(s, 2)
    s.addNotes('В городе уже есть данные: Казгидромет, Open-Meteo, статистика, новости, расходы рек. Но они лежат в разных форматах и никто их не сводит. В итоге акимат видит последствия — 40 дней НМУ за полгода, воздух в 1,7 раза грязнее при инверсии, — но не причины, и решения принимаются без расчёта эффекта.')
  }

  // ═════════════════════════════ 03–04 РЕШЕНИЕ (two large mock-ups per slide)
  const solutionSlide = async (n, titleRuns, steps, notes) => {
    const s = pres.addSlide({ masterName: 'QALA_CONTENT' })
    kicker(s, n, 'Решение')
    title(s, titleRuns)
    for (let i = 0; i < 2; i++) {
      const [img, num, head, desc, name] = steps[i], x = i ? 980 : 120, k = `a${i * 2 + 3}-step${i}`
      laptop(s, img, x, 270, 820, name)
      s.addShape(pres.shapes.OVAL, { x: px(x), y: px(830), w: px(52), h: px(52), fill: { color: T.green }, line: { color: T.green, width: 0 }, objectName: k + '-c' })
      text(s, String(num), x, 830, 52, 52, { fontFace: F.num, fontSize: pt(26), color: 'FFFFFF', align: 'center', valign: 'middle', lineSpacingMultiple: 1, objectName: k + '-n' })
      text(s, head, x + 72, 824, 740, 46, { fontFace: F.head, bold: true, fontSize: pt(34), color: T.inkTitle, valign: 'middle', lineSpacingMultiple: 1, objectName: k + '-h' })
      text(s, desc, x + 72, 874, 740, 44, { fontSize: pt(26), lineSpacingMultiple: 1.3, objectName: k + '-d' })
    }
    page(s, n)
    s.addNotes(notes)
  }
  await solutionSlide(3, ['От проблемы ', { text: 'к решению' }, ' за четыре шага'], [
    ['city', 1, 'Город', '8 проблем найдены алгоритмом и отсортированы по серьёзности', '!!lap-city'],
    ['problem', 2, 'Причины', 'Цифры, график и DI-квитанция: откуда каждое число', 'a4-lap-problem'],
  ], 'Открываешь город — видишь 8 проблем, которые нашёл алгоритм, отсортированные по серьёзности. Кликаешь проблему — видишь цифры, график и DI-квитанцию: из какого источника каждое число.')
  await solutionSlide(4, ['Решение ', { text: 'строится на карте' }], [
    ['solutions', 3, 'Решения', 'Три варианта с оценкой по пяти критериям и рекомендацией', 'a2-lap-solutions'],
    ['smeta', 4, 'Смета на карте', 'Стоимость, эффект и окупаемость прямо в 3D', '!!lap-smeta'],
  ], 'Дальше три варианта решения с оценкой по пяти критериям. Рекомендованное строится прямо на 3D-карте: теплосети, эффект −33% PM2.5, смета 209,7 млрд ₸ и окупаемость.')

  // ═════════════════════════════ 04 ИИ-АНАЛИТИК
  {
    const s = pres.addSlide({ masterName: 'QALA_CONTENT' })
    kicker(s, 5, 'ИИ-аналитик')
    title(s, ['ИИ отвечает ', { text: 'картой' }, ', а не текстом'])
    const rows = [
      ['LuMessageSquareText', 'Любой сценарий', '«+500 тыс. жителей», «ливень», «100 больниц»'],
      ['LuMap', 'Сцена на 3D-карте', 'Стройка, вода и погода появляются на карте за 1–2 секунды'],
      ['LuShieldCheck', 'Проверка чисел', 'Число без источника в данных сервер просто не пропустит'],
      ['LuReceiptText', 'DI-квитанция', 'Данные → закономерность → причина → решение'],
    ]
    for (let i = 0; i < rows.length; i++) {
      const [ic, head, desc] = rows[i], y = 292 + i * 150, k = `a${i + 1}-row${i}`
      await tile(s, ic, 120, y, 64, k)
      text(s, head, 216, y - 4, 760, 46, { fontFace: F.head, bold: true, fontSize: pt(32), color: T.inkTitle, valign: 'middle', lineSpacingMultiple: 1, charSpacing: -0.6, objectName: k + '-h' })
      text(s, desc, 216, y + 48, 780, 80, { fontSize: pt(25), lineSpacingMultiple: 1.35, objectName: k + '-d' })
    }
    text(s, 'Реальный ответ ИИ-агента на запрос «Что будет, если население вырастет на 500 тысяч?»', 120, 880, 820, 70, { fontSize: pt(19), color: T.ink45, lineSpacingMultiple: 1.35, objectName: 'a5-foot' })
    laptop(s, 'agent', 1010, 300, 820, 'r6-lap-agent', 0)
    page(s, 5)
    s.addNotes('Слева — ИИ-аналитик на GPT-6 Luna. Можно спросить что угодно: что будет, если население вырастет на 500 тысяч? Он не пишет эссе, а вызывает наши модели, перестраивает 3D-карту и показывает графики. Главное: числа считают модели, а сервер проверяет, что каждое число в ответе пришло из данных.')
  }

  // ═════════════════════════════ 05 DI-СЛОЙ
  {
    const s = pres.addSlide({ masterName: 'QALA_CONTENT' })
    kicker(s, 6, 'Технология · DI-слой')
    title(s, ['Каждое число — ', { text: 'из данных' }, ', а не из нейросети'])
    const cols = [120, 548, 976, 1404]
    const pipe = [
      ['LuSatelliteDish', 'Сбор', '12 источников в 5 форматах, обновление вживую'],
      ['LuFilter', 'Очистка', 'Дубли, выбросы, единицы и оценка качества'],
      ['LuBrainCircuit', 'Модели', 'Шлейф дыма, инверсии, прогноз НМУ, паводок'],
      ['LuLightbulb', 'Решения', 'Сметы по 22 реальным проектам и Monte Carlo'],
    ]
    for (let i = 0; i < 4; i++) {
      const [ic, head, desc] = pipe[i], x = cols[i], k = `a${i + 1}-pipe${i}`
      card(s, x, 280, 396, 250, k + '-card')
      await tile(s, ic, x + 32, 312, 60, k)
      text(s, `0${i + 1}`, x + 260, 314, 104, 56, { fontFace: F.num, fontSize: pt(40), color: T.tintLine, align: 'right', valign: 'middle', lineSpacingMultiple: 1, objectName: k + '-num' })
      text(s, head, x + 32, 394, 340, 44, { fontFace: F.head, bold: true, fontSize: pt(30), color: T.inkTitle, valign: 'middle', lineSpacingMultiple: 1, objectName: k + '-h' })
      text(s, desc, x + 32, 446, 340, 74, { fontSize: pt(22), lineSpacingMultiple: 1.35, objectName: k + '-d' })
      if (i < 3) s.addImage({ data: await icon('LuArrowRight', T.green), x: px(x + 400), y: px(392), w: px(24), h: px(24), objectName: k + '-arrow', altText: 'стрелка' })
    }
    // band: the key idea
    card(s, 120, 556, 1680, 140, 'a5-band-card')
    text(s, 'LLM оркестрирует, модели считают', 160, 576, 700, 48, { fontFace: F.display, fontSize: pt(30), color: T.inkTitle, valign: 'middle', lineSpacingMultiple: 1, charSpacing: -0.8, objectName: 'a5-band-h' })
    text(s, 'GPT-6 Luna вызывает 12 инструментов; число без источника в ответ не попадёт', 160, 626, 700, 60, { fontSize: pt(20), valign: 'top', lineSpacingMultiple: 1.3, objectName: 'a5-band-d' })
    const flow = [['Вопрос', 140], ['Инструменты', 190], ['Проверка чисел', 220], ['Ответ на карте', 230]]
    let fx = 900
    for (let i = 0; i < flow.length; i++) {
      const [lab, w] = flow[i], last = i === flow.length - 1
      pill(s, lab, fx, 601, w, `a6-flow${i}`, last ? { fill: T.inkTitle, line: T.inkTitle, color: 'FFFFFF' } : {})
      fx += w
      if (!last) { s.addImage({ data: await icon('LuArrowRight', T.green), x: px(fx + 5), y: px(615), w: px(20), h: px(20), objectName: `a6-flowarr${i}`, altText: 'стрелка' }); fx += 30 }
    }
    text(s, 'СТЕК', 120, 722, 300, 30, { fontFace: F.semi, fontSize: pt(20), color: T.green, charSpacing: 3, valign: 'middle', lineSpacingMultiple: 1, objectName: 'a7-stack-k' })
    card(s, 120, 760, 1680, 204, 'a7-stack-card')
    const stack = [
      ['postgresql', 'PostgreSQL + PostGIS'], ['fastapi', 'FastAPI'], ['python', 'Python · pandas · SciPy'], ['openai', 'GPT-6 Luna'],
      ['cesium', 'CesiumJS · 3D-двойник'], ['react', 'React + TypeScript'], ['vercel', 'Vercel + Neon'], ['openmeteo', 'Open-Meteo · GloFAS'],
    ]
    for (let i = 0; i < stack.length; i++) {
      const [logoName, lab] = stack[i], x = 160 + (i % 4) * 410, y = 784 + Math.floor(i / 4) * 88, k = `a8-st${i}`
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(x), y: px(y), w: px(56), h: px(56), rectRadius: px(16), fill: { color: 'FFFFFF' }, line: { color: 'E6EAE6', width: 0.5 }, objectName: k + '-tile' })
      const full = logoName === 'openmeteo', pad = full ? 0 : 11
      s.addImage({ path: path.join(A, 'logos', `${logoName}.png`), x: px(x + pad), y: px(y + pad), w: px(56 - 2 * pad), h: px(56 - 2 * pad), objectName: k + '-logo', altText: `Логотип ${lab}` })
      text(s, lab, x + 72, y, 320, 56, { fontFace: F.semi, fontSize: pt(21), color: T.inkTitle, valign: 'middle', lineSpacingMultiple: 1.15, objectName: k + '-t' })
    }
    page(s, 6)
    s.addNotes('Это наш DI-слой. Конвейер собирает 12 источников, чистит их, складывает в PostgreSQL с PostGIS, а модели — гауссов шлейф, инверсии, прогноз НМУ, паводок по рельефу — считают закономерности и эффект решений. Нейросеть только оркестрирует инструменты: числа из её памяти мы не принимаем.')
  }

  // ═════════════════════════════ 06 АНАЛИТИКА
  {
    const s = pres.addSlide({ masterName: 'QALA_CONTENT' })
    kicker(s, 7, 'Аналитика')
    title(s, ['Данные опровергли ', { text: 'очевидное решение' }])
    const cols = [120, 548, 976, 1404]
    const m = [
      ['93 %', 'приземного PM2.5 зимой дают печи частного сектора'],
      ['1,7×', 'грязнее воздух при инверсии; Mann–Whitney p ≈ 6·10⁻¹⁹'],
      ['0,93', 'AUC прогноза НМУ на 72 часа на отложенном годе'],
      ['88 %', 'эпизодов смога система предупредила заранее'],
    ]
    for (let i = 0; i < 4; i++) {
      const [num, lab] = m[i], x = cols[i], dark = i === 0, k = `a${i + 1}-m${i}`
      card(s, x, 280, 396, 250, k + '-card', dark ? { fill: T.dark, line: T.dark, dark: true } : {})
      text(s, num, x + 36, 304, 340, 96, { fontFace: F.num, fontSize: pt(88), color: dark ? 'FFFFFF' : T.inkTitle, charSpacing: -2.5, valign: 'bottom', lineSpacingMultiple: 1, objectName: k + '-n' })
      text(s, lab, x + 36, 414, 330, 100, { fontSize: pt(22), color: dark ? 'D6E6DC' : T.ink70, lineSpacingMultiple: 1.35, objectName: k + '-l' })
    }
    // chart card
    card(s, 120, 560, 820, 400, 'a5-chart-card')
    text(s, 'Вклад в PM2.5 у земли зимой, %', 160, 588, 740, 44, { fontFace: F.head, bold: true, fontSize: pt(28), color: T.inkTitle, valign: 'middle', lineSpacingMultiple: 1, objectName: 'a5-chart-h' })
    s.addChart(pres.charts.BAR, [{ name: 'Вклад, %', labels: ['Печи частного сектора', 'ТЭЦ', 'Заводы'], values: [93, 4, 3] }], {
      x: px(150), y: px(640), w: px(760), h: px(280), barDir: 'bar', chartColors: [T.green, T.ink45, T.ink45], invertedColors: [T.green], barGapWidthPct: 55,
      catAxisOrientation: 'maxMin', catAxisLabelFontFace: F.body, catAxisLabelFontSize: 15, catAxisLabelColor: T.inkTitle, catAxisLineShow: false,
      valAxisHidden: true, valAxisMaxVal: 100, valGridLine: { style: 'none' }, catGridLine: { style: 'none' },
      showValue: true, dataLabelPosition: 'outEnd', dataLabelFontFace: F.num, dataLabelFontSize: 16, dataLabelColor: T.inkTitle, dataLabelFormatCode: '0"%"',
      showLegend: false, showTitle: false, objectName: 'a5-chart',
    })
    // comparison card
    card(s, 980, 560, 820, 400, 'a6-cmp-card')
    text(s, 'Где деньги работают', 1020, 588, 740, 44, { fontFace: F.head, bold: true, fontSize: pt(28), color: T.inkTitle, valign: 'middle', lineSpacingMultiple: 1, objectName: 'a6-cmp-h' })
    const cmp = [
      ['Перевод ТЭЦ на газ', '388 млрд ₸', '−3 %', false],
      ['Чистое тепло для 10 000 домов', '209,7 млрд ₸', '−33 %', true],
    ]
    for (let i = 0; i < 2; i++) {
      const [what, cost, eff, good] = cmp[i], y = 650 + i * 112, k = `a7-cmp${i}`
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(1020), y: px(y), w: px(740), h: px(96), rectRadius: px(20), fill: { color: good ? T.tint : T.paper }, line: { color: good ? T.tintLine : T.line, width: 0.75 }, objectName: k + '-bg' })
      text(s, what, 1048, y + 12, 440, 40, { fontFace: F.semi, fontSize: pt(23), color: T.inkTitle, valign: 'middle', lineSpacingMultiple: 1, objectName: k + '-w' })
      text(s, cost, 1048, y + 50, 440, 34, { fontSize: pt(20), color: T.ink45, valign: 'middle', lineSpacingMultiple: 1, objectName: k + '-c' })
      text(s, eff, 1500, y + 8, 236, 52, { fontFace: F.num, fontSize: pt(44), color: good ? T.green : T.ink45, align: 'right', valign: 'middle', charSpacing: -1, lineSpacingMultiple: 1, objectName: k + '-e' })
      text(s, 'PM2.5 у земли', 1500, y + 58, 236, 30, { fontSize: pt(17), color: T.ink45, align: 'right', valign: 'middle', lineSpacingMultiple: 1, objectName: k + '-el' })
    }
    text(s, 'Высокие трубы ТЭЦ выбрасывают дым выше «крышки» инверсии, низкие печи — прямо под неё.', 1020, 882, 760, 60, { fontSize: pt(19), color: T.ink45, lineSpacingMultiple: 1.35, objectName: 'a8-cmp-foot' })
    page(s, 7)
    s.addNotes('Главная находка. Интуиция говорит: перевести ТЭЦ на газ — это 388 миллиардов. Но модель шлейфа показывает, что 93% приземного смога зимой дают печи частного сектора, а высокие трубы ТЭЦ выбрасывают дым выше инверсии. Поэтому перевод ТЭЦ даёт всего −3%, а чистое тепло для 10 000 домов за 210 миллиардов — −33%. Прогноз НМУ проверен на отложенном годе: AUC 0,93, 88% эпизодов предупреждены.')
  }

  // ═════════════════════════════ 07 БИЗНЕС-МОДЕЛЬ
  {
    const s = pres.addSlide({ masterName: 'QALA_CONTENT' })
    kicker(s, 8, 'Бизнес-модель')
    title(s, ['Платит город, ', { text: 'решения получают все' }])
    stat(s, '90', 'городов в Казахстане — рынок тиражирования', 120, 268, 520, 'a1-b1', { size: 84 })
    stat(s, '20', 'регионов: 17 областей и 3 города республиканского значения', 708, 268, 560, 'a1-b2', { size: 84 })
    stat(s, '0 ₸', 'на данные: только открытые источники', 1296, 268, 500, 'a1-b3', { size: 84 })
    // left: subscription
    card(s, 120, 500, 820, 440, 'a2-sub-card')
    await tile(s, 'LuLandmark', 160, 540, 60, 'a2-sub')
    text(s, 'Подписка для акимата', 240, 540, 680, 60, { fontFace: F.display, fontSize: pt(32), color: T.inkTitle, valign: 'middle', charSpacing: -0.8, lineSpacingMultiple: 1, objectName: 'a2-sub-h' })
    text(s, 'Годовая лицензия на город: цифровой двойник, раннее оповещение НМУ, сценарии и отчёты для решений.', 160, 624, 740, 130, { fontSize: pt(26), lineSpacingMultiple: 1.4, objectName: 'a2-sub-d' })
    const chips = [['Акиматы', 150], ['Управления ЖКХ', 230], ['ДЧС', 100], ['Экология', 160]]
    let cx = 160
    for (let i = 0; i < chips.length; i++) { pill(s, chips[i][0], cx, 800, chips[i][1], `a3-chip${i}`, { h: 50 }); cx += chips[i][1] + 14 }
    // right: path to revenue (inverted card)
    card(s, 980, 500, 820, 440, 'a4-path-card', { fill: T.dark, line: T.dark, dark: true })
    await tile(s, 'LuRoute', 1020, 540, 60, 'a4-path', { fill: T.darkSub, line: T.darkSub, color: 'B9E3C9' })
    text(s, 'Путь к выручке', 1100, 540, 680, 60, { fontFace: F.display, fontSize: pt(32), color: 'FFFFFF', valign: 'middle', charSpacing: -0.8, lineSpacingMultiple: 1, objectName: 'a4-path-h' })
    const steps = [
      ['Пилот в Оскемене', '3 месяца бесплатно, на открытых данных'],
      ['Лицензия на город', 'подписка и подключение постов Казгидромета'],
      ['Сценарии на заказ', 'расчёты для инвестпроектов и промпредприятий'],
    ]
    for (let i = 0; i < 3; i++) {
      const [h, d] = steps[i], y = 624 + i * 100, k = `a${5 + i}-ps${i}`
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px(1020), y: px(y), w: px(740), h: px(86), rectRadius: px(20), fill: { color: T.darkSub }, line: { color: T.darkSub, width: 0 }, objectName: k + '-bg' })
      s.addShape(pres.shapes.OVAL, { x: px(1044), y: px(y + 21), w: px(44), h: px(44), fill: { color: T.green }, line: { color: T.green, width: 0 }, objectName: k + '-c' })
      text(s, String(i + 1), 1044, y + 21, 44, 44, { fontFace: F.num, fontSize: pt(22), color: 'FFFFFF', align: 'center', valign: 'middle', lineSpacingMultiple: 1, objectName: k + '-n' })
      text(s, h, 1108, y + 10, 630, 36, { fontFace: F.semi, fontSize: pt(24), color: 'FFFFFF', valign: 'middle', lineSpacingMultiple: 1, objectName: k + '-h' })
      text(s, d, 1108, y + 46, 630, 30, { fontSize: pt(20), color: 'C7DCCF', valign: 'middle', lineSpacingMultiple: 1, objectName: k + '-d' })
    }
    page(s, 8)
    s.addNotes('Как зарабатываем. Платит город: годовая подписка акимата на цифрового двойника, раннее оповещение НМУ, сценарии и отчёты. Путь: бесплатный пилот в Оскемене на открытых данных, затем лицензия с подключением постов Казгидромета, плюс расчёты на заказ для инвестпроектов. Данные открытые — себестоимость данных ноль, а конвейер одинаковый для всех 90 городов Казахстана.')
  }

  await pres.writeFile({ fileName: OUT })
  const { applyTheme } = require(process.env.PPTX_SKILL + '/scripts/apply_theme.js')
  await applyTheme(OUT, THEME)
  console.log('written', OUT)
})()
