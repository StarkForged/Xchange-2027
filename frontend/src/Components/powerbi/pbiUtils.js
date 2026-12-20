// Formatting + series helpers shared by the Power BI–style dashboards.

export const DATE_RANGES = [
  { value: 7,  label: '7D' },
  { value: 14, label: '14D' },
  { value: 30, label: '30D' },
]

export const shortDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

export const fmtNum = (n) => {
  if (n == null || Number.isNaN(n)) return '—'
  const abs = Math.abs(n)
  if (abs >= 1e7) return `${(n / 1e7).toFixed(1).replace(/\.0$/, '')}Cr`
  if (abs >= 1e5) return `${(n / 1e5).toFixed(1).replace(/\.0$/, '')}L`
  if (abs >= 1e4) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K`
  return Number(n).toLocaleString('en-IN')
}

export const fmtINR = (n) => (n == null ? '—' : `₹${fmtNum(Math.round(n))}`)
export const fmtPct = (n, dp = 0) => (n == null ? '—' : `${Number(n).toFixed(dp)}%`)

/** Last `days` points of a dense day series (`[{ date, ... }]`). */
export const lastDays = (series = [], days) => series.slice(-days)

/** Sum one key across a series. */
export const sumKey = (series = [], key = 'count') =>
  series.reduce((s, r) => s + (Number(r[key]) || 0), 0)

/**
 * Period-over-period delta for a dense 30-day series. Returns null when the
 * series does not hold a full previous period (e.g. 30D range on 30 points),
 * so a KPI never shows a made-up comparison.
 */
export function periodDelta(series = [], days, key = 'count') {
  if (series.length < days * 2) return null
  const cur = sumKey(series.slice(-days), key)
  const prev = sumKey(series.slice(-days * 2, -days), key)
  return { cur, prev, diff: cur - prev, pct: prev ? ((cur - prev) / prev) * 100 : null }
}

/** YYYY-MM-DD in the viewer's local time zone (toISOString would use UTC and
 *  shift early-morning IST events onto the previous day). */
const localDayKey = (d) => {
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

/** Groups raw records into a dense day series for the last `days` days. */
export function bucketByDay(records = [], getDate, days = 30) {
  const map = new Map()
  for (const r of records) {
    const d = getDate(r)
    if (!d) continue
    const key = localDayKey(d)
    map.set(key, (map.get(key) || 0) + 1)
  }
  const out = []
  const today = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const key = localDayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i))
    out.push({ date: key, count: map.get(key) || 0 })
  }
  return out
}

/** Counts records by a key → `[{ name, value }]`, sorted desc. */
export function countBy(records = [], getKey) {
  const map = new Map()
  for (const r of records) {
    const k = getKey(r) ?? 'Other'
    map.set(k, (map.get(k) || 0) + 1)
  }
  return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)
}

/** Client-side CSV download of whatever a visual is showing ("Export data"). */
export function downloadCSV(filename, rows = [], columns) {
  if (!rows.length) return
  const cols = columns || Object.keys(rows[0]).map((k) => ({ key: k, label: k }))
  const esc = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [cols.map((c) => esc(c.label)).join(','), ...rows.map((r) => cols.map((c) => esc(r[c.key])).join(','))].join('\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function timeAgo(d) {
  const mins = Math.floor((Date.now() - new Date(d)) / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.floor(hrs / 24)}d ago`
}
