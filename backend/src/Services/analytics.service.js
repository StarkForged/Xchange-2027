/**
 * ═══════════════════════════════════════════════════════════════════════════
 * Analytics Service (Phase 12E)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Domain-level analytics aggregations for the Admin Analytics Dashboard.
 * Every function here talks directly to MongoDB via aggregation pipelines —
 * no business logic (trust, moderation, reports, transactions, reviews) is
 * modified or re-implemented; this module only *reads* and *summarizes* what
 * already exists.
 *
 * Kept deliberately flat (one function per domain) so dashboard.service.js
 * can compose them for the overview/health/insights endpoints without any
 * duplicated aggregation logic.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const User    = require('../Models/User')
const Listing = require('../Models/Listing')
const Review  = require('../Models/Review')
const Report  = require('../Models/Report')
const Chat    = require('../Models/Chat')
const Message = require('../Models/Message')
const ApiError = require('../Utils/ApiError')

const DAY_MS = 86_400_000

// ── Query filters (?days= & ?category=) ──────────────────────────────────────
// Every analytics endpoint accepts the same two optional filters. Omitting
// both reproduces the original behaviour exactly (30-day series, platform-wide).

const DEFAULT_DAYS = 30
const MAX_DAYS = 730          // 2 × 1Y so the UI can compare against the previous period
const UNCATEGORIZED = 'Uncategorized'

/**
 * Validates `req.query` into `{ days, category }`.
 *   days      integer 1–730, default 30
 *   category  exact category name; empty or "all" means no filter
 * Throws ApiError(400) on malformed input rather than silently guessing.
 */
function parseAnalyticsFilters(query = {}) {
  let days = DEFAULT_DAYS
  if (query.days !== undefined && query.days !== '') {
    const n = Number(query.days)
    if (!Number.isInteger(n) || n < 1 || n > MAX_DAYS) {
      throw new ApiError(400, `days must be a whole number between 1 and ${MAX_DAYS}`)
    }
    days = n
  }

  if (query.category !== undefined && typeof query.category !== 'string') {
    throw new ApiError(400, 'category must be a single value')
  }
  let category = (query.category || '').trim()
  if (category.length > 100) throw new ApiError(400, 'category is too long')
  if (!category || category.toLowerCase() === 'all') category = null

  return { days, category }
}

/** Mongo match for listings in the selected category ({} when unfiltered).
 *  "Uncategorized" is how the breakdowns label listings without a category. */
function listingCategoryMatch(category) {
  if (!category) return {}
  return { 'category.name': category === UNCATEGORIZED ? null : category }
}

/** Match for documents that point at a listing (reviews, reports) — limited
 *  to listings in the selected category. Returns {} when unfiltered. */
async function linkedListingMatch(category) {
  if (!category) return {}
  const ids = await Listing.distinct('_id', listingCategoryMatch(category))
  return { listing: { $in: ids } }
}

// ── Shared helpers ────────────────────────────────────────────────────────────

function startOfDay(date = new Date()) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

function daysAgo(n, from = new Date()) {
  return new Date(from.getTime() - n * DAY_MS)
}

/** Turns a sparse `[{ _id: 'YYYY-MM-DD', count }]` aggregation result into a
 *  dense day-by-day series (missing days filled with 0) so charts never show
 *  gaps. */
function fillDaySeries(rows, days) {
  const map = new Map(rows.map((r) => [r._id, r.count]))
  const out = []
  for (let i = days - 1; i >= 0; i--) {
    const d = daysAgo(i)
    const key = d.toISOString().split('T')[0]
    out.push({ date: key, count: map.get(key) || 0 })
  }
  return out
}

function round(n, dp = 0) {
  const f = 10 ** dp
  return Math.round((n || 0) * f) / f
}

function pct(numerator, denominator) {
  if (!denominator) return 0
  return round((numerator / denominator) * 100, 1)
}

const DATE_GROUP = (field) => ({ $dateToString: { format: '%Y-%m-%d', date: field } })

