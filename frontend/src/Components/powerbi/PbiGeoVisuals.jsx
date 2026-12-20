import { useMemo, useState } from 'react'
import { usePbi } from './pbiTheme'
import { fmtNum, fmtINR } from './pbiUtils'
import { EmptyVisual } from './PbiVisuals'
import { STATES, COLS, ROWS, TILE, GAP, LOOKUP, DAYS, hourLabel, hourRange } from './pbiGeo'

// ═══════════════════════════════════════════════════════════════════════════
// Geography + distribution visuals for the report kit:
//   • IndiaTileMap   — state tile-grid map (equal-area tiles, so small states
//                      stay readable and clickable), sequential single-hue fill
//   • FunnelVisual   — stage-to-stage conversion
//   • PriceRangeVisual — min / median / average / max per category, log scale
//   • WeekHeatmap    — weekday × hour activity grid
// All colours come from the report theme; magnitude is always one hue ramped
// from the card surface to the series colour (never a rainbow).
// ═══════════════════════════════════════════════════════════════════════════

// ── Shared: sequential ramp + floating tooltip ───────────────────────────────

const RAMP = [0.22, 0.42, 0.62, 0.82, 1]

/** 0 = no data, 1–5 = ramp step for `v` on [0, max]. */
const stepOf = (v, max) => (!v || !max ? 0 : Math.min(5, Math.max(1, Math.ceil((v / max) * 5))))
/** Square-root steps: one dominant value (a big state) no longer flattens the rest. */
const sqrtStepOf = (v, max) => (!v || !max ? 0 : Math.min(5, Math.max(1, Math.ceil(Math.sqrt(v / max) * 5))))

function useRamp(colorIndex) {
  const t = usePbi()
  const color = t.series[colorIndex]
  const fill = (s) => (s ? `color-mix(in srgb, ${color} ${RAMP[s - 1] * 100}%, ${t.chart.surface})` : t.chart.track)
  // Strong steps are bright on dark (needs dark ink) and saturated on light (needs white ink).
  const ink = (s) => (s >= 4 ? (t.mode === 'dark' ? '#0b0b10' : '#ffffff') : undefined)
  return { color, fill, ink }
}

function RampLegend({ colorIndex, low, high }) {
  const t = usePbi()
  const { fill } = useRamp(colorIndex)
  return (
    <div className={`flex items-center gap-1.5 text-[10px] ${t.muted}`}>
      <span className="tabular-nums">{low}</span>
      {[0, 1, 2, 3, 4, 5].map((s) => <span key={s} className="w-3.5 h-2.5 rounded-sm" style={{ background: fill(s) }} />)}
      <span className="tabular-nums">{high}</span>
    </div>
  )
}

/** Tooltip that follows the pointer inside a `relative` container. */
function HoverTip({ tip }) {
  const t = usePbi()
  if (!tip) return null
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 rounded-md px-2.5 py-2 text-xs shadow-lg min-w-[150px]"
      style={{
        left: tip.x, top: tip.y, transform: `translate(${tip.flip ? 'calc(-100% - 12px)' : '12px'}, -50%)`,
        background: t.chart.tooltipBg, color: t.chart.tooltipText,
      }}
    >
      <p className="font-semibold mb-1">{tip.title}</p>
      {tip.rows.map(([k, v]) => (
        <p key={k} className="flex justify-between gap-4 tabular-nums leading-relaxed">
          <span className="opacity-70">{k}</span><span className="font-medium">{v}</span>
        </p>
      ))}
    </div>
  )
}

function useHoverTip() {
  const [tip, setTip] = useState(null)
  const show = (e, title, rows) => {
    const box = e.currentTarget.closest('[data-tipbox]').getBoundingClientRect()
    const x = e.clientX - box.left
    setTip({ x, y: e.clientY - box.top, flip: x > box.width * 0.6, title, rows })
  }
  return { tip, show, hide: () => setTip(null) }
}

// ── India tile map ───────────────────────────────────────────────────────────

const METRICS = [
  { key: 'listings', label: 'Listings', format: fmtNum },
  { key: 'deals', label: 'Deals', format: fmtNum },
  { key: 'avgPrice', label: 'Avg price', format: fmtINR },
]

