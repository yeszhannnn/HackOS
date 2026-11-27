/** Owner: UI. Number formatting in plain Russian ("1,2 млрд ₸"). */
const nf = (d = 0) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: 0 })

export function fmtNum(v: number | null | undefined, d = 1): string {
  if (v == null || Number.isNaN(v)) return '—'
  const a = Math.abs(v)
  if (a >= 1e9) return `${nf(1).format(v / 1e9)} млрд`
  if (a >= 1e6) return `${nf(1).format(v / 1e6)} млн`
  if (a >= 1e4) return `${nf(0).format(v / 1e3)} тыс`
  return nf(a < 10 ? d : 0).format(v)
}

export function fmtInt(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '—'
  return nf(0).format(v)
}

/** KZT → "2,4 млрд ₸" */
export function fmtKzt(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '—'
  return `${fmtNum(v)} ₸`
}

/** Splits a KZT amount into a number you can animate + a unit suffix */
export function kztParts(v: number): { value: number; unit: string; decimals: number } {
  const a = Math.abs(v)
  if (a >= 1e9) return { value: v / 1e9, unit: 'млрд ₸', decimals: 1 }
  if (a >= 1e6) return { value: v / 1e6, unit: 'млн ₸', decimals: 1 }
  if (a >= 1e3) return { value: v / 1e3, unit: 'тыс ₸', decimals: 0 }
  return { value: v, unit: '₸', decimals: 0 }
}

/** Big number → animatable parts ("1,4 млн") */
export function numParts(v: number): { value: number; suffix: string; decimals: number } {
  const a = Math.abs(v)
  if (a >= 1e9) return { value: v / 1e9, suffix: ' млрд', decimals: 1 }
  if (a >= 1e6) return { value: v / 1e6, suffix: ' млн', decimals: 1 }
  if (a >= 1e5) return { value: v / 1e3, suffix: ' тыс', decimals: 0 }
  return { value: v, suffix: '', decimals: Number.isInteger(v) ? 0 : 1 }
}

export function fmtPct(v: number | null | undefined, signed = true): string {
  if (v == null || Number.isNaN(v)) return '—'
  const s = `${nf(Math.abs(v) < 0.1 ? 1 : 0).format(Math.abs(v * 100))}%`
  if (!signed) return s
  return v > 0 ? `+${s}` : v < 0 ? `−${s}` : s
}

export function timeAgo(iso?: string | null, lang: 'ru' | 'kk' = 'ru'): string {
  if (!iso) return lang === 'kk' ? 'белгісіз' : 'нет данных'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return iso
  const m = Math.round((Date.now() - t) / 60000)
  if (lang === 'kk') {
    if (m < 1) return 'жаңа ғана'
    if (m < 60) return `${m} мин бұрын`
    if (m < 60 * 24) return `${Math.round(m / 60)} сағ бұрын`
    return `${Math.round(m / 1440)} күн бұрын`
  }
  if (m < 1) return 'только что'
  if (m < 60) return `${m} мин назад`
  if (m < 60 * 24) return `${Math.round(m / 60)} ч назад`
  return `${Math.round(m / 1440)} дн назад`
}

export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return many
  if (b > 1 && b < 5) return few
  if (b === 1) return one
  return many
}