// The six public-facing trust badges, in display order (see
// backend/src/Services/trustEngine.js publicBadgeFor / PUBLIC_BADGE_MAP).
const TRUST_TIER_ORDER = [
  'Elite Trusted', 'Trusted Member', 'Established Member',
  'Building Trust', 'Buy Carefully', 'Restricted',
]

function trustTierSeries(rows) {
  const map = new Map(rows.map((r) => [r._id, r.count]))
  return TRUST_TIER_ORDER.map((label) => ({ name: label, value: map.get(label) || 0 }))
}

// ── User Analytics ────────────────────────────────────────────────────────────

// Users have no category, so only `days` applies here.
async function getUserAnalytics({ days = DEFAULT_DAYS } = {}) {
  const todayStart = startOfDay()
  const since = daysAgo(days)

  const [
    totalBuyers, totalSellers, verifiedSellers,
    newToday, activeToday, suspended, banned,
    registrations, tierRows, roleRows, heatmap,
  ] = await Promise.all([
    User.countDocuments({ role: 'buyer' }),
    User.countDocuments({ role: 'seller' }),
    User.countDocuments({ role: 'seller', isVerifiedSeller: true }),
    User.countDocuments({ createdAt: { $gte: todayStart } }),
    User.countDocuments({ 'sellerMetrics.lastActiveAt': { $gte: todayStart } }),
    User.countDocuments({ accountStatus: 'suspended' }),
    User.countDocuments({ accountStatus: 'banned' }),
    User.aggregate([
      { $match: { createdAt: { $gte: since }, role: { $ne: 'admin' } } },
      { $group: { _id: DATE_GROUP('$createdAt'), count: { $sum: 1 } } },
    ]),
    User.aggregate([
      { $match: { role: { $ne: 'admin' } } },
      { $group: { _id: '$trust.publicBadge.label', count: { $sum: 1 } } },
    ]),
    User.aggregate([
      { $match: { role: { $ne: 'admin' } } },
      { $group: { _id: '$role', count: { $sum: 1 } } },
    ]),
    messageHeatmap(since),
  ])

  return {
    filters: { days, category: null },
    cards: { totalBuyers, totalSellers, verifiedSellers, newToday, activeToday, suspended, banned },
    charts: {
      registrations: fillDaySeries(registrations, days),
      roleRatio: roleRows.map((r) => ({ name: r._id === 'buyer' ? 'Buyers' : 'Sellers', value: r.count })),
      verificationDistribution: [
        { name: 'Verified Sellers', value: verifiedSellers },
        { name: 'Unverified Sellers', value: Math.max(totalSellers - verifiedSellers, 0) },
      ],
      trustTierDistribution: trustTierSeries(tierRows),
      activityHeatmap: heatmap,
    },
  }
}

// Member activity happens in India; bucket by IST so "9 pm" means 9 pm.
const ACTIVITY_TZ = 'Asia/Kolkata'

// Messages per weekday × hour (IST) over the window — when members are active.
// 0 = Monday … 6 = Sunday; hour 0–23.
async function messageHeatmap(since) {
  const rows = await Message.aggregate([
    { $match: { createdAt: { $gte: since } } },
    { $group: {
      _id: {
        dow:  { $isoDayOfWeek: { date: '$createdAt', timezone: ACTIVITY_TZ } },
        hour: { $hour: { date: '$createdAt', timezone: ACTIVITY_TZ } },
      },
      count: { $sum: 1 },
    } },
  ])
  return rows.map((r) => ({ day: r._id.dow - 1, hour: r._id.hour, count: r.count }))
}

// Location fields are free text; normalise whitespace/case so "gujarat " and
// "Gujarat" land in one state. Display casing comes from the client's map.
const STATE_KEY = { $trim: { input: { $toLower: { $ifNull: ['$location.state', ''] } } } }
const CITY_NAME = { $trim: { input: { $ifNull: ['$location.city', ''] } } }

