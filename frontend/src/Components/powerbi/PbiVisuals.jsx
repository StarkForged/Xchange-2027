import { useMemo, useState, useEffect, useId } from 'react'
import {
  ResponsiveContainer, AreaChart, Area, LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts'
import { usePbi } from './pbiTheme'
import { shortDate, fmtNum, downloadCSV } from './pbiUtils'

// ═══════════════════════════════════════════════════════════════════════════
// Power BI–style visuals: report header, page tabs, slicers, filter pane,
// KPI cards, visual containers (focus mode, show-as-table, export data) and
// the chart visuals themselves. Every visual reads its colours from the
// report theme (usePbi), so the same kit renders the light member dashboard
// and the dark admin dashboard.
// ═══════════════════════════════════════════════════════════════════════════

// ── Tiny inline icons (no extra dependency) ──────────────────────────────────

function Svg({ d, className = 'w-4 h-4' }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  )
}
const I = {
  refresh: 'M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15',
  filter:  'M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z',
  focus:   'M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4',
  table:   'M3 10h18M3 14h18M10 3v18M14 3v18M4 3h16a1 1 0 011 1v16a1 1 0 01-1 1H4a1 1 0 01-1-1V4a1 1 0 011-1z',
  chart:   'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  download:'M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3',
  close:   'M6 18L18 6M6 6l12 12',
  chevron: 'M9 5l7 7-7 7',
}

// ── Shared chart bits ────────────────────────────────────────────────────────

function useTooltipProps() {
  const t = usePbi()
  return {
    contentStyle: {
      backgroundColor: t.chart.tooltipBg, border: `1px solid ${t.chart.tooltipBorder}`,
      borderRadius: 4, fontSize: 12, color: t.chart.tooltipText, boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
    },
    labelStyle: { color: t.chart.tooltipText, fontWeight: 600, marginBottom: 2 },
    itemStyle: { color: t.chart.tooltipText, padding: 0 },
    cursor: { fill: t.chart.cursor, stroke: t.chart.axis, strokeDasharray: '3 3' },
  }
}

function axisProps(t) {
  return { tick: { fontSize: 11, fill: t.chart.axis }, axisLine: false, tickLine: false }
}

function Legend({ items }) {
  const t = usePbi()
  if (!items || items.length < 2) return null
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-2" role="list">
      {items.map((it) => (
        <span key={it.name} role="listitem" className={`inline-flex items-center gap-1.5 text-[11px] ${t.sub}`}>
          <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: it.color }} />
          {it.name}
        </span>
      ))}
    </div>
  )
}

export function EmptyVisual({ height = 220, text = 'No data for the current filters' }) {
  const t = usePbi()
  return (
    <div className={`flex flex-col items-center justify-center gap-2 text-xs ${t.muted}`} style={{ height }}>
      <Svg d={I.chart} className="w-6 h-6 opacity-50" />
      {text}
    </div>
  )
}

// ── Report chrome ────────────────────────────────────────────────────────────

