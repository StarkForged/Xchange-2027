import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  ShieldCheck, Package, Eye, Heart, MessageSquare, Handshake, Plus, Search, Star, ArrowUpRight,
  AlertTriangle, Check,
} from 'lucide-react'
import useAuthStore from '../../Store/auth.Store'
import useDashboardFilters from '../../Store/dashboardFilters.Store'
import { getMyListingsAPI } from '../../api/listings.api'
import { getChatsAPI } from '../../api/chat.api'
import RecentlyViewed from '../../Components/listings/RecentlyViewed'
import RecommendedListings from '../../Components/listings/RecommendedListings'
import { NO_IMAGE_PLACEHOLDER as defaultImage } from '../../constants/placeholderImage'
import { PbiThemeContext, THEMES } from '../../Components/powerbi/pbiTheme'
import {
  ReportHeader, Slicer, DropdownSlicer, SlicerBar, FilterPane, KpiCard, VisualCard, TrendVisual,
  GaugeVisual, MatrixTable, ShareBars, BlockShare, ActivityGrid, ReportSkeleton,
} from '../../Components/powerbi/PbiVisuals'
import {
  DATE_RANGES, fmtNum, fmtINR, lastDays, sumKey, periodDelta, bucketByDay, countBy, timeAgo,
} from '../../Components/powerbi/pbiUtils'

// ═══════════════════════════════════════════════════════════════════════════
// Member dashboard — Power BI–style report (light theme)
//
// Built from the member's own records (GET /listings/mine, GET /chats, and
// the auth store's user), so slicers and clicks truly cross-filter: picking
// a status or category re-computes every KPI, chart and the listing table.
// ═══════════════════════════════════════════════════════════════════════════

const theme = THEMES.light
const SCOPE = 'user'

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'sold', label: 'Sold' },
  { value: 'paused', label: 'Paused' },
]
const STATUS_COLOR = { active: 2, sold: 1, paused: 6, removed: 4 }
const STATUS_PILL = {
  active: 'bg-[#e6f4ea] text-[#0b6b1f]',
  sold: 'bg-[#e8f0fc] text-[#1d5fb0]',
  paused: 'bg-[#fdf3dc] text-[#8a5a00]',
  removed: 'bg-[#F1F0EC] text-[#6b6f76]',
}

const ic = (Icon) => <Icon className="w-4 h-4" strokeWidth={2} />

// ── Side widgets ──────────────────────────────────────────────────────────────

function ReputationVisual({ user }) {
  const score = user?.trustScore ?? 0
  const metrics = user?.sellerMetrics
  const rs = user?.reviewStats
  const tier =
    score >= 90 ? 'Top Seller' : score >= 80 ? 'Trusted' : score >= 50 ? 'Building' : score > 0 ? 'New' : 'New Member'
  const stats = [
    { label: 'Response', value: metrics?.totalInquiries ? `${metrics.responseRate}%` : '—' },
    { label: 'Rating', value: rs?.reviewCount ? `${rs.averageRating}★` : '—' },
    { label: 'Badges', value: user?.badges?.length ?? 0 },
  ]
  return (
    <VisualCard title="Trust score" subtitle={`${tier} · out of 100`} className="xl:col-span-4">
      <GaugeVisual value={score} max={100} target={80} label={tier} height={170} colorIndex={0} />
      <div className="grid grid-cols-3 mt-5 text-center">
        {stats.map((s) => (
          <div key={s.label}>
            <p className="text-[11px] text-[#9a9ea6]">{s.label}</p>
            <p className="text-lg font-semibold text-[#16181d] tabular-nums">{s.value}</p>
          </div>
        ))}
      </div>
      {user?.badges?.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-4">
          {user.badges.slice(0, 4).map((b) => (
            <span key={b.id} title={b.description} className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-[#F1F0EC] text-[#2b2e35]">{b.label}</span>
          ))}
          {user.badges.length > 4 && <Link to="/dashboard/profile" className="text-[10px] font-semibold text-[#6b6f76] self-center hover:underline">+{user.badges.length - 4} more</Link>}
        </div>
      )}
    </VisualCard>
  )
}