// Per-state marketplace figures for the map (category-filterable).
async function listingsByState(cat) {
  const rows = await Listing.aggregate([
    { $match: { ...cat, status: { $ne: 'removed' } } },
    { $group: {
      _id: { state: STATE_KEY, city: { $toLower: CITY_NAME } },
      cityName: { $first: CITY_NAME },
      listings: { $sum: 1 },
      active: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'active'] }, { $ne: ['$isHidden', true] }] }, 1, 0] } },
      deals: { $sum: { $cond: [{ $ne: [{ $ifNull: ['$transaction.completedAt', null] }, null] }, 1, 0] } },
      priceSum: { $sum: '$price.amount' },
      views: { $sum: '$viewsCount' },
    } },
  ])
  const byState = new Map()
  for (const r of rows) {
    const key = r._id.state || ''
    if (!key) continue
    const s = byState.get(key) ?? { state: key, listings: 0, active: 0, deals: 0, priceSum: 0, views: 0, cities: [] }
    s.listings += r.listings; s.active += r.active; s.deals += r.deals
    s.priceSum += r.priceSum; s.views += r.views
    if (r.cityName) s.cities.push({ name: r.cityName, listings: r.listings, deals: r.deals })
    byState.set(key, s)
  }
  return [...byState.values()]
    .map(({ priceSum, cities, ...s }) => ({
      ...s,
      avgPrice: s.listings ? round(priceSum / s.listings) : 0,
      cities: cities.sort((a, b) => b.listings - a.listings).slice(0, 5),
    }))
    .sort((a, b) => b.listings - a.listings)
}

// ── Listing Analytics ─────────────────────────────────────────────────────────

