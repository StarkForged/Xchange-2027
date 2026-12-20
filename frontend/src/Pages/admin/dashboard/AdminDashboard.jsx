import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Users, Package, Handshake, Star, Flag, HeartPulse, ShieldCheck, UserPlus, Activity, Ban,
  EyeOff, Sparkles, Store, BadgeCheck, Timer, XCircle, Percent, IndianRupee, Gavel, Download,
  ArrowUpRight, ShieldAlert, Clock,
} from 'lucide-react'
import {
  getAnalyticsOverviewAPI, getUserAnalyticsAPI, getListingAnalyticsAPI,
  getTransactionAnalyticsAPI, getReviewAnalyticsAPI, getReportAnalyticsAPI,
  getTrustAnalyticsAPI, getMarketplaceHealthAPI, getActivityFeedAPI,
  getInsightsAPI, exportDataAPI,
} from '../../../api/admin.api'
import useDashboardFilters from '../../../Store/dashboardFilters.Store'
import { PbiThemeContext, THEMES } from '../../../Components/powerbi/pbiTheme'
import {
  ReportHeader, PageTabs, Slicer, DropdownSlicer, SlicerBar, FilterPane, KpiCard, VisualCard,
  TrendVisual, ColumnVisual, BarVisual, DonutVisual, GaugeVisual, MatrixTable, ShareBars,
  BlockShare, ActivityGrid, ReportSkeleton,
} from '../../../Components/powerbi/PbiVisuals'
import { IndiaTileMap, FunnelVisual, PriceRangeVisual, WeekHeatmap } from '../../../Components/powerbi/PbiGeoVisuals'
import { mapTableRows, heatmapTableRows } from '../../../Components/powerbi/pbiGeo'
import {
  DATE_RANGES, fmtNum, fmtINR, fmtPct, lastDays, sumKey, periodDelta, timeAgo,
} from '../../../Components/powerbi/pbiUtils'

// ═══════════════════════════════════════════════════════════════════════════
// Admin Analytics — Power BI–style report (dark theme)
//
// Every number still comes from the Phase 12E analytics/dashboard services
// (backend/src/Services/analytics.service.js, dashboard.service.js). The
// report requests them with the slicers as query params:
//   • Period (7D–1Y) asks for ?days= twice the range, so every period has a
//     full previous period for its delta; charts show the latest half.
//   • Category is sent as ?category= and filters every listing-based figure
//     (listings, deals, reviews and reports on those listings). Users and
//     trust have no category and stay platform-wide. Category breakdowns
//     stay complete so the selected category can be cross-highlighted.
// ═══════════════════════════════════════════════════════════════════════════

const theme = THEMES.dark
const SCOPE = 'admin'

const PAGES = [
  { key: 'overview',     label: 'Executive summary' },
  { key: 'users',        label: 'Users' },
  { key: 'listings',     label: 'Listings' },
  { key: 'transactions', label: 'Transactions' },
  { key: 'reviews',      label: 'Reviews' },
  { key: 'reports',      label: 'Reports' },
  { key: 'trust',        label: 'Trust & safety' },
]

// Admin-only periods: the analytics API serves up to 730 days, so 1Y still
// has a full previous year to compare against. (The member page keeps 7–30D.)
const ADMIN_RANGES = [...DATE_RANGES, { value: 90, label: '90D' }, { value: 365, label: '1Y' }]
const MAX_API_DAYS = 730
const CALENDAR_MAX_DAYS = 35

const ic = (Icon) => <Icon className="w-4 h-4" strokeWidth={2} />

// Merge several { date, count } series into one row per day for multi-line charts.
function mergeSeries(map) {
  const keys = Object.keys(map)
  const base = map[keys[0]] || []
  return base.map((row, i) => {
    const out = { date: row.date }
    for (const k of keys) out[k] = map[k]?.[i]?.count ?? 0
    return out
  })
}

// Shown on report pages whose figures have no category dimension.
const PlatformWideNote = ({ category }) => (
  <p className="rounded-2xl bg-white/[0.04] px-4 py-2.5 text-xs text-zinc-400">
    The <span className="text-zinc-200 font-medium">{category}</span> category filter doesn't apply here — user and trust figures are platform-wide.
  </p>
)

const Grid = ({ children }) => <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">{children}</div>
// With the Filters pane open the report column is ~250px narrower, so wide
// KPI rows (5–6 cards) wait for 2xl before going single-row; titles stay readable.
const KpiRow = ({ children, cols = 'xl:grid-cols-6' }) => {
  const paneOpen = useDashboardFilters((s) => s.admin.filterPaneOpen)
  // Literal class names so Tailwind generates them.
  const PANE_OPEN = { 'xl:grid-cols-6': '2xl:grid-cols-6', 'xl:grid-cols-5': '2xl:grid-cols-5' }
  const cls = paneOpen ? (PANE_OPEN[cols] ?? cols) : cols
  return <div className={`grid grid-cols-2 md:grid-cols-3 ${cls} gap-4`}>{children}</div>
}

// ── Overview widgets ──────────────────────────────────────────────────────────

const MAP_TABLE_COLUMNS = [
  { key: 'state', label: 'State' }, { key: 'listings', label: 'Listings', align: 'right' },
  { key: 'active', label: 'Active', align: 'right' }, { key: 'deals', label: 'Deals', align: 'right' },
  { key: 'avgPrice', label: 'Avg price', align: 'right' }, { key: 'topCity', label: 'Top city' },
]
const FUNNEL_TABLE_COLUMNS = [{ key: 'stage', label: 'Stage' }, { key: 'value', label: 'Listings', align: 'right' }]