function ProfileStrengthVisual({ user }) {
  const checks = [
    { label: 'Name added',    done: !!user?.name },
    { label: 'Email verified',done: !!user?.email },
    { label: 'Profile photo', done: !!(user?.profileImage && !user.profileImage.includes('default')) },
    { label: 'Phone number',  done: !!user?.phone },
    { label: 'Bio / About',   done: !!user?.bio },
    { label: 'Location set',  done: !!user?.location },
  ]
  const pct = user?.profileCompletion || Math.round((checks.filter((c) => c.done).length / checks.length) * 100)
  return (
    <VisualCard title="Profile strength" subtitle="A complete profile builds trust" className="xl:col-span-4">
      <div className="flex items-end justify-between mb-2">
        <span className="text-[34px] leading-none font-semibold text-[#16181d] tabular-nums">{pct}%</span>
        {pct < 100 && (
          <Link to="/dashboard/profile" className="inline-flex items-center gap-1 h-8 px-3.5 rounded-full bg-[#16181d] text-white text-xs font-medium">
            Complete <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
      <div className="h-3 rounded-full overflow-hidden mb-4" style={{ backgroundImage: 'repeating-linear-gradient(135deg, #E4E2DC 0 2px, transparent 2px 6px)' }}>
        <div className="h-full rounded-full bg-[#f47230]" style={{ width: `${pct}%` }} />
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-2">
        {checks.map((c) => (
          <li key={c.label} className="flex items-center gap-2 text-xs">
            <span className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 ${c.done ? 'bg-[#16181d] text-white' : 'bg-[#F1F0EC]'}`}>
              {c.done && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
            </span>
            <span className={c.done ? 'text-[#2b2e35]' : 'text-[#9a9ea6]'}>{c.label}</span>
          </li>
        ))}
      </ul>
    </VisualCard>
  )
}

const QUICK = [
  { to: '/create-listing',     label: 'Post a listing',  icon: Plus },
  { to: '/listings',           label: 'Browse',          icon: Search },
  { to: '/dashboard/messages', label: 'Messages',        icon: MessageSquare },
  { to: '/dashboard/reviews',  label: 'My reviews',      icon: Star },
]

function QuickActionsVisual() {
  return (
    <VisualCard title="Quick actions" className="xl:col-span-4">
      <div className="grid grid-cols-2 gap-2">
        {QUICK.map((q, i) => (
          <Link
            key={q.to}
            to={q.to}
            className={`group/qa rounded-2xl p-3.5 flex flex-col gap-5 transition-colors ${i === 0 ? 'bg-[#16181d] text-white' : 'bg-[#F1F0EC] text-[#16181d] hover:bg-[#E9E7E1]'}`}
          >
            <span className="flex items-center justify-between">
              <q.icon className="w-4 h-4" />
              <ArrowUpRight className={`w-3.5 h-3.5 ${i === 0 ? 'text-white/60' : 'text-[#9a9ea6]'} group-hover/qa:translate-x-0.5 transition-transform`} />
            </span>
            <span className="text-xs font-semibold">{q.label}</span>
          </Link>
        ))}
      </div>
    </VisualCard>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function DashboardOverview() {
  const { user } = useAuthStore()
  const filters = useDashboardFilters((s) => s[SCOPE])
  const setFilter = useDashboardFilters((s) => s.setFilter)
  const resetFilters = useDashboardFilters((s) => s.resetFilters)
  const { range, category, status, filterPaneOpen } = filters
  const set = (k) => (v) => setFilter(SCOPE, k, v)
  const toggle = (k, cur) => (v) => setFilter(SCOPE, k, cur === v ? 'all' : v)

  const [listings, setListings] = useState([])
  const [chats, setChats] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshedAt, setRefreshedAt] = useState(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const [lr, cr] = await Promise.all([getMyListingsAPI(), getChatsAPI()])
        if (!cancelled) {
          setListings(lr.listings || [])
          setChats(cr.chats || [])
          setRefreshedAt(new Date())
        }
      } catch {
        // non-critical — the report shows empty states
      } finally {
        if (!cancelled) { setLoading(false); setRefreshing(false) }
      }
    }
    load()
    return () => { cancelled = true }
  }, [reloadKey])

  // ── Cross-filtered model ──
  const byCategory = useMemo(() => countBy(listings, (l) => l.category?.name || 'Other'), [listings])
  const categoryOptions = byCategory.map((c) => ({ value: c.name, label: c.name }))

  const filtered = useMemo(
    () => listings.filter((l) =>
      (status === 'all' || l.status === status) &&
      (category === 'all' || (l.category?.name || 'Other') === category)),
    [listings, status, category]
  )
  // Each breakdown applies every filter except its own, so its marks stay
  // visible and the selected one is highlighted (Power BI cross-highlight).
  const forCategoryVisual = useMemo(() => listings.filter((l) => status === 'all' || l.status === status), [listings, status])
  const forStatusVisual = useMemo(() => listings.filter((l) => category === 'all' || (l.category?.name || 'Other') === category), [listings, category])

  const createdSeries = useMemo(() => bucketByDay(filtered, (l) => l.createdAt, 30), [filtered])
  const soldSeries = useMemo(() => bucketByDay(filtered, (l) => l.transaction?.completedAt, 30), [filtered])
  // Conversations follow the Status/Category filters through their listing:
  // with a filter on, only chats about the filtered listings count.
  const filtersOn = status !== 'all' || category !== 'all'
  const filteredChats = useMemo(() => {
    if (!filtersOn) return chats
    const ids = new Set(filtered.map((l) => String(l._id)))
    return chats.filter((c) => ids.has(String(c.listing?._id ?? c.listing)))
  }, [chats, filtered, filtersOn])
  const chatSeries = useMemo(() => bucketByDay(filteredChats, (c) => c.updatedAt, 30), [filteredChats])
  const merged = useMemo(() => lastDays(createdSeries, range).map((r, i) => ({
    date: r.date, posted: r.count, sold: lastDays(soldSeries, range)[i]?.count ?? 0, chats: lastDays(chatSeries, range)[i]?.count ?? 0,
  })), [createdSeries, soldSeries, chatSeries, range])

  const totals = useMemo(() => ({
    listings: filtered.length,
    active: filtered.filter((l) => l.status === 'active').length,
    views: sumKey(filtered, 'viewsCount'),
    saves: sumKey(filtered, 'favoritesCount'),
    sold: filtered.filter((l) => l.transaction?.completedAt).length,
    value: filtered.filter((l) => l.status === 'active').reduce((s, l) => s + (l.price?.amount || 0), 0),
  }), [filtered])

  const deltaLabel = range < 30 ? `vs prev ${range}D` : undefined
  const tableRows = useMemo(() => filtered.map((l) => ({
    id: l._id, title: l.title, image: l.images?.[0], status: l.status, category: l.category?.name || 'Other',
    price: l.price?.amount ?? null, views: l.viewsCount || 0, saves: l.favoritesCount || 0, posted: l.createdAt,
  })), [filtered])

  const firstName = user?.name?.split(' ')[0]
  const isGhost = user?.ghostRisk?.flagged

  const filterList = [
    { label: 'Period', value: `last ${range} days`, defaultLabel: 'last 30 days', active: range !== 30, onClear: () => set('range')(30) },
    { label: 'Status', value: STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status, active: status !== 'all', onClear: () => set('status')('all') },
    { label: 'Category', value: category, active: category !== 'all', onClear: () => set('category')('all') },
  ]

  return (
    <PbiThemeContext.Provider value={theme}>
      {/* Bleed the greige report canvas to the layout edges */}
      <div className={`${theme.canvas} -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-full`}>
        <div className="space-y-5 max-w-[1400px]">
          <ReportHeader
            title={firstName ? `Hello, ${firstName}!` : 'Overview'}
            subtitle="Your listings, buyers and reputation in one report"
            refreshedAt={refreshedAt}
            onRefresh={() => { setRefreshing(true); setReloadKey((k) => k + 1) }}
            refreshing={refreshing}
            filterPaneOpen={filterPaneOpen}
            onToggleFilters={() => set('filterPaneOpen')(!filterPaneOpen)}
            actions={
              <Link to="/create-listing" className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[#f47230] hover:bg-[#e0621f] text-white text-xs font-semibold">
                <Plus className="w-3.5 h-3.5" /> Post listing
              </Link>
            }
          />

          {isGhost && (
            <div className="flex items-center gap-3 rounded-3xl bg-[#fdf3dc] px-5 py-4">
              <AlertTriangle className="w-5 h-5 text-[#8a5a00] flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#5c3d00]">Ghost seller risk</p>
                <p className="text-xs text-[#8a5a00]">Buyers may see an "inactive seller" warning on your listings until you reply to pending chats.</p>
              </div>
              <Link to="/dashboard/messages" className="text-xs font-semibold px-4 h-8 inline-flex items-center rounded-full bg-[#16181d] text-white">Reply now</Link>
            </div>
          )}

          <SlicerBar>
            <Slicer label="Period" options={DATE_RANGES} value={range} onChange={set('range')} />
            <Slicer label="Status" options={STATUS_OPTIONS} value={status} onChange={set('status')} />
            <DropdownSlicer label="Category" options={categoryOptions} value={category} onChange={set('category')} allLabel="All categories" />
          </SlicerBar>

          <div className="flex flex-col-reverse xl:flex-row gap-4 items-start">
            <div className="flex-1 min-w-0 w-full space-y-4">
              {loading ? <ReportSkeleton /> : (
                <>
                  <div className={`grid grid-cols-2 md:grid-cols-3 gap-4 ${filterPaneOpen ? '2xl:grid-cols-6' : 'xl:grid-cols-6'}`}>
                    <KpiCard hero label="Trust score" value={user?.trustScore ?? 0} icon={ic(ShieldCheck)} color={theme.series[0]} footnote="out of 100" />
                    <KpiCard label="Listings" value={fmtNum(totals.listings)} icon={ic(Package)} color={theme.series[0]}
                      delta={periodDelta(createdSeries, range)} deltaLabel={deltaLabel} footnote={`${totals.active} live now`} spark={lastDays(createdSeries, range)} />
                    <KpiCard label="Views" value={fmtNum(totals.views)} icon={ic(Eye)} color={theme.series[1]}
                      footnote={totals.listings ? `${fmtNum(Math.round(totals.views / totals.listings))} per listing` : undefined} />
                    <KpiCard label="Saves" value={fmtNum(totals.saves)} icon={ic(Heart)} color={theme.series[4]}
                      footnote={totals.views ? `${((totals.saves / totals.views) * 100).toFixed(1)}% of views` : undefined} />
                    <KpiCard label="Conversations" value={fmtNum(filteredChats.length)} icon={ic(MessageSquare)} color={theme.series[3]}
                      delta={periodDelta(chatSeries, range)} deltaLabel={deltaLabel} spark={lastDays(chatSeries, range)}
                      footnote={filtersOn ? 'on filtered listings' : undefined} />
                    <KpiCard label="Deals closed" value={fmtNum(totals.sold)} icon={ic(Handshake)} color={theme.series[2]}
                      footnote={`${fmtINR(totals.value)} still listed`} />
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                    <VisualCard
                      title="Activity over time"
                      subtitle={`Listings posted, deals closed and chat activity · last ${range} days`}
                      className="xl:col-span-8"
                      table={{ columns: [{ key: 'date', label: 'Date' }, { key: 'posted', label: 'Posted', align: 'right' }, { key: 'sold', label: 'Sold', align: 'right' }, { key: 'chats', label: 'Chats active', align: 'right' }], rows: merged }}
                      exportName="my-activity"
                    >
                      {(h) => (
                        <TrendVisual height={h} data={merged} series={[
                          { key: 'posted', name: 'Listings posted', colorIndex: 0 },
                          { key: 'sold', name: 'Deals closed', colorIndex: 2 },
                          { key: 'chats', name: 'Chats active', colorIndex: 1 },
                        ]} />
                      )}
                    </VisualCard>
                    <ReputationVisual user={user} />

                    <VisualCard title="Where your listings sit" subtitle="By status · click to filter" className="xl:col-span-5"
                      table={{ columns: [{ key: 'name', label: 'Status' }, { key: 'value', label: 'Listings', align: 'right' }], rows: countBy(forStatusVisual, (l) => l.status) }}>
                      {(h) => (
                        <BlockShare
                          height={Math.min(h, 220)}
                          data={countBy(forStatusVisual, (l) => l.status).map((d) => ({ ...d, colorIndex: STATUS_COLOR[d.name] ?? 3 }))}
                          onSelect={toggle('status', status)}
                          selected={status}
                        />
                      )}
                    </VisualCard>
                    <VisualCard title="Categories" subtitle="Click to filter the report" className="xl:col-span-4"
                      table={{ columns: [{ key: 'name', label: 'Category' }, { key: 'value', label: 'Listings', align: 'right' }], rows: countBy(forCategoryVisual, (l) => l.category?.name || 'Other') }}>
                      <ShareBars data={countBy(forCategoryVisual, (l) => l.category?.name || 'Other')} onSelect={toggle('category', category)} selected={category} />
                    </VisualCard>
                    <VisualCard title="Posting calendar" subtitle="Listings posted per day" className="xl:col-span-3">
                      <ActivityGrid data={lastDays(createdSeries, Math.max(range, 14))} colorIndex={0} label="listings" />
                    </VisualCard>

                    <VisualCard
                      title="Listing performance"
                      subtitle={`${tableRows.length} listing${tableRows.length === 1 ? '' : 's'} · sort by any column`}
                      className="xl:col-span-12"
                      table={{ columns: [{ key: 'title', label: 'Listing' }, { key: 'status', label: 'Status' }, { key: 'category', label: 'Category' }, { key: 'price', label: 'Price' }, { key: 'views', label: 'Views' }, { key: 'saves', label: 'Saves' }], rows: tableRows }}
                      exportName="my-listings"
                    >
                      {tableRows.length === 0 ? (
                        <div className="py-10 text-center">
                          <p className="text-sm font-semibold text-[#16181d] mb-1">{listings.length ? 'No listings match these filters' : 'No listings yet'}</p>
                          <p className="text-xs text-[#9a9ea6] mb-4">{listings.length ? 'Clear a filter to see more.' : 'Your posted listings and their stats will appear here.'}</p>
                          {listings.length ? (
                            <button onClick={() => resetFilters(SCOPE)} className="h-9 px-4 rounded-full bg-[#F1F0EC] text-xs font-semibold text-[#16181d]">Reset filters</button>
                          ) : (
                            <Link to="/create-listing" className="inline-flex items-center h-9 px-4 rounded-full bg-[#16181d] text-white text-xs font-semibold">Post your first listing</Link>
                          )}
                        </div>
                      ) : (
                        <MatrixTable
                          rows={tableRows}
                          rowKey="id"
                          maxHeight={380}
                          columns={[
                            {
                              key: 'title', label: 'Listing',
                              render: (r) => (
                                <Link to={`/listings/${r.id}`} className="flex items-center gap-3 min-w-[200px] group/row">
                                  <img src={r.image || defaultImage} alt="" className="w-9 h-9 rounded-xl object-cover bg-[#F1F0EC] flex-shrink-0" />
                                  <span className="font-medium text-[#16181d] line-clamp-1 group-hover/row:underline">{r.title}</span>
                                </Link>
                              ),
                            },
                            { key: 'status', label: 'Status', render: (r) => <span className={`text-[10px] font-semibold capitalize px-2.5 py-1 rounded-full ${STATUS_PILL[r.status] || STATUS_PILL.removed}`}>{r.status}</span> },
                            { key: 'category', label: 'Category' },
                            { key: 'price', label: 'Price', align: 'right', format: (v) => fmtINR(v) },
                            { key: 'views', label: 'Views', align: 'right', bar: true, colorIndex: 1, format: fmtNum },
                            { key: 'saves', label: 'Saves', align: 'right', bar: true, colorIndex: 4, format: fmtNum },
                            { key: 'posted', label: 'Posted', align: 'right', format: (v) => timeAgo(v) },
                          ]}
                        />
                      )}
                    </VisualCard>

                    <ProfileStrengthVisual user={user} />
                    <QuickActionsVisual />
                    <section className={`${theme.tile} p-5 xl:col-span-4 min-w-0`}>
                      <RecentlyViewed maxItems={6} compact />
                    </section>
                  </div>

                  <RecommendedListings maxItems={4} label="Picks for you" />
                </>
              )}
            </div>

            <FilterPane
              open={filterPaneOpen}
              onClose={() => set('filterPaneOpen')(false)}
              filters={filterList}
              onReset={() => resetFilters(SCOPE)}
              note="Status and category filter every visual on this page. Period sets the date window and the comparison for deltas."
            />
          </div>
        </div>
      </div>
    </PbiThemeContext.Provider>
  )
}
