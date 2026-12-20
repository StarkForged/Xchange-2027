// Data + helpers for PbiGeoVisuals (kept out of the component file so
// React Fast Refresh only sees components there).

// [code, name, col, row, aliases] — approximate geographic arrangement.
export const STATES = [
  ['JK', 'Jammu & Kashmir', 2, 0, ['jammu and kashmir', 'j&k', 'kashmir']],
  ['LA', 'Ladakh', 3, 0],
  ['PB', 'Punjab', 1, 1, ['chandigarh']],
  ['HP', 'Himachal Pradesh', 2, 1],
  ['UK', 'Uttarakhand', 3, 1, ['uttaranchal']],
  ['SK', 'Sikkim', 5, 1],
  ['AR', 'Arunachal Pradesh', 7, 1],
  ['RJ', 'Rajasthan', 0, 2],
  ['HR', 'Haryana', 1, 2],
  ['DL', 'Delhi', 2, 2, ['new delhi', 'nct of delhi', 'nct delhi']],
  ['UP', 'Uttar Pradesh', 3, 2],
  ['BR', 'Bihar', 4, 2],
  ['AS', 'Assam', 6, 2],
  ['NL', 'Nagaland', 7, 2],
  ['GJ', 'Gujarat', 0, 3, ['dadra and nagar haveli and daman and diu', 'daman', 'diu']],
  ['MP', 'Madhya Pradesh', 1, 3],
  ['CT', 'Chhattisgarh', 2, 3, ['chattisgarh']],
  ['JH', 'Jharkhand', 3, 3],
  ['WB', 'West Bengal', 4, 3, ['bengal']],
  ['ML', 'Meghalaya', 5, 3],
  ['MN', 'Manipur', 7, 3],
  ['MH', 'Maharashtra', 1, 4],
  ['TG', 'Telangana', 2, 4, ['telengana']],
  ['OD', 'Odisha', 3, 4, ['orissa']],
  ['TR', 'Tripura', 5, 4],
  ['MZ', 'Mizoram', 6, 4],
  ['GA', 'Goa', 0, 5],
  ['KA', 'Karnataka', 1, 5],
  ['AP', 'Andhra Pradesh', 2, 5],
  ['KL', 'Kerala', 1, 6],
  ['TN', 'Tamil Nadu', 2, 6, ['puducherry', 'pondicherry']],
]
export const COLS = 8, ROWS = 7, TILE = 56, GAP = 6

export const LOOKUP = new Map()
for (const [code, name, , , aliases = []] of STATES) {
  for (const k of [name, code, ...aliases]) LOOKUP.set(k.toLowerCase(), code)
}


export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const hourLabel = (h) => (h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`)
export const hourRange = (h) => `${hourLabel(h)}–${hourLabel((h + 1) % 24)}`


/** Flat rows for "Show as table" / CSV export of the map. */
export function mapTableRows(data) {
  return (data || []).map((r) => {
    const code = LOOKUP.get(String(r.state).trim().toLowerCase())
    return {
      state: STATES.find((s) => s[0] === code)?.[1] ?? r.state,
      listings: r.listings, active: r.active, deals: r.deals, avgPrice: r.avgPrice,
      topCity: r.cities?.[0]?.name ?? '—',
    }
  })
}


/** Flat rows for the heatmap's table view / export. */
export function heatmapTableRows(data) {
  return [...(data || [])]
    .sort((a, b) => a.day - b.day || a.hour - b.hour)
    .map((d) => ({ day: DAYS[d.day], hour: hourRange(d.hour), count: d.count }))
}