// `category` filters every listing figure except the per-category breakdowns
// (listingsByCategory / topCategories / mostViewedCategories): those stay
// complete so the UI can still list and cross-highlight every category.
async function getListingAnalytics({ days = DEFAULT_DAYS, category = null } = {}) {
  const since = daysAgo(days)
  const cat = listingCategoryMatch(category)

  const [
    active, sold, removed, underReview, featured,
    avgPriceAgg, byCategory, createdSeries, byCategoryViews, byState, priceRows,
  ] = await Promise.all([
    Listing.countDocuments({ ...cat, status: 'active', isHidden: { $ne: true } }),
    Listing.countDocuments({ ...cat, status: 'sold' }),
    Listing.countDocuments({ ...cat, status: 'removed' }),
    Listing.countDocuments({ ...cat, isHidden: true, status: { $ne: 'removed' } }),
    Listing.countDocuments({ ...cat, featured: true }),
    Listing.aggregate([
      { $match: { ...cat, status: { $ne: 'removed' } } },
      { $group: { _id: null, avg: { $avg: '$price.amount' } } },
    ]),
    Listing.aggregate([
      { $match: { status: { $ne: 'removed' } } },
      { $group: { _id: '$category.name', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Listing.aggregate([
      { $match: { ...cat, createdAt: { $gte: since } } },
      { $group: { _id: DATE_GROUP('$createdAt'), count: { $sum: 1 } } },
    ]),
    Listing.aggregate([
      { $match: { status: { $ne: 'removed' } } },
      { $group: { _id: '$category.name', views: { $sum: '$viewsCount' } } },
      { $sort: { views: -1 } },
    ]),
    listingsByState(cat),
    // Price spread per category (all categories, like the other breakdowns)
    Listing.aggregate([
      { $match: { status: { $ne: 'removed' }, 'price.amount': { $gt: 0 } } },
      { $group: {
        _id: '$category.name',
        min: { $min: '$price.amount' }, max: { $max: '$price.amount' },
        avg: { $avg: '$price.amount' },
        median: { $median: { input: '$price.amount', method: 'approximate' } },
        count: { $sum: 1 },
      } },
      { $sort: { avg: -1 } },
    ]),
  ])

  // Status distribution — mirrors the same bucket precedence the admin UI
  // already uses (removed > under review > raw status).
  const statusBuckets = await Listing.aggregate([
    ...(category ? [{ $match: cat }] : []),
    {
      $project: {
        bucket: {
          $switch: {
            branches: [
              { case: { $eq: ['$status', 'removed'] }, then: 'Removed' },
              { case: { $eq: ['$isHidden', true] }, then: 'Under Review' },
              { case: { $eq: ['$status', 'active'] }, then: 'Active' },
              { case: { $eq: ['$status', 'paused'] }, then: 'Paused' },
              { case: { $eq: ['$status', 'sold'] }, then: 'Sold' },
            ],
            default: 'Other',
          },
        },
      },
    },
    { $group: { _id: '$bucket', count: { $sum: 1 } } },
  ])

  return {
    filters: { days, category },
    cards: {
      active, sold, removed, underReview, featured,
      averagePrice: round(avgPriceAgg[0]?.avg || 0),
    },
    charts: {
      listingsByCategory: byCategory.map((c) => ({ name: c._id || UNCATEGORIZED, value: c.count })),
      listingsCreatedOverTime: fillDaySeries(createdSeries, days),
      statusDistribution: statusBuckets.map((s) => ({ name: s._id, value: s.count })),
      topCategories: byCategory.slice(0, 5).map((c) => ({ name: c._id || UNCATEGORIZED, value: c.count })),
      mostViewedCategories: byCategoryViews.slice(0, 5).map((c) => ({ name: c._id || UNCATEGORIZED, value: c.views || 0 })),
      byState,
      priceByCategory: priceRows.map((p) => ({
        name: p._id || UNCATEGORIZED, count: p.count,
        min: round(p.min), max: round(p.max), avg: round(p.avg), median: round(p.median),
      })),
    },
  }
}

// ── Transaction Analytics ─────────────────────────────────────────────────────
// "Transactions" live embedded on Listing.transaction — there is no separate
// collection, so every figure here is derived straight from Listing.

async function getTransactionAnalytics({ days = DEFAULT_DAYS, category = null } = {}) {
  const since = daysAgo(days)
  const cat = listingCategoryMatch(category)

  const [
    successful, cancelled,
    completedSeries, cancelledSeries,
    durationAgg, funnel,
  ] = await Promise.all([
    Listing.countDocuments({ ...cat, 'transaction.completedAt': { $ne: null } }),
    Listing.countDocuments({ ...cat, 'transaction.cancelled': true }),
    Listing.aggregate([
      { $match: { ...cat, 'transaction.completedAt': { $gte: since, $ne: null } } },
      { $group: { _id: DATE_GROUP('$transaction.completedAt'), count: { $sum: 1 } } },
    ]),
    Listing.aggregate([
      { $match: { ...cat, 'transaction.cancelledAt': { $gte: since, $ne: null } } },
      { $group: { _id: DATE_GROUP('$transaction.cancelledAt'), count: { $sum: 1 } } },
    ]),
    // Average time from listing creation to deal completion — the only
    // "start" timestamp the schema actually records; labelled transparently
    // in the UI rather than implying a precise in-transaction duration.
    Listing.aggregate([
      { $match: { ...cat, 'transaction.completedAt': { $ne: null } } },
      { $project: { durationMs: { $subtract: ['$transaction.completedAt', '$createdAt'] } } },
      { $group: { _id: null, avg: { $avg: '$durationMs' } } },
    ]),
    dealFunnel(cat),
  ])

  const avgCompletionDays = durationAgg[0]?.avg ? round(durationAgg[0].avg / DAY_MS, 1) : 0

  return {
    filters: { days, category },
    cards: {
      successful,
      cancelled,
      completionRate: pct(successful, successful + cancelled),
      avgCompletionDays,
    },
    charts: {
      transactionsOverTime: fillDaySeries(completedSeries, days),
      completionVsCancellation: [
        { name: 'Completed', value: successful },
        { name: 'Cancelled', value: cancelled },
      ],
      cancelledOverTime: fillDaySeries(cancelledSeries, days),
      funnel,
    },
  }
}

// Listing → buyer interest → sold → completed → reviewed. Each stage is a
// subset of the one before, counted per listing (all time, category-aware).
async function dealFunnel(cat) {
  const listingIds = await Listing.distinct('_id', { ...cat, status: { $ne: 'removed' } })
  const inSet = { $in: listingIds }
  const [withChat, sold, completed, reviewed] = await Promise.all([
    Chat.distinct('listing', { listing: inSet }).then((ids) => ids.length),
    Listing.countDocuments({ _id: inSet, 'transaction.buyer': { $ne: null } }),
    Listing.countDocuments({ _id: inSet, 'transaction.completedAt': { $ne: null } }),
    Review.distinct('listing', { listing: inSet }).then((ids) => ids.length),
  ])
  return [
    { stage: 'Listed', value: listingIds.length },
    { stage: 'Got a buyer chat', value: withChat },
    { stage: 'Buyer selected', value: sold },
    { stage: 'Deal completed', value: completed },
    { stage: 'Reviewed', value: reviewed },
  ]
}

// ── Review Analytics ──────────────────────────────────────────────────────────
// No day series here, so `days` is accepted but unused. `category` limits
// reviews to those left on listings in that category.

async function getReviewAnalytics({ days = DEFAULT_DAYS, category = null } = {}) {
  const linked = await linkedListingMatch(category)
  const cat = listingCategoryMatch(category)
  const [totalReviews, ratingRows, avgAgg, completedDealListings] = await Promise.all([
    Review.countDocuments(linked),
    Review.aggregate([...(category ? [{ $match: linked }] : []), { $group: { _id: '$rating', count: { $sum: 1 } } }]),
    Review.aggregate([...(category ? [{ $match: linked }] : []), { $group: { _id: null, avg: { $avg: '$rating' } } }]),
    // Every completed transaction has up to 2 review "slots" (buyer + seller).
    // Pending = slots not yet filled — a real, derivable figure, not a guess.
    Listing.countDocuments({ ...cat, 'transaction.completedAt': { $ne: null } }),
  ])

  const expectedReviewSlots = completedDealListings * 2
  const pendingReviews = Math.max(expectedReviewSlots - totalReviews, 0)

  const ratingMap = new Map(ratingRows.map((r) => [r._id, r.count]))
  const ratingDistribution = [5, 4, 3, 2, 1].map((star) => ({
    name: `${star}★`, value: ratingMap.get(star) || 0,
  }))

  return {
    filters: { days, category },
    cards: {
      submitted: totalReviews,
      averageRating: round(avgAgg[0]?.avg || 0, 1),
      pending: pendingReviews,
    },
    charts: { ratingDistribution },
  }
}

// ── Report Analytics ──────────────────────────────────────────────────────────

const OPEN_STATUSES = ['submitted', 'in_review', 'waiting_for_evidence']

// With a category, only reports about listings in that category count
// (user/chat/review reports have no category, so they drop out).
async function getReportAnalytics({ days = DEFAULT_DAYS, category = null } = {}) {
  const since = daysAgo(days)
  const linked = await linkedListingMatch(category)
  const pre = category ? [{ $match: linked }] : []

  const [
    total, underReview, resolved, dismissed, openTotal,
    reasonRows, priorityRows, overTimeRows,
  ] = await Promise.all([
    Report.countDocuments(linked),
    Report.countDocuments({ ...linked, status: 'in_review' }),
    Report.countDocuments({ ...linked, status: 'resolved' }),
    Report.countDocuments({ ...linked, status: 'dismissed' }),
    Report.countDocuments({ ...linked, status: { $in: OPEN_STATUSES } }),
    Report.aggregate([...pre, { $group: { _id: '$reason', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Report.aggregate([...pre, { $group: { _id: '$priority', count: { $sum: 1 } } }]),
    Report.aggregate([
      { $match: { ...linked, createdAt: { $gte: since } } },
      { $group: { _id: DATE_GROUP('$createdAt'), count: { $sum: 1 } } },
    ]),
  ])

  const priorityMap = new Map(priorityRows.map((r) => [r._id, r.count]))

  return {
    filters: { days, category },
    cards: { total, open: openTotal, underReview, resolved, dismissed },
    charts: {
      byReason: reasonRows.map((r) => ({ name: r._id, value: r.count })),
      overTime: fillDaySeries(overTimeRows, days),
      priorityDistribution: ['critical', 'high', 'medium', 'low'].map((p) => ({
        name: p.charAt(0).toUpperCase() + p.slice(1), value: priorityMap.get(p) || 0,
      })),
    },
  }
}

// ── Trust Analytics ───────────────────────────────────────────────────────────

// Trust is a property of users, not listings, so only `days` applies.
async function getTrustAnalytics({ days = DEFAULT_DAYS } = {}) {
  const since = daysAgo(days)

  const [
    avgTrustAgg, verifiedMembers, permanentBans,
    criticalCases, appealsPending, tierRows,
    growthRows, moderationRows,
  ] = await Promise.all([
    User.aggregate([
      { $match: { role: { $ne: 'admin' } } },
      { $group: { _id: null, avg: { $avg: '$trustScore' } } },
    ]),
    User.countDocuments({ isVerifiedSeller: true }),
    User.countDocuments({ accountStatus: 'banned' }),
    User.countDocuments({ criticalStrikes: { $gte: 1 } }),
    User.aggregate([
      { $unwind: '$moderationRecord' },
      { $match: { 'moderationRecord.appealStatus': 'pending' } },
      { $count: 'count' },
    ]),
    User.aggregate([
      { $match: { role: { $ne: 'admin' } } },
      { $group: { _id: '$trust.publicBadge.label', count: { $sum: 1 } } },
    ]),
    // Net trust movement per day — summed from every user's real trustHistory
    // delta entries, not a synthetic curve.
    User.aggregate([
      { $unwind: '$trustHistory' },
      { $match: { 'trustHistory.createdAt': { $gte: since } } },
      { $group: { _id: DATE_GROUP('$trustHistory.createdAt'), netDelta: { $sum: '$trustHistory.delta' } } },
    ]),
    // Confirmed moderation actions platform-wide, grouped by severity.
    User.aggregate([
      { $unwind: '$moderationRecord' },
      { $group: { _id: '$moderationRecord.severity', count: { $sum: 1 } } },
    ]),
  ])

  const growthMap = new Map(growthRows.map((r) => [r._id, r.netDelta]))
  const trustGrowth = []
  for (let i = days - 1; i >= 0; i--) {
    const d = daysAgo(i)
    const key = d.toISOString().split('T')[0]
    trustGrowth.push({ date: key, netDelta: round(growthMap.get(key) || 0, 1) })
  }

  const modMap = new Map(moderationRows.map((r) => [r._id, r.count]))

  return {
    filters: { days, category: null },
    cards: {
      averageTrust: round(avgTrustAgg[0]?.avg || 0),
      verifiedMembers,
      criticalModerationCases: criticalCases,
      appealsPending: appealsPending[0]?.count || 0,
      permanentBans,
    },
    charts: {
      trustTierDistribution: trustTierSeries(tierRows),
      trustGrowth,
      moderationImpact: ['minor', 'medium', 'critical'].map((s) => ({
        name: s.charAt(0).toUpperCase() + s.slice(1), value: modMap.get(s) || 0,
      })),
    },
  }
}

module.exports = {
  parseAnalyticsFilters,
  listingCategoryMatch,
  linkedListingMatch,
  startOfDay,
  daysAgo,
  fillDaySeries,
  round,
  pct,
  DATE_GROUP,
  TRUST_TIER_ORDER,
  getUserAnalytics,
  getListingAnalytics,
  getTransactionAnalytics,
  getReviewAnalytics,
  getReportAnalytics,
  getTrustAnalytics,
}