/**
 * `data`: [{ state, listings, active, deals, avgPrice, views, cities: [{ name, listings, deals }] }]
 * State names are matched case-insensitively (with common aliases); anything
 * unrecognised is reported under the map rather than silently dropped.
 */
export function IndiaTileMap({ data, colorIndex = 0, height = 360 }) {
  const t = usePbi()
  const [metric, setMetric] = useState('listings')
  const [picked, setPicked] = useState(null)
  const { tip, show, hide } = useHoverTip()
  const { fill, ink } = useRamp(colorIndex)

  const { byCode, unmatched } = useMemo(() => {
    const map = new Map(), other = []
    for (const row of data || []) {
      const code = LOOKUP.get(String(row.state).trim().toLowerCase())
      if (!code) { other.push(row); continue }
      const prev = map.get(code)
      map.set(code, prev ? mergeRows(prev, row) : { ...row })
    }
    return { byCode: map, unmatched: other }
  }, [data])

  if (!data?.length) return <EmptyVisual height={height} text="No listings with a location yet" />

  const m = METRICS.find((x) => x.key === metric)
  const values = [...byCode.values()].map((r) => r[metric] || 0)
  const max = Math.max(0, ...values)
  // Default focus: the leading state, so the side panel is never empty.
  const leader = [...byCode.entries()].sort((a, b) => b[1].listings - a[1].listings)[0]?.[0]
  const selCode = picked && byCode.has(picked) ? picked : leader
  const sel = selCode ? byCode.get(selCode) : null
  const selName = STATES.find((s) => s[0] === selCode)?.[1]
  const totalListings = [...byCode.values()].reduce((s, r) => s + r.listings, 0)
  const statesActive = byCode.size

  return (
    <div className="@container">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className={`inline-flex rounded-full p-0.5 ${t.seg}`} role="radiogroup" aria-label="Map measure">
          {METRICS.map((x) => (
            <button
              key={x.key}
              role="radio"
              aria-checked={metric === x.key}
              onClick={() => setMetric(x.key)}
              className={`text-[11px] font-medium px-3 h-7 rounded-full transition-colors ${metric === x.key ? t.segOn : t.segOff}`}
            >
              {x.label}
            </button>
          ))}
        </div>
        <RampLegend colorIndex={colorIndex} low={m.format(0)} high={m.format(max)} />
      </div>

      <div className="flex flex-col @[40rem]:flex-row gap-5">
        <div className="relative flex-1 min-w-0" data-tipbox onMouseLeave={hide}>
          <svg
            viewBox={`0 0 ${COLS * (TILE + GAP)} ${ROWS * (TILE + GAP)}`}
            className="w-full h-auto"
            style={{ maxHeight: height }}
            role="img"
            aria-label={`Map of India: ${m.label.toLowerCase()} by state`}
          >
            {STATES.map(([code, name, c, r]) => {
              const row = byCode.get(code)
              const v = row?.[metric] || 0
              const s = sqrtStepOf(v, max)
              const isSel = code === selCode
              const x = c * (TILE + GAP), y = r * (TILE + GAP)
              return (
                <g
                  key={code}
                  tabIndex={row ? 0 : -1}
                  role={row ? 'button' : undefined}
                  aria-label={row ? `${name}: ${m.format(v)} ${m.label.toLowerCase()}` : `${name}: no listings`}
                  aria-pressed={row ? isSel : undefined}
                  className={row ? 'cursor-pointer outline-none' : ''}
                  onClick={() => row && setPicked(isSel && picked ? null : code)}
                  onKeyDown={(e) => row && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setPicked(code))}
                  onMouseMove={(e) => show(e, name, row
                    ? [['Listings', fmtNum(row.listings)], ['Active', fmtNum(row.active)], ['Deals', fmtNum(row.deals)], ['Avg price', fmtINR(row.avgPrice)]]
                    : [['Listings', '0']])}
                >
                  <rect
                    x={x} y={y} width={TILE} height={TILE} rx={12}
                    fill={fill(s)}
                    stroke={isSel ? t.series[colorIndex] : 'transparent'}
                    strokeWidth={isSel ? 3 : 0}
                  />
                  {isSel && <rect x={x + 3} y={y + 3} width={TILE - 6} height={TILE - 6} rx={9} fill="none" stroke={t.chart.surface} strokeWidth={2} />}
                  <text
                    x={x + TILE / 2} y={y + (row ? TILE / 2 - 4 : TILE / 2 + 4)}
                    textAnchor="middle"
                    className="text-[13px] font-semibold select-none"
                    fill={ink(s) ?? (row ? 'currentColor' : t.chart.axis)}
                    style={{ color: t.mode === 'dark' ? '#e4e4e7' : '#2b2e35' }}
                  >
                    {code}
                  </text>
                  {row && (
                    <text
                      x={x + TILE / 2} y={y + TILE / 2 + 13}
                      textAnchor="middle"
                      className="text-[11px] tabular-nums select-none"
                      fill={ink(s) ?? 'currentColor'}
                      style={{ color: t.mode === 'dark' ? '#d4d4d8' : '#4b4f57' }}
                    >
                      {m.format(v)}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
          <HoverTip tip={tip} />
        </div>

        {sel && (
          <aside className="@[40rem]:w-[17rem] flex-shrink-0 space-y-4" aria-live="polite">
            <div>
              <p className={`text-[11px] uppercase tracking-wide ${t.muted}`}>{picked ? 'Selected state' : 'Top state'}</p>
              <p className={`text-lg font-semibold ${t.title}`}>{selName}</p>
              <p className={`text-xs ${t.sub}`}>
                {((sel.listings / Math.max(1, totalListings)) * 100).toFixed(0)}% of listings · {statesActive} of {STATES.length} states active
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-2">
              {[
                ['Listings', fmtNum(sel.listings)], ['Active now', fmtNum(sel.active)],
                ['Deals done', fmtNum(sel.deals)], ['Avg price', fmtINR(sel.avgPrice)],
              ].map(([k, v]) => (
                <div key={k} className={`rounded-2xl px-3 py-2.5 ${t.seg}`}>
                  <dt className={`text-[10px] ${t.muted}`}>{k}</dt>
                  <dd className={`text-sm font-semibold tabular-nums ${t.title}`}>{v}</dd>
                </div>
              ))}
            </dl>
            {sel.cities?.length > 0 && (
              <div>
                <p className={`text-[11px] mb-2 ${t.muted}`}>Top cities</p>
                <ul className="space-y-2">
                  {sel.cities.map((c) => (
                    <li key={c.name}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className={t.text}>{c.name}</span>
                        <span className={`tabular-nums ${t.sub}`}>{fmtNum(c.listings)} listed · {fmtNum(c.deals)} {c.deals === 1 ? "deal" : "deals"}</span>
                      </div>
                      <div className="h-1.5 rounded-full" style={{ background: t.chart.track }}>
                        <div className="h-full rounded-full" style={{ width: `${(c.listings / sel.cities[0].listings) * 100}%`, background: t.series[colorIndex] }} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {picked && (
              <button onClick={() => setPicked(null)} className={`text-[11px] underline underline-offset-2 ${t.sub}`}>
                Clear selection
              </button>
            )}
          </aside>
        )}
      </div>

      {unmatched.length > 0 && (
        <p className={`text-[11px] mt-3 ${t.muted}`}>
          Not on the map (unrecognised state): {unmatched.map((u) => `${u.state || '—'} (${fmtNum(u.listings)})`).join(', ')}
        </p>
      )}
    </div>
  )
}

function mergeRows(a, b) {
  const listings = a.listings + b.listings
  return {
    ...a,
    listings, active: a.active + b.active, deals: a.deals + b.deals, views: (a.views || 0) + (b.views || 0),
    avgPrice: listings ? Math.round((a.avgPrice * a.listings + b.avgPrice * b.listings) / listings) : 0,
    cities: [...(a.cities || []), ...(b.cities || [])].sort((x, y) => y.listings - x.listings).slice(0, 5),
  }
}

// ── Funnel ───────────────────────────────────────────────────────────────────

/** `data`: [{ stage, value }] in order; each stage a subset of the previous. */
export function FunnelVisual({ data, colorIndex = 1 }) {
  const t = usePbi()
  const { tip, show, hide } = useHoverTip()
  const top = data?.[0]?.value || 0
  if (!top) return <EmptyVisual height={200} />
  const color = t.series[colorIndex]
  const last = data[data.length - 1].value
  return (
    <div className="relative" data-tipbox onMouseLeave={hide}>
      <ol className="space-y-0.5">
        {data.map((d, i) => {
          const prev = i ? data[i - 1].value : null
          const conv = prev ? (d.value / prev) * 100 : null
          const share = (d.value / top) * 100
          return (
            <li key={d.stage}>
              {conv != null && (
                <p className={`text-[10px] py-1 tabular-nums ${t.muted}`}>
                  ↓ {conv.toFixed(0)}% continue
                </p>
              )}
              <div
                onMouseMove={(e) => show(e, d.stage, [
                  ['Listings', fmtNum(d.value)],
                  ['Of all listed', `${share.toFixed(1)}%`],
                  ...(conv != null ? [['From previous step', `${conv.toFixed(1)}%`]] : []),
                ])}
              >
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <span className={`text-xs ${t.text}`}>{d.stage}</span>
                  <span className={`text-sm font-semibold tabular-nums ${t.title}`}>
                    {fmtNum(d.value)} <span className={`text-[11px] font-normal ${t.muted}`}>{share.toFixed(0)}%</span>
                  </span>
                </div>
                <div className="h-3 rounded-full overflow-hidden" style={{ background: t.chart.track }}>
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.max(share, 1.5)}%`, background: `color-mix(in srgb, ${color} ${100 - i * 12}%, ${t.chart.surface})` }}
                  />
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      <p className={`text-xs mt-4 ${t.sub}`}>
        <span className={`font-semibold ${t.title}`}>{((last / top) * 100).toFixed(0)}%</span> of listings make it all the way to a review.
      </p>
      <HoverTip tip={tip} />
    </div>
  )
}

// ── Price range per category (log scale) ─────────────────────────────────────

const PRICE_TICKS = [1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8]
const TICK_LABEL = { 1e2: '₹100', 1e3: '₹1K', 1e4: '₹10K', 1e5: '₹1L', 1e6: '₹10L', 1e7: '₹1Cr', 1e8: '₹10Cr' }

/** `data`: [{ name, min, median, avg, max, count }] */
export function PriceRangeVisual({ data, colorIndex = 3, onSelect, selected }) {
  const t = usePbi()
  const { tip, show, hide } = useHoverTip()
  const rows = (data || []).filter((d) => d.max > 0)
  if (!rows.length) return <EmptyVisual height={200} />
  const color = t.series[colorIndex]
  const lo = Math.floor(Math.log10(Math.max(1, Math.min(...rows.map((r) => r.min)))))
  const hi = Math.ceil(Math.log10(Math.max(...rows.map((r) => r.max)) + 1))
  const span = Math.max(1, hi - lo)
  const pos = (v) => ((Math.log10(Math.max(v, 1)) - lo) / span) * 100
  const ticks = PRICE_TICKS.filter((v) => Math.log10(v) >= lo && Math.log10(v) <= hi)

  return (
    <div className="relative" data-tipbox onMouseLeave={hide}>
      <div className={`flex items-center gap-4 mb-3 text-[11px] ${t.sub}`}>
        <span className="inline-flex items-center gap-1.5"><span className="w-5 h-[3px] rounded-full" style={{ background: `color-mix(in srgb, ${color} 45%, ${t.chart.surface})` }} />Lowest → highest</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />Median</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-0.5 h-3 rounded-full" style={{ background: t.mode === 'dark' ? '#f4f4f6' : '#16181d' }} />Average</span>
      </div>
      <ul className="space-y-1">
        {rows.map((r) => {
          const dim = selected && selected !== 'all' && r.name !== selected
          return (
            <li key={r.name} className={dim ? 'opacity-35' : ''}>
              <button
                type="button"
                disabled={!onSelect}
                onClick={() => onSelect?.(r.name)}
                onMouseMove={(e) => show(e, r.name, [
                  ['Lowest', fmtINR(r.min)], ['Median', fmtINR(r.median)], ['Average', fmtINR(r.avg)],
                  ['Highest', fmtINR(r.max)], ['Listings', fmtNum(r.count)],
                ])}
                className={`w-full flex items-center gap-3 rounded-xl px-1 py-1.5 text-left ${t.hover}`}
              >
                <span className={`w-24 flex-shrink-0 text-xs truncate ${t.text}`}>{r.name}</span>
                <span className="relative flex-1 h-5">
                  {ticks.map((v) => (
                    <span key={v} className="absolute top-0 bottom-0 w-px" style={{ left: `${pos(v)}%`, background: t.chart.grid }} />
                  ))}
                  <span
                    className="absolute top-1/2 -translate-y-1/2 h-[3px] rounded-full"
                    style={{ left: `${pos(r.min)}%`, width: `${Math.max(pos(r.max) - pos(r.min), 0.8)}%`, background: `color-mix(in srgb, ${color} 45%, ${t.chart.surface})` }}
                  />
                  <span
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-0.5 h-4 rounded-full"
                    style={{ left: `${pos(r.avg)}%`, background: t.mode === 'dark' ? '#f4f4f6' : '#16181d' }}
                  />
                  <span
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full"
                    style={{ left: `${pos(r.median)}%`, background: color, boxShadow: `0 0 0 2px ${t.chart.surface}` }}
                  />
                </span>
                <span className={`w-16 text-right text-xs font-semibold tabular-nums ${t.title}`}>{fmtINR(r.median)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="flex items-center gap-3 mt-1">
        <span className="w-24 flex-shrink-0" />
        <div className="relative flex-1 h-4">
          {ticks.map((v) => (
            <span key={v} className={`absolute -translate-x-1/2 text-[10px] tabular-nums ${t.muted}`} style={{ left: `${pos(v)}%` }}>
              {TICK_LABEL[v]}
            </span>
          ))}
        </div>
        <span className="w-16" />
      </div>
      <p className={`text-[10px] mt-1 ${t.muted}`}>Log scale — each gridline is 10× the previous.</p>
      <HoverTip tip={tip} />
    </div>
  )
}

// ── Weekday × hour heatmap ───────────────────────────────────────────────────

/** `data`: [{ day: 0–6 (Mon–Sun), hour: 0–23, count }] */
export function WeekHeatmap({ data, colorIndex = 1, label = 'messages' }) {
  const t = usePbi()
  const { tip, show, hide } = useHoverTip()
  const { fill } = useRamp(colorIndex)
  const grid = useMemo(() => {
    const g = Array.from({ length: 7 }, () => Array(24).fill(0))
    for (const d of data || []) if (g[d.day]) g[d.day][d.hour] = d.count
    return g
  }, [data])
  const total = (data || []).reduce((s, d) => s + d.count, 0)
  if (!total) return <EmptyVisual height={200} text={`No ${label} in this period`} />
  const max = Math.max(...grid.flat())
  let peak = { day: 0, hour: 0, count: 0 }
  grid.forEach((row, day) => row.forEach((count, hour) => { if (count > peak.count) peak = { day, hour, count } }))
  const dayTotals = grid.map((row) => row.reduce((a, b) => a + b, 0))
  const busiestDay = dayTotals.indexOf(Math.max(...dayTotals))

  return (
    <div className="relative" data-tipbox onMouseLeave={hide}>
      <div className="overflow-x-auto">
        <div className="min-w-[520px]">
          <div className="grid gap-[3px]" style={{ gridTemplateColumns: '2.25rem repeat(24, minmax(0, 1fr))' }}>
            {grid.map((row, day) => [
              <span key={`l${day}`} className={`text-[10px] self-center ${t.muted}`}>{DAYS[day]}</span>,
              ...row.map((count, hour) => (
                <span
                  key={`${day}-${hour}`}
                  className="h-5 rounded-[4px]"
                  style={{ background: fill(stepOf(count, max)) }}
                  onMouseMove={(e) => show(e, `${DAYS[day]} · ${hourRange(hour)}`, [[label[0].toUpperCase() + label.slice(1), fmtNum(count)]])}
                />
              )),
            ])}
            <span />
            {Array.from({ length: 24 }, (_, h) => (
              <span key={`h${h}`} className={`text-[9px] text-center tabular-nums ${t.muted}`}>{h % 3 === 0 ? hourLabel(h) : ''}</span>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
        <p className={`text-xs ${t.sub}`}>
          Busiest hour <span className={`font-semibold ${t.title}`}>{DAYS[peak.day]} {hourRange(peak.hour)}</span>
          {' · '}busiest day <span className={`font-semibold ${t.title}`}>{DAYS[busiestDay]}</span>
        </p>
        <RampLegend colorIndex={colorIndex} low="0" high={fmtNum(max)} />
      </div>
      <HoverTip tip={tip} />
    </div>
  )
}