function MapVisual({ listings, inCat, className = 'xl:col-span-12' }) {
  const rows = listings?.charts.byState
  return (
    <VisualCard
      title="Marketplace map"
      subtitle={`Listings, deals and prices by state · hover for details, click to pin${inCat}`}
      className={className}
      table={{ columns: MAP_TABLE_COLUMNS, rows: mapTableRows(rows) }}
      exportName="listings-by-state"
    >
      {(h) => <IndiaTileMap data={rows} colorIndex={0} height={Math.max(h, 420)} />}
    </VisualCard>
  )
}

function DealFunnelVisual({ transactions, inCat, className = 'xl:col-span-4' }) {
  return (
    <VisualCard
      title="Deal funnel"
      subtitle={`From listing to review · all time${inCat}`}
      className={className}
      table={{ columns: FUNNEL_TABLE_COLUMNS, rows: transactions?.charts.funnel || [] }}
      exportName="deal-funnel"
    >
      <FunnelVisual data={transactions?.charts.funnel} colorIndex={1} />
    </VisualCard>
  )
}

function HealthVisual({ health }) {
  if (!health) return null
  return (
    <VisualCard title="Marketplace health" subtitle="Transactions, activity, moderation and trust, blended" className="xl:col-span-4">
      <GaugeVisual value={health.score} max={100} target={85} label={health.label} format={(v) => `${v}%`} height={170} />
      <ul className="mt-4 space-y-2">
        {health.reasons?.map((r) => (
          <li key={r} className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed">
            <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#9887ef] flex-shrink-0" />
            {r}
          </li>
        ))}
      </ul>
    </VisualCard>
  )
}

function InsightsVisual({ insights }) {
  return (
    <VisualCard title="Smart narrative" subtitle="Auto-generated from this period's activity" className="xl:col-span-4">
      {!insights?.length ? (
        <p className="text-xs text-zinc-500">Not enough activity yet to generate insights.</p>
      ) : (
        <ol className="space-y-3">
          {insights.map((text, i) => (
            <li key={i} className="flex items-start gap-3 text-[13px] text-zinc-300 leading-relaxed">
              <span className="w-6 h-6 rounded-full bg-[#9887ef]/15 text-[#b9adff] flex items-center justify-center flex-shrink-0 text-[11px] font-semibold">{i + 1}</span>
              {text}
            </li>
          ))}
        </ol>
      )}
    </VisualCard>
  )
}

const ACTIVITY_LABEL = {
  moderation: 'Moderation', report: 'Report', review: 'Review', transaction: 'Deal', trust: 'Trust',
}

function ActivityVisual({ events }) {
  const rows = (events || []).map((e, i) => ({
    id: i, type: ACTIVITY_LABEL[e.type] || e.type, message: e.message, when: timeAgo(e.createdAt), createdAt: e.createdAt,
  }))
  return (
    <VisualCard
      title="Live activity"
      subtitle="Latest platform events"
      className="xl:col-span-12"
      table={{ columns: [{ key: 'type', label: 'Type' }, { key: 'message', label: 'Event' }, { key: 'when', label: 'When' }], rows }}
      exportName="admin-activity"
    >
      {!rows.length ? (
        <p className="text-xs text-zinc-500">No recent activity.</p>
      ) : (
        <ul className="space-y-1 max-h-[300px] overflow-y-auto pr-1 -mx-2">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-white/[0.03]">
              <span className="text-[10px] font-semibold px-2 py-1 rounded-full bg-white/[0.06] text-zinc-300 w-[84px] text-center flex-shrink-0">{r.type}</span>
              <span className="text-xs text-zinc-200 leading-snug flex-1 min-w-0">{r.message}</span>
              <span className="text-[11px] text-zinc-500 flex-shrink-0">{r.when}</span>
            </li>
          ))}
        </ul>
      )}
    </VisualCard>
  )
}

const QUICK_ACTIONS = [
  { label: 'Verify sellers',  to: '/admin/users?verified=false',     icon: BadgeCheck },
  { label: 'Open reports',    to: '/admin/reports?status=submitted', icon: Flag },
  { label: 'Listings',        to: '/admin/listings',                 icon: Package },
  { label: 'Users',           to: '/admin/users',                    icon: Users },
]

const EXPORT_TYPES = ['users', 'listings', 'reports', 'reviews', 'transactions']