export function ReportHeader({ title, subtitle, refreshedAt, onRefresh, refreshing, filterPaneOpen, onToggleFilters, actions }) {
  const t = usePbi()
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1">
        <h1 className={`text-3xl sm:text-[34px] font-semibold tracking-tight leading-tight ${t.title}`}>{title}</h1>
        {subtitle && <p className={`text-sm mt-1 ${t.sub}`}>{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {refreshedAt && (
          <span className={`text-[11px] mr-1 ${t.muted}`}>
            Updated {new Date(refreshedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
          </span>
        )}
        {actions}
        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={refreshing}
            className={`inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-medium transition-colors disabled:opacity-60 ${t.btn}`}
          >
            <Svg d={I.refresh} className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
        {onToggleFilters && (
          <button
            onClick={onToggleFilters}
            aria-pressed={filterPaneOpen}
            className={`inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-medium transition-colors ${filterPaneOpen ? t.btnOn : t.btn}`}
          >
            <Svg d={I.filter} className="w-3.5 h-3.5" />
            Filters
          </button>
        )}
      </div>
    </div>
  )
}

/** Report pages as a pill nav (Power BI page tabs, reference-style). */
export function PageTabs({ tabs, active, onChange }) {
  const t = usePbi()
  return (
    <div className={`inline-flex max-w-full overflow-x-auto gap-1 p-1 rounded-full ${t.seg}`} role="tablist">
      {tabs.map((tab) => {
        const on = tab.key === active
        return (
          <button
            key={tab.key}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(tab.key)}
            className={`px-4 h-8 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${on ? t.segOn : t.segOff}`}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

/** Segmented slicer (single select) — "Daily / Weekly / Monthly" style. */
export function Slicer({ label, options, value, onChange }) {
  const t = usePbi()
  return (
    <div className="flex items-center gap-2">
      {label && <span className={`text-[11px] font-medium ${t.muted}`}>{label}</span>}
      <div className={`inline-flex gap-0.5 p-1 rounded-full ${t.seg}`} role="radiogroup" aria-label={label}>
        {options.map((o) => {
          const on = o.value === value
          return (
            <button
              key={String(o.value)}
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={`h-7 px-3.5 rounded-full text-xs font-medium transition-colors ${on ? t.segOn : t.segOff}`}
            >
              {o.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Dropdown slicer. */
export function DropdownSlicer({ label, options, value, onChange, allLabel = 'All' }) {
  const t = usePbi()
  return (
    <label className="flex items-center gap-2">
      <span className={`text-[11px] font-medium ${t.muted}`}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-9 pl-3.5 pr-8 rounded-full border text-xs font-medium outline-none focus:ring-2 focus:ring-current/20 ${t.input}`}
      >
        <option value="all">{allLabel}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

/** Slicer strip under the header. */
export function SlicerBar({ children }) {
  const t = usePbi()
  return <div className={`${t.tile} !rounded-full flex flex-wrap items-center gap-x-5 gap-y-2 px-3 py-2`}>{children}</div>
}

/** Right-hand filter pane: "Filters on this page" cards + Reset. */
export function FilterPane({ open, onClose, filters = [], onReset, children, note }) {
  const t = usePbi()
  if (!open) return null
  const activeCount = filters.filter((f) => f.active).length
  return (
    <aside className={`${t.tile} w-full xl:w-64 flex-shrink-0 self-start xl:sticky xl:top-4`} aria-label="Filters">
      <div className={`flex items-center justify-between px-5 pt-5 pb-3`}>
        <span className={`text-sm font-semibold ${t.title}`}>
          Filters {activeCount > 0 && <span className={`ml-1 text-[10px] px-1.5 py-0.5 rounded-full ${t.btnOn}`}>{activeCount}</span>}
        </span>
        <div className="flex items-center gap-2">
          {activeCount > 0 && onReset && (
            <button onClick={onReset} className={`text-[11px] font-medium underline-offset-2 hover:underline ${t.sub}`}>Reset</button>
          )}
          {onClose && (
            <button onClick={onClose} aria-label="Close filters" className={`w-7 h-7 rounded-full flex items-center justify-center ${t.iconWrap}`}>
              <Svg d={I.close} className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
      <div className="px-5 pb-5 space-y-2.5">
        <p className={`text-[11px] ${t.muted}`}>Filters on this page</p>
        {filters.map((f) => (
          <div key={f.label} className={`rounded-2xl px-3.5 py-2.5 ${t.seg}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-semibold ${t.text}`}>{f.label}</span>
              {f.active && f.onClear && (
                <button onClick={f.onClear} aria-label={`Clear ${f.label}`} className={`${t.muted} hover:opacity-80`}>
                  <Svg d={I.close} className="w-3 h-3" />
                </button>
              )}
            </div>
            <p className={`text-[11px] mt-0.5 ${f.active ? t.text : t.muted}`}>is {f.active ? f.value : (f.defaultLabel ?? '(All)')}</p>
          </div>
        ))}
        {children}
        {note && <p className={`text-[10px] leading-relaxed pt-1 ${t.muted}`}>{note}</p>}
      </div>
    </aside>
  )
}

// ── KPI card ─────────────────────────────────────────────────────────────────

/** "+2.4%" pill — arrow + text, status colour, never colour alone. */
export function DeltaPill({ delta, positiveIsGood = true, label }) {
  const t = usePbi()
  if (!delta) return label ? <span className={`text-[11px] ${t.muted}`}>{label}</span> : null
  const { diff, pct } = delta
  if (diff === 0) return <span className={`text-[11px] ${t.muted}`}>No change {label}</span>
  const good = positiveIsGood ? diff > 0 : diff < 0
  const shown = pct != null ? `${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%` : `${diff > 0 ? '+' : '−'}${Math.abs(diff)}`
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px]">
      <span
        className={`inline-flex items-center gap-0.5 font-semibold px-2 py-0.5 rounded-full ${good ? t.status.goodBg : t.status.badBg}`}
        style={{ color: good ? t.status.good : t.status.bad }}
      >
        <span aria-hidden="true">{diff > 0 ? '↑' : '↓'}</span>
        <span className="sr-only">{diff > 0 ? 'Up' : 'Down'}</span>
        {shown}
      </span>
      {label && <span className={t.muted}>{label}</span>}
    </span>
  )
}

export function KpiCard({ label, value, delta, deltaLabel, positiveIsGood = true, spark, sparkKey = 'count', color, footnote, icon, onClick, selected, hero = false }) {
  const t = usePbi()
  const c = color || t.series[0]
  const gid = `spark-${useId().replace(/:/g, '')}`
  const tip = useTooltipProps()
  const Tag = onClick ? 'button' : 'div'
  const heroCls = hero ? `${t.tileHero} ${t.glow}` : t.tile
  const titleCls = hero && t.mode === 'light' ? 'text-white' : t.title
  const subCls = hero && t.mode === 'light' ? 'text-white/60' : t.sub
  return (
    <Tag
      onClick={onClick}
      aria-pressed={onClick ? !!selected : undefined}
      className={`${heroCls} p-5 text-left flex flex-col min-h-[132px] relative overflow-hidden isolate ${onClick ? 'cursor-pointer transition-transform hover:-translate-y-0.5' : ''} ${selected ? 'ring-2 ring-offset-2 ring-offset-transparent' : ''}`}
      style={selected ? { '--tw-ring-color': c } : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={`text-[13px] font-medium ${subCls} truncate`}>{label}</p>
        {icon ? (
          <span className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${hero && t.mode === 'light' ? 'bg-white/10 text-white' : t.iconWrap}`}>{icon}</span>
        ) : (
          <span className="w-2 h-2 rounded-full mt-1.5 flex-shrink-0" style={{ background: c }} aria-hidden="true" />
        )}
      </div>
      <p className={`text-[30px] leading-none font-semibold tabular-nums tracking-tight mt-3 ${titleCls}`}>{value ?? '—'}</p>
      <div className="mt-2 min-h-[20px]"><DeltaPill delta={delta} positiveIsGood={positiveIsGood} label={deltaLabel} /></div>
      {footnote && <p className={`text-[11px] mt-1 ${hero && t.mode === 'light' ? 'text-white/50' : t.muted}`}>{footnote}</p>}
      {spark?.length > 1 && (
        <div className="mt-auto -mx-5 -mb-5 pt-2 h-12">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={spark} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={c} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={c} stopOpacity={0} />
                </linearGradient>
              </defs>
              <Tooltip
                {...tip}
                labelFormatter={(_, p) => (p?.[0]?.payload?.date ? shortDate(p[0].payload.date) : '')}
                formatter={(v) => [fmtNum(v), label]}
              />
              <Area type="monotone" dataKey={sparkKey} stroke={c} strokeWidth={2} fill={`url(#${gid})`} dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Tag>
  )
}

// ── Visual container ─────────────────────────────────────────────────────────

function TableView({ columns, rows }) {
  return <MatrixTable columns={columns} rows={rows} maxHeight={260} />
}

/**
 * The tile every chart sits in. Hover header icons mirror Power BI's visual
 * header: Show as table · Export data · Focus mode.
 *   children: node, or (height) => node so focus mode can render it taller.
 *   table:    { columns, rows } — enables "Show as table" + "Export data".
 */
export function VisualCard({ title, subtitle, children, table, height = 240, className = '', exportName }) {
  const t = usePbi()
  const [asTable, setAsTable] = useState(false)
  const [focus, setFocus] = useState(false)

  useEffect(() => {
    if (!focus) return
    const onKey = (e) => e.key === 'Escape' && setFocus(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focus])

  const render = (h) => {
    if (asTable && table) return <TableView {...table} />
    return typeof children === 'function' ? children(h) : children
  }

  const header = (inFocus) => (
    <div className="flex items-start justify-between gap-2 mb-3">
      <div className="min-w-0">
        <p className={`text-[15px] font-semibold ${t.title}`}>{title}</p>
        {subtitle && <p className={`text-xs mt-0.5 ${t.muted}`}>{subtitle}</p>}
      </div>
      <div className={`flex items-center gap-1 ${inFocus ? '' : 'opacity-60 group-hover:opacity-100 focus-within:opacity-100'} transition-opacity`}>
        {table && (
          <IconBtn label={asTable ? 'Show as chart' : 'Show as table'} onClick={() => setAsTable((v) => !v)} d={asTable ? I.chart : I.table} />
        )}
        {table?.rows?.length > 0 && (
          <IconBtn label="Export data" onClick={() => downloadCSV(exportName || title.toLowerCase().replace(/\W+/g, '-'), table.rows, table.columns)} d={I.download} />
        )}
        {inFocus
          ? <IconBtn label="Back to report" onClick={() => setFocus(false)} d={I.close} />
          : <IconBtn label="Focus mode" onClick={() => setFocus(true)} d={I.focus} />}
      </div>
    </div>
  )

  return (
    <>
      <section className={`group ${t.tile} p-5 min-w-0 relative ${className}`}>
        {header(false)}
        {render(height)}
      </section>
      {focus && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4 sm:p-8 flex" onClick={() => setFocus(false)}>
          <section className={`${t.tile} p-6 w-full max-w-6xl m-auto max-h-full overflow-auto`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
            {header(true)}
            {render(Math.min(560, Math.round(window.innerHeight * 0.65)))}
          </section>
        </div>
      )}
    </>
  )
}

function IconBtn({ label, onClick, d }) {
  const t = usePbi()
  return (
    <button onClick={onClick} title={label} aria-label={label} className={`w-8 h-8 rounded-full flex items-center justify-center ${t.iconWrap} hover:opacity-80`}>
      <Svg d={d} className="w-3.5 h-3.5" />
    </button>
  )
}

// ── Chart visuals ────────────────────────────────────────────────────────────

/**
 * Line / area over time. `series`: [{ key, name, colorIndex }].
 * One shared y-axis only — measures of different scale go in separate visuals.
 */
export function TrendVisual({ data, series, height = 240, area = true }) {
  const t = usePbi()
  const tip = useTooltipProps()
  const total = data?.reduce((s, r) => s + series.reduce((a, se) => a + Math.abs(r[se.key] || 0), 0), 0)
  if (!data?.length || !total) return <EmptyVisual height={height} />
  const items = series.map((s) => ({ ...s, color: t.series[s.colorIndex ?? 0] }))
  const Chart = area ? AreaChart : LineChart
  const interval = Math.max(0, Math.ceil(data.length / 7) - 1)
  return (
    <>
      <Legend items={items} />
      <ResponsiveContainer width="100%" height={height}>
        <Chart data={data} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
          {area && (
            <defs>
              {items.map((s) => (
                <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={items.length > 1 ? 0.12 : 0.25} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
          )}
          <CartesianGrid vertical={false} stroke={t.chart.grid} />
          <XAxis dataKey="date" tickFormatter={shortDate} interval={interval} {...axisProps(t)} />
          <YAxis allowDecimals={false} tickFormatter={fmtNum} {...axisProps(t)} />
          <Tooltip {...tip} cursor={{ stroke: t.chart.axis, strokeDasharray: '3 3' }} labelFormatter={shortDate} formatter={(v, n) => [fmtNum(v), n]} />
          {items.map((s) =>
            area ? (
              <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} fill={`url(#g-${s.key})`} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: t.chart.surface }} />
            ) : (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: t.chart.surface }} />
            )
          )}
        </Chart>
      </ResponsiveContainer>
    </>
  )
}

/**
 * Vertical column chart. `series`: [{ key, name, colorIndex }].
 * `signed`: colours each column by sign (status good/bad) for net-change data.
 * `xKey` defaults to "date" (formatted) — pass "name" for categories.
 */
export function ColumnVisual({ data, series, xKey = 'date', height = 240, stacked = false, signed = false, onSelect, selected }) {
  const t = usePbi()
  const tip = useTooltipProps()
  const total = data?.reduce((s, r) => s + series.reduce((a, se) => a + Math.abs(r[se.key] || 0), 0), 0)
  if (!data?.length || !total) return <EmptyVisual height={height} />
  const items = series.map((s) => ({ ...s, color: t.series[s.colorIndex ?? 0] }))
  const isDate = xKey === 'date'
  const interval = isDate ? Math.max(0, Math.ceil(data.length / 7) - 1) : 0
  return (
    <>
      {!signed && <Legend items={items} />}
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 6, right: 8, left: -18, bottom: 0 }} barGap={2} barCategoryGap={data.length > 20 ? '20%' : '28%'}>
          <CartesianGrid vertical={false} stroke={t.chart.grid} />
          <XAxis dataKey={xKey} tickFormatter={isDate ? shortDate : undefined} interval={interval} {...axisProps(t)} />
          <YAxis allowDecimals={false} tickFormatter={fmtNum} {...axisProps(t)} />
          <Tooltip {...tip} labelFormatter={isDate ? shortDate : undefined} formatter={(v, n) => [fmtNum(v), n]} />
          {items.map((s, si) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.name}
              fill={s.color}
              stackId={stacked ? 'a' : undefined}
              radius={stacked && si < items.length - 1 ? 0 : [4, 4, 0, 0]}
              maxBarSize={36}
              stroke={stacked ? t.chart.surface : undefined}
              strokeWidth={stacked ? 2 : 0}
              onClick={onSelect ? (d) => onSelect(d?.[xKey] ?? d?.payload?.[xKey]) : undefined}
              cursor={onSelect ? 'pointer' : undefined}
            >
              {(signed || selected != null) &&
                data.map((d, i) => (
                  <Cell
                    key={i}
                    fill={signed ? ((d[s.key] ?? 0) >= 0 ? t.status.good : t.status.bad) : s.color}
                    fillOpacity={selected != null && d[xKey] !== selected ? 0.3 : 1}
                  />
                ))}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </>
  )
}

/**
 * Horizontal bar chart for categories (`[{ name, value }]`). Click a bar to
 * cross-highlight: `selected` dims every other bar, like Power BI.
 */
export function BarVisual({ data, height, colorIndex = 0, onSelect, selected, valueFormat = fmtNum, maxBars = 8 }) {
  const t = usePbi()
  const tip = useTooltipProps()
  const rows = useMemo(() => {
    const sorted = [...(data || [])].sort((a, b) => b.value - a.value)
    if (sorted.length <= maxBars) return sorted
    const head = sorted.slice(0, maxBars - 1)
    const rest = sorted.slice(maxBars - 1).reduce((s, r) => s + r.value, 0)
    return [...head, { name: 'Other', value: rest }]
  }, [data, maxBars])
  const h = height ?? Math.max(140, rows.length * 32 + 16)
  if (!rows.length || rows.every((r) => !r.value)) return <EmptyVisual height={h} />
  const color = t.series[colorIndex]
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 40, left: 0, bottom: 0 }} barCategoryGap="22%">
        <CartesianGrid horizontal={false} stroke={t.chart.grid} />
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="name" width={110} {...axisProps(t)} tick={{ fontSize: 11, fill: t.chart.axis }} />
        <Tooltip {...tip} formatter={(v) => [valueFormat(v), 'Value']} />
        <Bar
          dataKey="value"
          fill={color}
          radius={[0, 4, 4, 0]}
          maxBarSize={22}
          label={{ position: 'right', fontSize: 11, fill: t.chart.axis, formatter: valueFormat }}
          onClick={onSelect ? (d) => onSelect(d?.name ?? d?.payload?.name) : undefined}
          cursor={onSelect ? 'pointer' : undefined}
        >
          {rows.map((r) => (
            <Cell key={r.name} fill={color} fillOpacity={selected && selected !== 'all' && r.name !== selected ? 0.3 : 1} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

/** Donut with centre total and a value legend. `data`: [{ name, value, colorIndex? }]. */
export function DonutVisual({ data, height = 220, centerLabel = 'Total', onSelect, selected }) {
  const t = usePbi()
  const tip = useTooltipProps()
  const total = (data || []).reduce((s, d) => s + d.value, 0)
  if (!total) return <EmptyVisual height={height} />
  const rows = data.map((d, i) => ({ ...d, color: t.series[d.colorIndex ?? i] }))
  // Side-by-side only when the card itself is wide enough (container query,
  // not viewport): narrow cards stack the legend under the donut so labels
  // aren't truncated to a single letter.
  return (
    <div className="@container">
    <div className="flex flex-col @[26rem]:flex-row items-center gap-3">
      <div className="relative flex-shrink-0" style={{ width: height * 0.85, height: height * 0.85 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={rows}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="95%"
              paddingAngle={rows.length > 1 ? 2 : 0}
              stroke={t.chart.surface}
              strokeWidth={2}
              onClick={onSelect ? (d) => onSelect(d?.name ?? d?.payload?.name) : undefined}
              cursor={onSelect ? 'pointer' : undefined}
              isAnimationActive={false}
            >
              {rows.map((r) => (
                <Cell key={r.name} fill={r.color} fillOpacity={selected && selected !== 'all' && r.name !== selected ? 0.3 : 1} />
              ))}
            </Pie>
            <Tooltip {...tip} formatter={(v, n) => [`${fmtNum(v)} (${((v / total) * 100).toFixed(1)}%)`, n]} />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className={`text-xl font-semibold tabular-nums ${t.title}`}>{fmtNum(total)}</span>
          <span className={`text-[10px] uppercase tracking-wider ${t.muted}`}>{centerLabel}</span>
        </div>
      </div>
      <ul className="w-full space-y-1.5 min-w-0">
        {rows.map((r) => (
          <li key={r.name}>
            <button
              type="button"
              disabled={!onSelect}
              onClick={() => onSelect?.(r.name)}
              className={`w-full flex items-center gap-2 text-xs rounded px-1 py-0.5 ${onSelect ? t.hover : ''} ${selected && selected !== 'all' && r.name !== selected ? 'opacity-40' : ''}`}
            >
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: r.color }} />
              <span className={`truncate capitalize ${t.text}`}>{r.name}</span>
              <span className={`ml-auto tabular-nums font-medium ${t.title}`}>{fmtNum(r.value)}</span>
              <span className={`w-11 text-right tabular-nums ${t.muted}`}>{((r.value / total) * 100).toFixed(0)}%</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
    </div>
  )
}

/** Semicircle gauge (Power BI "Gauge"). Optional target marker. */
export function GaugeVisual({ value = 0, max = 100, target, label, format = (v) => v, height = 170, colorIndex = 0 }) {
  const t = usePbi()
  const v = Math.max(0, Math.min(value, max))
  const color = t.series[colorIndex]
  const data = [{ name: 'value', value: v }, { name: 'rest', value: max - v }]
  const tick = max * 0.008
  const t0 = target != null ? Math.max(0, Math.min(target, max) - tick) : null
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" startAngle={180} endAngle={0} cx="50%" cy="85%" innerRadius="105%" outerRadius="145%" stroke="none" isAnimationActive={false}>
            <Cell fill={color} />
            <Cell fill={t.chart.track} />
          </Pie>
          {t0 != null && (
            // target marker: a thin slice that pokes out past the arc
            <Pie
              data={[{ value: t0 }, { value: tick * 2 }, { value: Math.max(0, max - t0 - tick * 2) }]}
              dataKey="value" startAngle={180} endAngle={0} cx="50%" cy="85%" innerRadius="98%" outerRadius="155%"
              stroke="none" isAnimationActive={false}
            >
              <Cell fill="transparent" />
              <Cell fill={t.mode === 'dark' ? '#f4f4f6' : '#16181d'} />
              <Cell fill="transparent" />
            </Pie>
          )}
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-x-0 bottom-[8%] flex flex-col items-center pointer-events-none">
        <span className={`text-2xl font-semibold tabular-nums ${t.title}`}>{format(value)}</span>
        {label && <span className={`text-[10px] uppercase tracking-wider ${t.muted}`}>{label}</span>}
      </div>
      <div className={`absolute inset-x-[8%] bottom-0 flex justify-between text-[10px] tabular-nums ${t.muted}`}>
        <span>0</span>
        <span>{format(max)}</span>
      </div>
    </div>
  )
}

/**
 * Sortable table / matrix with optional in-cell data bars.
 * columns: [{ key, label, align, format, bar, colorIndex }]
 */
export function MatrixTable({ columns, rows, maxHeight = 320, onRowClick, selectedKey, rowKey = 'name' }) {
  const t = usePbi()
  const [sort, setSort] = useState({ key: null, dir: 'desc' })
  const sorted = useMemo(() => {
    if (!sort.key) return rows || []
    return [...(rows || [])].sort((a, b) => {
      const av = a[sort.key], bv = b[sort.key]
      const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av ?? '').localeCompare(String(bv ?? ''))
      return sort.dir === 'asc' ? cmp : -cmp
    })
  }, [rows, sort])
  const maxes = useMemo(() => {
    const m = {}
    for (const c of columns) if (c.bar) m[c.key] = Math.max(1, ...(rows || []).map((r) => Number(r[c.key]) || 0))
    return m
  }, [columns, rows])

  if (!rows?.length) return <EmptyVisual height={140} />

  return (
    <div className="overflow-auto" style={{ maxHeight }}>
      <table className="w-full text-xs border-collapse">
        <thead className={`sticky top-0 ${t.mode === 'dark' ? 'bg-[#1e293b]' : 'bg-white'}`}>
          <tr className={`border-b-2 ${t.divider}`}>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                className={`py-2 px-2 font-semibold whitespace-nowrap ${t.sub} ${c.align === 'right' ? 'text-right' : 'text-left'}`}
              >
                <button
                  className="inline-flex items-center gap-1 hover:underline"
                  onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key && s.dir === 'desc' ? 'asc' : 'desc' }))}
                >
                  {c.label}
                  {sort.key === c.key && <span aria-hidden="true">{sort.dir === 'asc' ? '▲' : '▼'}</span>}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr
              key={r[rowKey] ?? i}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={`border-b ${t.divider} ${onRowClick ? `cursor-pointer ${t.hover}` : ''} ${selectedKey != null && r[rowKey] === selectedKey ? (t.mode === 'dark' ? 'bg-slate-700/50' : 'bg-[#EFF6FC]') : ''}`}
            >
              {columns.map((c) => {
                const raw = r[c.key]
                const shown = c.render ? c.render(r) : c.format ? c.format(raw, r) : raw ?? '—'
                return (
                  <td key={c.key} className={`py-1.5 px-2 ${t.text} ${c.align === 'right' ? 'text-right tabular-nums' : ''}`}>
                    {c.bar ? (
                      <div className="flex items-center gap-2 justify-end">
                        <div className="flex-1 h-2.5 min-w-[40px] rounded-sm overflow-hidden" style={{ background: t.chart.track }}>
                          <div className="h-full rounded-sm" style={{ width: `${((Number(raw) || 0) / maxes[c.key]) * 100}%`, background: t.series[c.colorIndex ?? 0] }} />
                        </div>
                        <span className="w-12 text-right tabular-nums">{shown}</span>
                      </div>
                    ) : shown}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Share bars (reference: "Target Sales Breakdown") — one row per category:
 * name, a filled bar with a hatched remainder, then "share% · value".
 * Click a row to cross-highlight.
 */
export function ShareBars({ data, onSelect, selected, maxRows = 6, valueFormat = fmtNum, colorIndex }) {
  const t = usePbi()
  const rows = useMemo(() => {
    const sorted = [...(data || [])].sort((a, b) => b.value - a.value)
    if (sorted.length <= maxRows) return sorted
    const rest = sorted.slice(maxRows - 1).reduce((s, r) => s + r.value, 0)
    return [...sorted.slice(0, maxRows - 1), { name: 'Other', value: rest }]
  }, [data, maxRows])
  const total = rows.reduce((s, r) => s + r.value, 0)
  if (!total) return <EmptyVisual height={160} />
  const hatch = t.mode === 'dark'
    ? 'repeating-linear-gradient(135deg, rgba(255,255,255,0.07) 0 2px, transparent 2px 6px)'
    : 'repeating-linear-gradient(135deg, #E4E2DC 0 2px, transparent 2px 6px)'
  return (
    <ul className="space-y-3.5">
      {rows.map((r, i) => {
        const share = (r.value / total) * 100
        const dim = selected && selected !== 'all' && r.name !== selected
        const color = t.series[colorIndex ?? i % t.series.length]
        return (
          <li key={r.name} className={dim ? 'opacity-35' : ''}>
            <button type="button" disabled={!onSelect} onClick={() => onSelect?.(r.name)} className="w-full text-left">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="w-0.5 h-3.5 rounded-full" style={{ background: color }} />
                <span className={`text-xs font-medium truncate capitalize ${t.text}`}>{r.name}</span>
              </div>
              <div className="h-3 rounded-full overflow-hidden flex" style={{ backgroundImage: hatch }}>
                <div className="h-full rounded-full" style={{ width: `${Math.max(share, 1.5)}%`, background: color }} />
              </div>
              <p className={`text-[11px] mt-1 tabular-nums ${t.muted}`}>
                <span className={`font-semibold ${t.text}`}>{share.toFixed(1)}%</span> · {valueFormat(r.value)}
              </p>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Block columns (reference: "Where Your Money Sits") — tall rounded blocks
 * whose widths are each category's share, labelled inside with % and name.
 * Best for 2–5 parts of a whole.
 */
export function BlockShare({ data, height = 190, onSelect, selected }) {
  const t = usePbi()
  const rows = (data || []).filter((d) => d.value > 0)
  const total = rows.reduce((s, r) => s + r.value, 0)
  if (!total) return <EmptyVisual height={height} />
  return (
    <div className="flex gap-1.5" style={{ height }}>
      {rows.map((r, i) => {
        const share = (r.value / total) * 100
        const color = t.series[r.colorIndex ?? i]
        const dim = selected && selected !== 'all' && r.name !== selected
        return (
          <button
            key={r.name}
            type="button"
            disabled={!onSelect}
            onClick={() => onSelect?.(r.name)}
            title={`${r.name}: ${fmtNum(r.value)} (${share.toFixed(1)}%)`}
            className={`relative rounded-2xl p-3 flex flex-col justify-between text-left text-white min-w-[44px] transition-opacity ${dim ? 'opacity-30' : ''}`}
            style={{ flexGrow: Math.max(share, 6), flexBasis: 0, background: color }}
          >
            <span className="text-lg font-semibold tabular-nums leading-none drop-shadow-sm">{share.toFixed(0)}%</span>
            <span className="text-[11px] font-medium capitalize truncate drop-shadow-sm">{r.name}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * Daily activity grid (reference: "Month by Month") — one rounded tile per
 * day, a single-hue sequential ramp (light → strong) by count.
 */
export function ActivityGrid({ data, colorIndex = 0, label = 'events' }) {
  const t = usePbi()
  const max = Math.max(0, ...(data || []).map((d) => d.count))
  if (!data?.length) return <EmptyVisual height={160} />
  const color = t.series[colorIndex]
  const step = (v) => (max === 0 || v === 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)))
  const alpha = [0, 0.25, 0.45, 0.7, 1]
  return (
    <div>
      <div className="grid grid-cols-7 gap-1.5">
        {data.map((d) => {
          const s = step(d.count)
          const strong = s >= 3
          return (
            <div
              key={d.date}
              title={`${shortDate(d.date)}: ${d.count} ${label}`}
              className="h-9 rounded-lg flex items-center justify-center"
              style={{ background: s ? `color-mix(in srgb, ${color} ${alpha[s] * 100}%, ${t.chart.surface})` : t.chart.track }}
            >
              <span className={`text-[10px] tabular-nums leading-none ${d.count ? 'font-semibold' : ''} ${strong ? 'text-white' : d.count ? t.text : t.muted}`}>
                {d.count || new Date(d.date).getDate()}
              </span>
            </div>
          )
        })}
      </div>
      <div className={`flex items-center justify-end gap-1 mt-2 text-[10px] ${t.muted}`}>
        Less
        {alpha.map((a, i) => (
          <span key={i} className="w-3 h-3 rounded" style={{ background: i ? `color-mix(in srgb, ${color} ${a * 100}%, ${t.chart.surface})` : t.chart.track }} />
        ))}
        More
      </div>
    </div>
  )
}

/** Loading placeholder for a whole report page. */
export function ReportSkeleton() {
  const t = usePbi()
  return (
    <div className="space-y-3 animate-pulse">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => <div key={i} className={`${t.tile} h-[124px]`} />)}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className={`${t.tile} h-72 lg:col-span-2`} />
        <div className={`${t.tile} h-72`} />
      </div>
    </div>
  )
}