function ActionsVisual() {
  const [busy, setBusy] = useState(null)
  const handleExport = async (type) => {
    setBusy(type)
    try { await exportDataAPI(type) } catch { /* network hiccup — the user can retry */ }
    finally { setBusy(null) }
  }
  return (
    <VisualCard title="Quick actions" className="xl:col-span-4">
      <div className="grid grid-cols-2 gap-2">
        {QUICK_ACTIONS.map((a) => (
          <Link key={a.label} to={a.to} className="group/qa rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] p-3 flex flex-col gap-3 transition-colors">
            <span className="flex items-center justify-between">
              <a.icon className="w-4 h-4 text-[#b9adff]" />
              <ArrowUpRight className="w-3.5 h-3.5 text-zinc-500 group-hover/qa:text-white transition-colors" />
            </span>
            <span className="text-xs font-medium text-zinc-200">{a.label}</span>
          </Link>
        ))}
      </div>
      <p className="text-[11px] text-zinc-500 mt-4 mb-2">Export as CSV</p>
      <div className="flex flex-wrap gap-1.5">
        {EXPORT_TYPES.map((type) => (
          <button
            key={type}
            onClick={() => handleExport(type)}
            disabled={busy === type}
            className="inline-flex items-center gap-1 text-[11px] font-medium capitalize px-2.5 h-7 rounded-full bg-white/[0.04] border border-white/[0.08] text-zinc-300 hover:bg-white/[0.08] disabled:opacity-50"
          >
            <Download className="w-3 h-3" />
            {busy === type ? 'Exporting…' : type}
          </button>
        ))}
      </div>
    </VisualCard>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function AdminDashboard() {
  const filters = useDashboardFilters((s) => s[SCOPE])
  const setFilter = useDashboardFilters((s) => s.setFilter)
  const resetFilters = useDashboardFilters((s) => s.resetFilters)
  const { range, category, page, filterPaneOpen } = filters
  const set = (k) => (v) => setFilter(SCOPE, k, v)
  // Cross-highlight: clicking the selected mark again clears it, like Power BI.
  const toggleCategory = (name) => setFilter(SCOPE, 'category', category === name ? 'all' : name)

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [data, setData] = useState({})
  const [refreshedAt, setRefreshedAt] = useState(null)

  const [reloadKey, setReloadKey] = useState(0)
  const reload = (isRefresh) => {
    if (isRefresh) setRefreshing(true)
    else { setLoading(true); setError('') }
    setReloadKey((k) => k + 1)
  }

  // Which slicer values the data on screen was fetched for. While a new
  // request is in flight the old figures stay visible, marked as refreshing.
  const filterKey = `${range}|${category}`

  useEffect(() => {
    let cancelled = false
    const params = {
      days: Math.min(range * 2, MAX_API_DAYS),
      category: category === 'all' ? undefined : category,
    }
    const load = async () => {
      try {
        const [overview, users, listings, transactions, reviews, reports, trust, health, activity, insights] =
          await Promise.all([
            getAnalyticsOverviewAPI(params), getUserAnalyticsAPI(params), getListingAnalyticsAPI(params),
            getTransactionAnalyticsAPI(params), getReviewAnalyticsAPI(params), getReportAnalyticsAPI(params),
            getTrustAnalyticsAPI(params), getMarketplaceHealthAPI(), getActivityFeedAPI(20), getInsightsAPI(),
          ])
        if (cancelled) return
        setData({ key: `${range}|${category}`, overview, users, listings, transactions, reviews, reports, trust, health, activity: activity.events, insights: insights.insights })
        setRefreshedAt(new Date())
        setError('')
      } catch (e) {
        if (!cancelled) setError(e?.response?.data?.message || e.message || 'Failed to load analytics')
      } finally {
        if (!cancelled) { setLoading(false); setRefreshing(false) }
      }
    }
    load()
    return () => { cancelled = true }
  }, [reloadKey, range, category])

  const stale = !!data.key && data.key !== filterKey
  const { overview, users, listings, transactions, reviews, reports, trust, health, activity, insights } = data

  // ── Period-sliced series ──
  const series = useMemo(() => ({
    registrations: users?.charts.registrations || [],
    listingsCreated: listings?.charts.listingsCreatedOverTime || [],
    completed: transactions?.charts.transactionsOverTime || [],
    cancelled: transactions?.charts.cancelledOverTime || [],
    reports: reports?.charts.overTime || [],
    trust: trust?.charts.trustGrowth || [],
  }), [users, listings, transactions, reports, trust])

  const sl = (k) => lastDays(series[k], range)
  const delta = (k) => periodDelta(series[k], range)
  const rangeLabel = ADMIN_RANGES.find((r) => r.value === range)?.label ?? `${range}D`
  const deltaLabel = `vs prev ${rangeLabel}`
  // Suffix for visuals the Category slicer filters (listing-based figures).
  const catOn = category !== 'all'
  const inCat = catOn ? ` · ${category}` : ''
  const todayNote = (item) => (range === 30 && item?.today != null ? `${item.today >= 0 ? '+' : ''}${item.today} today` : undefined)

  const categoryOptions = useMemo(
    () => (listings?.charts.listingsByCategory || []).map((c) => ({ value: c.name, label: `${c.name} (${c.value})` })),
    [listings]
  )
  const categoryRows = useMemo(() => {
    const views = new Map((listings?.charts.mostViewedCategories || []).map((c) => [c.name, c.value]))
    return (listings?.charts.listingsByCategory || []).map((c) => ({
      name: c.name, listings: c.value, views: views.get(c.name) ?? null,
      viewsPer: views.has(c.name) && c.value ? Math.round(views.get(c.name) / c.value) : null,
    }))
  }, [listings])
  const selectedCat = category !== 'all' ? categoryRows.find((c) => c.name === category) : null

  const filterList = [
    { label: 'Period', value: `last ${range} days`, defaultLabel: 'last 30 days', active: range !== 30, onClear: () => set('range')(30) },
    { label: 'Category', value: category, active: category !== 'all', onClear: () => set('category')('all') },
  ]

  return (
    <PbiThemeContext.Provider value={theme}>
      <div className="space-y-5 max-w-[1500px]">
        <ReportHeader
          title="Marketplace analytics"
          subtitle="Xchange platform report · live from the analytics service"
          refreshedAt={refreshedAt}
          onRefresh={() => reload(true)}
          refreshing={refreshing || stale}
          filterPaneOpen={filterPaneOpen}
          onToggleFilters={() => set('filterPaneOpen')(!filterPaneOpen)}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageTabs tabs={PAGES} active={page} onChange={set('page')} />
          <SlicerBar>
            <Slicer label="Period" options={ADMIN_RANGES} value={range} onChange={set('range')} />
            <DropdownSlicer label="Category" options={categoryOptions} value={category} onChange={set('category')} allLabel="All categories" />
          </SlicerBar>
        </div>

        {error && (
          <div className="rounded-3xl border border-rose-500/30 bg-rose-500/10 px-5 py-4 flex items-center justify-between gap-3">
            <p className="text-sm text-rose-300">{error}</p>
            <button onClick={() => reload(false)} className="text-xs font-medium px-4 h-8 rounded-full bg-rose-500/20 text-rose-200 hover:bg-rose-500/30">Try again</button>
          </div>
        )}

        <div className="flex flex-col-reverse xl:flex-row gap-4 items-start">
          <div className="flex-1 min-w-0 w-full space-y-4">
            {loading ? <ReportSkeleton /> : !error && (
              <>
                {/* ══ Executive summary ══ */}
                {page === 'overview' && overview && (
                  <>
                    <KpiRow>
                      <KpiCard hero label="Total users" value={fmtNum(overview.totalUsers.value)} icon={ic(Users)} color={theme.series[0]}
                        delta={delta('registrations')} deltaLabel={deltaLabel} footnote={todayNote(overview.totalUsers)} spark={sl('registrations')} />
                      <KpiCard label="Total listings" value={fmtNum(overview.totalListings.value)} icon={ic(Package)} color={theme.series[1]}
                        delta={delta('listingsCreated')} deltaLabel={deltaLabel} footnote={todayNote(overview.totalListings)} spark={sl('listingsCreated')} />
                      <KpiCard label="Deals done" value={fmtNum(overview.successfulTransactions.value)} icon={ic(Handshake)} color={theme.series[2]}
                        delta={delta('completed')} deltaLabel={deltaLabel} footnote={todayNote(overview.successfulTransactions)} spark={sl('completed')} />
                      <KpiCard label="Total reviews" value={fmtNum(overview.totalReviews.value)} icon={ic(Star)} color={theme.series[4]}
                        footnote={overview.totalReviews.today != null ? `${overview.totalReviews.today >= 0 ? '+' : ''}${overview.totalReviews.today} today` : undefined} />
                      <KpiCard label="Active reports" value={fmtNum(overview.activeReports.value)} icon={ic(Flag)} color={theme.series[5]}
                        delta={delta('reports')} deltaLabel={deltaLabel} positiveIsGood={false} footnote={todayNote(overview.activeReports)} spark={sl('reports')} />
                      <KpiCard label="Under review" value={fmtNum(overview.listingsUnderReview.value)} icon={ic(EyeOff)} color={theme.series[3]}
                        footnote={`${fmtNum(overview.suspendedUsers.value)} suspended users`} />
                    </KpiRow>

                    {selectedCat && (
                      <KpiRow cols="xl:grid-cols-4">
                        <KpiCard label={`${selectedCat.name} · listings`} value={fmtNum(selectedCat.listings)} color={theme.series[0]}
                          footnote={`${fmtPct((selectedCat.listings / Math.max(1, sumKey(categoryRows, 'listings'))) * 100, 1)} of all listings`} />
                        <KpiCard label={`${selectedCat.name} · views`} value={selectedCat.views != null ? fmtNum(selectedCat.views) : '—'} color={theme.series[1]}
                          footnote={selectedCat.views == null ? 'Not in the top-viewed categories' : `${fmtNum(selectedCat.viewsPer)} views per listing`} />
                      </KpiRow>
                    )}

                    <Grid>
                      <VisualCard
                        title="Platform activity"
                        subtitle={`Sign-ups, new listings and completed deals · last ${range} days${catOn ? ` · listings & deals in ${category}` : ''}`}
                        className="xl:col-span-8"
                        table={{
                          columns: [{ key: 'date', label: 'Date' }, { key: 'registrations', label: 'Sign-ups', align: 'right' }, { key: 'listings', label: 'New listings', align: 'right' }, { key: 'deals', label: 'Deals', align: 'right' }],
                          rows: mergeSeries({ registrations: sl('registrations'), listings: sl('listingsCreated'), deals: sl('completed') }),
                        }}
                        exportName="platform-activity"
                      >
                        {(h) => (
                          <TrendVisual
                            height={h}
                            data={mergeSeries({ registrations: sl('registrations'), listings: sl('listingsCreated'), deals: sl('completed') })}
                            series={[
                              { key: 'registrations', name: 'Sign-ups', colorIndex: 0 },
                              { key: 'listings', name: 'New listings', colorIndex: 1 },
                              { key: 'deals', name: 'Completed deals', colorIndex: 2 },
                            ]}
                          />
                        )}
                      </VisualCard>
                      <HealthVisual health={health} />

                      <MapVisual listings={listings} inCat={inCat} />

                      <VisualCard
                        title="Listings by category"
                        subtitle="Click a category to highlight it everywhere"
                        className="xl:col-span-4"
                        table={{ columns: [{ key: 'name', label: 'Category' }, { key: 'value', label: 'Listings', align: 'right' }], rows: listings?.charts.listingsByCategory || [] }}
                      >
                        <ShareBars data={listings?.charts.listingsByCategory} onSelect={toggleCategory} selected={category} colorIndex={0} />
                      </VisualCard>
                      <VisualCard
                        title="Listing status"
                        subtitle={catOn ? `Share of ${category} listings` : 'Share of all listings'}
                        className="xl:col-span-5"
                        table={{ columns: [{ key: 'name', label: 'Status' }, { key: 'value', label: 'Listings', align: 'right' }], rows: listings?.charts.statusDistribution || [] }}
                      >
                        <BlockShare data={listings?.charts.statusDistribution} height={380} />
                      </VisualCard>
                      <VisualCard
                        title="Open reports by priority"
                        subtitle={catOn ? `Reports on ${category} listings` : undefined}
                        className="xl:col-span-3"
                        table={{ columns: [{ key: 'name', label: 'Priority' }, { key: 'value', label: 'Reports', align: 'right' }], rows: reports?.charts.priorityDistribution || [] }}
                      >
                        {(h) => <ColumnVisual xKey="name" height={Math.max(h, 360)} data={reports?.charts.priorityDistribution} series={[{ key: 'value', name: 'Reports', colorIndex: 2 }]} />}
                      </VisualCard>

                      <DealFunnelVisual transactions={transactions} inCat={inCat} />
                      <InsightsVisual insights={insights} />
                      <ActionsVisual />
                      <ActivityVisual events={activity} />
                    </Grid>
                  </>
                )}

                {/* ══ Users ══ */}
                {page === 'users' && users && (
                  <>
                    {catOn && <PlatformWideNote category={category} />}
                    <KpiRow cols="xl:grid-cols-4">
                      <KpiCard hero label="New users" value={fmtNum(sumKey(sl('registrations')))} icon={ic(UserPlus)}
                        delta={delta('registrations')} deltaLabel={deltaLabel} footnote={`${users.cards.newToday} today · last ${range} days`} spark={sl('registrations')} />
                      <KpiCard label="Buyers" value={fmtNum(users.cards.totalBuyers)} icon={ic(Users)} color={theme.series[0]} />
                      <KpiCard label="Sellers" value={fmtNum(users.cards.totalSellers)} icon={ic(Store)} color={theme.series[1]}
                        footnote={`${fmtPct((users.cards.verifiedSellers / Math.max(1, users.cards.totalSellers)) * 100)} verified`} />
                      <KpiCard label="Active today" value={fmtNum(users.cards.activeToday)} icon={ic(Activity)} color={theme.series[2]}
                        footnote={`${users.cards.suspended} suspended · ${users.cards.banned} banned`} />
                    </KpiRow>
                    <Grid>
                      <VisualCard title="Registrations" subtitle={`Daily sign-ups · last ${range} days`} className="xl:col-span-8"
                        table={{ columns: [{ key: 'date', label: 'Date' }, { key: 'count', label: 'Sign-ups', align: 'right' }], rows: sl('registrations') }}>
                        {(h) => <TrendVisual height={h} data={sl('registrations')} series={[{ key: 'count', name: 'Sign-ups', colorIndex: 0 }]} />}
                      </VisualCard>
                      <VisualCard title="Sign-up calendar" subtitle={`Each tile is one day · last ${Math.min(range, CALENDAR_MAX_DAYS)} days`} className="xl:col-span-4">
                        <ActivityGrid data={sl('registrations').slice(-CALENDAR_MAX_DAYS)} label="sign-ups" />
                      </VisualCard>
                      <VisualCard title="When members chat" subtitle={`Messages by weekday and hour (IST) · last ${range} days`} className="xl:col-span-12"
                        table={{ columns: [{ key: 'day', label: 'Day' }, { key: 'hour', label: 'Hour' }, { key: 'count', label: 'Messages', align: 'right' }], rows: heatmapTableRows(users.charts.activityHeatmap) }}
                        exportName="chat-activity-heatmap">
                        <WeekHeatmap data={users.charts.activityHeatmap} colorIndex={1} />
                      </VisualCard>
                      <VisualCard title="Buyers vs sellers" className="xl:col-span-4"
                        table={{ columns: [{ key: 'name', label: 'Role' }, { key: 'value', label: 'Users', align: 'right' }], rows: users.charts.roleRatio }}>
                        <BlockShare data={users.charts.roleRatio} height={180} />
                      </VisualCard>
                      <VisualCard title="Seller verification" className="xl:col-span-4"
                        table={{ columns: [{ key: 'name', label: 'Status' }, { key: 'value', label: 'Sellers', align: 'right' }], rows: users.charts.verificationDistribution }}>
                        <DonutVisual data={users.charts.verificationDistribution} centerLabel="Sellers" height={190} />
                      </VisualCard>
                      <VisualCard title="Trust tiers" subtitle="Public trust badge across members" className="xl:col-span-4"
                        table={{ columns: [{ key: 'name', label: 'Tier' }, { key: 'value', label: 'Members', align: 'right' }], rows: users.charts.trustTierDistribution }}>
                        <BarVisual data={users.charts.trustTierDistribution} colorIndex={0} />
                      </VisualCard>
                    </Grid>
                  </>
                )}

                {/* ══ Listings ══ */}
                {page === 'listings' && listings && (
                  <>
                    <KpiRow>
                      <KpiCard hero label="New listings" value={fmtNum(sumKey(sl('listingsCreated')))} icon={ic(Package)}
                        delta={delta('listingsCreated')} deltaLabel={deltaLabel} footnote={`last ${range} days`} spark={sl('listingsCreated')} />
                      <KpiCard label="Active" value={fmtNum(listings.cards.active)} color={theme.series[0]} />
                      <KpiCard label="Sold" value={fmtNum(listings.cards.sold)} color={theme.series[1]} />
                      <KpiCard label="Under review" value={fmtNum(listings.cards.underReview)} color={theme.series[3]} />
                      <KpiCard label="Featured" value={fmtNum(listings.cards.featured)} icon={ic(Sparkles)} color={theme.series[4]}
                        footnote={`${fmtNum(listings.cards.removed)} removed`} />
                      <KpiCard label="Average price" value={fmtINR(listings.cards.averagePrice)} icon={ic(IndianRupee)} color={theme.series[2]} />
                    </KpiRow>
                    <Grid>
                      <VisualCard title="Listings created" subtitle={`Per day · last ${range} days${inCat}`} className="xl:col-span-8"
                        table={{ columns: [{ key: 'date', label: 'Date' }, { key: 'count', label: 'Listings', align: 'right' }], rows: sl('listingsCreated') }}>
                        {(h) => <ColumnVisual height={h} data={sl('listingsCreated')} series={[{ key: 'count', name: 'Listings', colorIndex: 1 }]} />}
                      </VisualCard>
                      <VisualCard title="Status split" subtitle={catOn ? category : undefined} className="xl:col-span-4"
                        table={{ columns: [{ key: 'name', label: 'Status' }, { key: 'value', label: 'Listings', align: 'right' }], rows: listings.charts.statusDistribution }}>
                        <DonutVisual data={listings.charts.statusDistribution} centerLabel="Listings" height={200} />
                      </VisualCard>
                      <VisualCard title="Category share" subtitle="Click to cross-highlight" className="xl:col-span-4">
                        <ShareBars data={listings.charts.listingsByCategory} onSelect={toggleCategory} selected={category} />
                      </VisualCard>
                      <VisualCard title="Category matrix" subtitle="Listings and views per category · click a row" className="xl:col-span-8"
                        table={{ columns: [{ key: 'name', label: 'Category' }, { key: 'listings', label: 'Listings' }, { key: 'views', label: 'Views' }, { key: 'viewsPer', label: 'Views per listing' }], rows: categoryRows }}>
                        <MatrixTable
                          rows={categoryRows}
                          onRowClick={(r) => toggleCategory(r.name)}
                          selectedKey={category}
                          columns={[
                            { key: 'name', label: 'Category' },
                            { key: 'listings', label: 'Listings', align: 'right', bar: true, colorIndex: 0, format: fmtNum },
                            { key: 'views', label: 'Views', align: 'right', bar: true, colorIndex: 1, format: (v) => (v == null ? '—' : fmtNum(v)) },
                            { key: 'viewsPer', label: 'Views / listing', align: 'right', format: (v) => (v == null ? '—' : fmtNum(v)) },
                          ]}
                        />
                      </VisualCard>
                      <VisualCard title="Price range by category" subtitle="Lowest, median, average and highest asking price · click to cross-highlight" className="xl:col-span-7"
                        table={{ columns: [{ key: 'name', label: 'Category' }, { key: 'min', label: 'Lowest', align: 'right' }, { key: 'median', label: 'Median', align: 'right' }, { key: 'avg', label: 'Average', align: 'right' }, { key: 'max', label: 'Highest', align: 'right' }, { key: 'count', label: 'Listings', align: 'right' }], rows: listings.charts.priceByCategory || [] }}
                        exportName="price-by-category">
                        <PriceRangeVisual data={listings.charts.priceByCategory} colorIndex={3} onSelect={toggleCategory} selected={category} />
                      </VisualCard>
                      <VisualCard title="Listings by state" subtitle={`Top states${inCat}`} className="xl:col-span-5"
                        table={{ columns: MAP_TABLE_COLUMNS, rows: mapTableRows(listings.charts.byState) }}>
                        <ShareBars data={mapTableRows(listings.charts.byState).map((r) => ({ name: r.state, value: r.listings }))} colorIndex={0} maxRows={6} />
                      </VisualCard>
                    </Grid>
                  </>
                )}

                {/* ══ Transactions ══ */}
                {page === 'transactions' && transactions && (
                  <>
                    <KpiRow cols="xl:grid-cols-4">
                      <KpiCard hero label="Completed deals" value={fmtNum(sumKey(sl('completed')))} icon={ic(Handshake)}
                        delta={delta('completed')} deltaLabel={deltaLabel} footnote={`${fmtNum(transactions.cards.successful)} all time`} spark={sl('completed')} />
                      <KpiCard label="Cancelled deals" value={fmtNum(sumKey(sl('cancelled')))} icon={ic(XCircle)} color={theme.series[2]}
                        delta={delta('cancelled')} deltaLabel={deltaLabel} positiveIsGood={false} footnote={`${fmtNum(transactions.cards.cancelled)} all time`} spark={sl('cancelled')} />
                      <KpiCard label="Completion rate" value={fmtPct(transactions.cards.completionRate, 1)} icon={ic(Percent)} color={theme.series[1]} footnote="All time" />
                      <KpiCard label="Avg. time to complete" value={`${transactions.cards.avgCompletionDays}d`} icon={ic(Timer)} color={theme.series[3]} />
                    </KpiRow>
                    <Grid>
                      <VisualCard title="Completed vs cancelled" subtitle={`Per day · last ${range} days${inCat}`} className="xl:col-span-8"
                        table={{ columns: [{ key: 'date', label: 'Date' }, { key: 'completed', label: 'Completed', align: 'right' }, { key: 'cancelled', label: 'Cancelled', align: 'right' }], rows: mergeSeries({ completed: sl('completed'), cancelled: sl('cancelled') }) }}>
                        {(h) => (
                          <ColumnVisual height={h} data={mergeSeries({ completed: sl('completed'), cancelled: sl('cancelled') })}
                            series={[{ key: 'completed', name: 'Completed', colorIndex: 1 }, { key: 'cancelled', name: 'Cancelled', colorIndex: 2 }]} />
                        )}
                      </VisualCard>
                      <VisualCard title="Completion rate" subtitle={`Target 85%${inCat}`} className="xl:col-span-4">
                        <GaugeVisual value={transactions.cards.completionRate} max={100} target={85} label="Completed" format={(v) => `${Math.round(v)}%`} colorIndex={1} />
                        <div className="mt-5">
                          <BlockShare data={transactions.charts.completionVsCancellation.map((d, i) => ({ ...d, colorIndex: i === 0 ? 1 : 2 }))} height={90} />
                        </div>
                      </VisualCard>
                      <DealFunnelVisual transactions={transactions} inCat={inCat} className="xl:col-span-6" />
                      <VisualCard title="Deals by state" subtitle={`Completed deals, all time${inCat}`} className="xl:col-span-6"
                        table={{ columns: MAP_TABLE_COLUMNS, rows: mapTableRows(listings?.charts.byState) }}>
                        <ShareBars data={mapTableRows(listings?.charts.byState).filter((r) => r.deals > 0).map((r) => ({ name: r.state, value: r.deals }))} colorIndex={1} maxRows={6} />
                      </VisualCard>
                    </Grid>
                  </>
                )}

                {/* ══ Reviews ══ */}
                {page === 'reviews' && reviews && (() => {
                  const dist = reviews.charts.ratingDistribution
                  const five = dist.find((d) => d.name.startsWith('5'))?.value || 0
                  const totalR = sumKey(dist, 'value')
                  return (
                    <>
                      <KpiRow cols="xl:grid-cols-4">
                        <KpiCard hero label="Reviews submitted" value={fmtNum(reviews.cards.submitted)} icon={ic(Star)} />
                        <KpiCard label="Average rating" value={`${reviews.cards.averageRating} / 5`} color={theme.series[4]} />
                        <KpiCard label="Five-star share" value={fmtPct(totalR ? (five / totalR) * 100 : 0)} color={theme.series[1]} />
                        <KpiCard label="Awaiting review" value={fmtNum(reviews.cards.pending)} icon={ic(Clock)} color={theme.series[3]} footnote="Completed deals with no review yet" />
                      </KpiRow>
                      <Grid>
                        <VisualCard title="Rating distribution" subtitle={catOn ? `Reviews on ${category} listings` : undefined} className="xl:col-span-8"
                          table={{ columns: [{ key: 'name', label: 'Rating' }, { key: 'value', label: 'Reviews', align: 'right' }], rows: dist }}>
                          {(h) => <ColumnVisual xKey="name" height={h} data={dist} series={[{ key: 'value', name: 'Reviews', colorIndex: 4 }]} />}
                        </VisualCard>
                        <VisualCard title="Average rating" subtitle={`Target 4.5${inCat}`} className="xl:col-span-4">
                          <GaugeVisual value={reviews.cards.averageRating} max={5} target={4.5} label="out of 5" format={(v) => Number(v).toFixed(1)} colorIndex={4} height={190} />
                        </VisualCard>
                      </Grid>
                    </>
                  )
                })()}

                {/* ══ Reports ══ */}
                {page === 'reports' && reports && (() => {
                  const statusSplit = [
                    { name: 'Open', value: Math.max(reports.cards.open - reports.cards.underReview, 0) },
                    { name: 'In review', value: reports.cards.underReview },
                    { name: 'Resolved', value: reports.cards.resolved },
                    { name: 'Dismissed', value: reports.cards.dismissed },
                  ]
                  return (
                    <>
                      <KpiRow cols="xl:grid-cols-5">
                        <KpiCard hero label="New reports" value={fmtNum(sumKey(sl('reports')))} icon={ic(Flag)}
                          delta={delta('reports')} deltaLabel={deltaLabel} positiveIsGood={false} footnote={`last ${range} days`} spark={sl('reports')} />
                        <KpiCard label="Open" value={fmtNum(reports.cards.open)} color={theme.series[2]} />
                        <KpiCard label="In review" value={fmtNum(reports.cards.underReview)} color={theme.series[3]} />
                        <KpiCard label="Resolved" value={fmtNum(reports.cards.resolved)} color={theme.series[1]} />
                        <KpiCard label="Dismissed" value={fmtNum(reports.cards.dismissed)} color={theme.series[4]} footnote={`${fmtNum(reports.cards.total)} all time`} />
                      </KpiRow>
                      <Grid>
                        <VisualCard title="Reports filed" subtitle={`Per day · last ${range} days${catOn ? ` · reports on ${category} listings` : ''}`} className="xl:col-span-8"
                          table={{ columns: [{ key: 'date', label: 'Date' }, { key: 'count', label: 'Reports', align: 'right' }], rows: sl('reports') }}>
                          {(h) => <TrendVisual height={h} data={sl('reports')} series={[{ key: 'count', name: 'Reports', colorIndex: 2 }]} />}
                        </VisualCard>
                        <VisualCard title="Report pipeline" subtitle={`Where every report sits now${inCat}`} className="xl:col-span-4"
                          table={{ columns: [{ key: 'name', label: 'Status' }, { key: 'value', label: 'Reports', align: 'right' }], rows: statusSplit }}>
                          <DonutVisual data={statusSplit.map((d, i) => ({ ...d, colorIndex: [2, 3, 1, 4][i] }))} centerLabel="Reports" height={200} />
                        </VisualCard>
                        <VisualCard title="Reasons" subtitle={catOn ? category : undefined} className="xl:col-span-6"
                          table={{ columns: [{ key: 'name', label: 'Reason' }, { key: 'value', label: 'Reports', align: 'right' }], rows: reports.charts.byReason }}>
                          <ShareBars data={reports.charts.byReason} colorIndex={2} />
                        </VisualCard>
                        <VisualCard title="Priority" subtitle={catOn ? category : undefined} className="xl:col-span-6"
                          table={{ columns: [{ key: 'name', label: 'Priority' }, { key: 'value', label: 'Reports', align: 'right' }], rows: reports.charts.priorityDistribution }}>
                          {(h) => <ColumnVisual xKey="name" height={Math.min(h, 260)} data={reports.charts.priorityDistribution} series={[{ key: 'value', name: 'Reports', colorIndex: 2 }]} />}
                        </VisualCard>
                      </Grid>
                    </>
                  )
                })()}

                {/* ══ Trust & safety ══ */}
                {page === 'trust' && trust && (
                  <>
                    {catOn && <PlatformWideNote category={category} />}
                    <KpiRow cols="xl:grid-cols-5">
                      <KpiCard hero label="Average trust" value={`${trust.cards.averageTrust}`} icon={ic(ShieldCheck)} footnote="Out of 100, all members" />
                      <KpiCard label="Net trust change" value={`${sumKey(sl('trust'), 'netDelta') >= 0 ? '+' : ''}${fmtNum(Math.round(sumKey(sl('trust'), 'netDelta')))}`} icon={ic(HeartPulse)} color={theme.series[1]}
                        delta={periodDelta(series.trust, range, 'netDelta')} deltaLabel={deltaLabel} footnote={`last ${range} days`} />
                      <KpiCard label="Verified members" value={fmtNum(trust.cards.verifiedMembers)} icon={ic(BadgeCheck)} color={theme.series[0]} />
                      <KpiCard label="Critical cases" value={fmtNum(trust.cards.criticalModerationCases)} icon={ic(ShieldAlert)} color={theme.series[2]}
                        footnote={`${trust.cards.appealsPending} appeals pending`} />
                      <KpiCard label="Permanent bans" value={fmtNum(trust.cards.permanentBans)} icon={ic(Ban)} color={theme.series[5]} />
                    </KpiRow>
                    <Grid>
                      <VisualCard title="Trust growth" subtitle={`Net trust score change per day · last ${range} days`} className="xl:col-span-8"
                        table={{ columns: [{ key: 'date', label: 'Date' }, { key: 'netDelta', label: 'Net change', align: 'right' }], rows: sl('trust') }}>
                        {(h) => <ColumnVisual height={h} data={sl('trust')} signed series={[{ key: 'netDelta', name: 'Net change' }]} />}
                      </VisualCard>
                      <VisualCard title="Average marketplace trust" subtitle="Target 70" className="xl:col-span-4">
                        <GaugeVisual value={trust.cards.averageTrust} max={100} target={70} label="out of 100" height={190} />
                      </VisualCard>
                      <VisualCard title="Trust tiers" className="xl:col-span-6"
                        table={{ columns: [{ key: 'name', label: 'Tier' }, { key: 'value', label: 'Members', align: 'right' }], rows: trust.charts.trustTierDistribution }}>
                        <BarVisual data={trust.charts.trustTierDistribution} colorIndex={0} />
                      </VisualCard>
                      <VisualCard title="Moderation impact" subtitle="Confirmed actions by severity" className="xl:col-span-6"
                        table={{ columns: [{ key: 'name', label: 'Severity' }, { key: 'value', label: 'Actions', align: 'right' }], rows: trust.charts.moderationImpact }}>
                        <ShareBars data={trust.charts.moderationImpact.map((d) => ({ ...d }))} colorIndex={2} />
                      </VisualCard>
                    </Grid>
                  </>
                )}
              </>
            )}
          </div>

          <FilterPane
            open={filterPaneOpen}
            onClose={() => set('filterPaneOpen')(false)}
            filters={filterList}
            onReset={() => resetFilters(SCOPE)}
            note="Period sets the date window for every daily chart and the comparison for deltas. Category filters listing, deal, review and report figures; user and trust figures stay platform-wide."
          >
            <div className="pt-1">
              <p className="text-[11px] text-zinc-500 mb-2">Reports</p>
              <Link to="/admin/reports" className="flex items-center justify-between text-xs text-zinc-300 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2"><Gavel className="w-3.5 h-3.5 text-[#b9adff]" /> Moderation queue</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </FilterPane>
        </div>
      </div>
    </PbiThemeContext.Provider>
  )
}
