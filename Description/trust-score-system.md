# Trust Score System — What It Is, Where It Lives, How It Works

This document explains Xchange's **Trust Framework**: the system that turns a
user's real marketplace behavior (verification, deals, reviews, activity,
moderation history) into a single trust score, a public badge, and a set of
marketplace badges — and how that score changes over time.

---

## 1. What It Is

Every non-admin user has a **trust score from 0–100**, built from **five
pillars**, each worth up to 20 points:

```
Trust (raw) = Identity + Transactions + Reviews + Marketplace Activity + Moderation
```

The raw score is then passed through a **Trust Penalty Multiplier** (only
relevant if the user has a confirmed critical policy violation) to produce
the **displayed score** — the number actually shown to the account owner and
stored on `user.trustScore`.

On top of the number, the engine also produces:

- A **tier** (New Member → Elite Trusted) — owner/admin only.
- A **public trust badge** (⭐🟢🔵🟡🟠🔴) — the only trust-derived thing the
  public ever sees.
- A set of **marketplace badges** (New Seller, Verified Seller, Quick
  Responder, Trusted Seller, Top Seller).
- A list of **human-readable trust reasons** ("Verified Email", "4 Successful
  Deals"...) shown on public profiles.
- A **Trust History** log (private) of every event that moved the score.

Nothing here runs on a schedule — trust is **event-driven**. It's recalculated
only when something real happens (see §5).

---

## 2. Where the Code Lives

```
backend/src/Services/trustEngine.js       ← the engine itself (single source of truth)
backend/src/Utils/collusionGuard.js       ← anti-collusion gate for transactions
backend/src/Utils/reviewTrust.js          ← Bayesian rating + reciprocal-review protection
backend/src/Utils/moderationSeverity.js   ← severity table (minor/medium/critical) + recovery rules
backend/src/Utils/sellerMetrics.js        ← response-rate/response-time + ghost-risk (used by Activity pillar)
backend/src/Utils/profileCompletion.js    ← profile-completeness % (used by Identity pillar)
backend/src/Models/User.js                ← trustScore, trust{}, trustHistory[], moderationRecord[], criticalStrikes, activeQuarters[]
backend/src/Models/Listing.js             ← transaction.flaggedSuspicious (collusion hook)
```

Everything is called through **one function**: `recalculateTrust()`. No
other file re-implements trust math — controllers only ever call into
`trustEngine.js`.

### Who calls it

| File | Trigger |
|---|---|
| `Services/authFlow.service.js` | `account_created` — right after a new user is created (post-OTP verification) |
| `Controllers/user.controller.js` | `profile_completed`, `phone_verified`, and a lazy hourly refresh on profile fetch |
| `Controllers/admin.controller.js` | `verified_seller_approved` / `verified_seller_revoked` — admin verify/unverify action |
| `Controllers/listing.controller.js` | `transaction_completed` — fired for **both** buyer and seller when a deal completes |
| `Controllers/review.controller.js` | `review_received` — fired for the reviewee when a review is submitted |
| `Controllers/adminListing.controller.js` → `trustEngine.applyModerationPenalty()` | `listing_moderated` — fired when an admin **removes** a listing (not just hides it) |

### Frontend consumers

```
frontend/src/pages/dashboard/TrustCentrePage.jsx        ← owner-only full breakdown (pillars, history, moderation, recovery)
frontend/src/Components/trust/SellerReputationCard.jsx  ← public-facing seller card (badge + reasons only)
frontend/src/Pages/users/PublicProfilePage.jsx          ← public profile (same restriction)
frontend/src/pages/admin/users/UsersPage.jsx            ← admin drawer (sees everything: pillars, multiplier, history)
```

---

## 3. The Five Pillars (the core logic, with real code)

### Pillar 1 — Identity & Verification (max 20)

**File:** `backend/src/Services/trustEngine.js`

```js
function identityPillar(user, profileCompletionPct) {
  const emailVerified   = !!user.emailVerified
  const phoneVerified   = !!user.phoneVerified
  const profileComplete = profileCompletionPct >= 100
  const adminVerified   = !!user.isVerifiedSeller // only admin-approved sellers get these 2 points

  const score =
    (emailVerified   ? 6 : 0) +
    (phoneVerified   ? 6 : 0) +
    (profileComplete ? 6 : 0) +
    (adminVerified   ? 2 : 0)

  return { score: Math.min(20, score), emailVerified, phoneVerified, profileComplete, adminVerified }
}
```

**Explanation:** Four flat, independent boolean checks summed together — no
diminishing returns, no external database queries beyond the profile
completion percentage. `adminVerified` is the only point of the four that a
user can't unlock themselves; it only flips true when an admin explicitly
verifies the seller (`admin.controller.js`'s `verify` action).

### Pillar 2 — Transaction History (max 20, diminishing returns)

**File:** `backend/src/Services/trustEngine.js`

```js
async function countEligibleCompletedDeals(userId) {
  const [asSeller, asBuyer] = await Promise.all([
    Listing.find({ seller: userId, 'transaction.completedAt': { $ne: null } })
      .select('transaction').lean(),
    Listing.find({ 'transaction.buyer': userId, 'transaction.completedAt': { $ne: null } })
      .select('transaction').lean(),
  ])
  return [...asSeller, ...asBuyer].filter(isTransactionEligibleForTrust).length
}

function transactionPillar(eligibleDealCount) {
  const n = eligibleDealCount
  let score = 0
  if (n >= 1) score += 5                                   // 1st deal
  score += Math.min(Math.max(n - 1, 0), 2) * 3              // 2nd–3rd
  score += Math.min(Math.max(n - 3, 0), 3) * 2              // 4th–6th
  score += Math.min(Math.max(n - 6, 0), 4) * 1              // 7th–10th
  // deals beyond the 10th intentionally add nothing
  return { score: Math.min(20, score), eligibleDealCount: n }
}
```

**Explanation:** `countEligibleCompletedDeals` looks at every `Listing`
where this user was either the seller or the confirmed buyer and the
transaction actually completed, then runs each one through the
anti-collusion filter (§4) before counting it. `transactionPillar` then
applies banded diminishing returns: the `Math.min(Math.max(n - X, 0), Y)`
pattern is how each band is clamped — e.g. for the "2nd–3rd" band,
`Math.max(n - 1, 0)` counts deals past the first one, and `Math.min(..., 2)`
caps that band at 2 deals no matter how high `n` gets. The result is that a
seller's 50th deal contributes exactly as much as their 11th — zero.

### Pillar 3 — Reviews (max 20)

**File:** `backend/src/Utils/reviewTrust.js`

```js
function computeReviewsPillar(eligibleReviews) {
  const reviewCount = eligibleReviews.length
  if (reviewCount === 0) {
    return { pillar: 0, weightedRating: 0, reviewCount: 0, volumeBonus: 0 }
  }

  const sum = eligibleReviews.reduce((acc, r) => acc + r.rating, 0)
  const avgRating = sum / reviewCount

  const weightedRating =
    (avgRating * reviewCount + BAYESIAN_PRIOR_MEAN * BAYESIAN_PRIOR_COUNT) /
    (reviewCount + BAYESIAN_PRIOR_COUNT)

  // weightedRating lives on a 0–5 scale; map linearly onto the 16-point cap.
  const ratingPoints = Math.min(RATING_MAX_POINTS, (weightedRating / 5) * RATING_MAX_POINTS)
  const volumeBonus  = Math.min(VOLUME_BONUS_MAX, Math.floor(reviewCount / 5))

  const pillar = Math.min(PILLAR_MAX, ratingPoints + volumeBonus)
  return { pillar, weightedRating: Math.round(weightedRating * 10) / 10, reviewCount, volumeBonus }
}
```
where `BAYESIAN_PRIOR_MEAN = 3.5`, `BAYESIAN_PRIOR_COUNT = 5`,
`RATING_MAX_POINTS = 16`, `VOLUME_BONUS_MAX = 4`, `PILLAR_MAX = 20`.

**Explanation:** The Bayesian formula is a weighted average between the
user's real rating and a neutral "prior" rating of 3.5, where the prior
carries the weight of 5 imaginary reviews. With 0 real reviews the formula
is skipped entirely (pillar = 0); with 1 real 5★ review, the result is
pulled way down toward 3.5 (a single perfect review shouldn't look the same
as fifty); as `reviewCount` grows, the prior's influence shrinks and
`weightedRating` converges on the true average. `volumeBonus` then adds a
small, separately-capped reward just for having reviewed transaction volume.

### Pillar 4 — Marketplace Activity (max 20)

**File:** `backend/src/Services/trustEngine.js`

```js
async function activityPillar(user, metrics) {
  const quarterKey = currentQuarterKey()
  const activeQuarters = new Set(user.activeQuarters || [])

  if (!activeQuarters.has(quarterKey) && await wasActiveThisQuarter(user._id)) {
    activeQuarters.add(quarterKey)
  }

  const tenureScore   = Math.min(10, activeQuarters.size * 2)
  const responseScore = responseBehaviourScore(metrics)
  const healthyScore  = await healthyListingsScore(user._id)

  return {
    score: Math.min(20, tenureScore + responseScore + healthyScore),
    activeQuarters: [...activeQuarters],
    tenureScore, responseScore, healthyScore,
  }
}

// Weighted internally from response rate + speed — the formula itself is
// deliberately not exposed to the UI, only the resulting 0–6 pillar slice.
function responseBehaviourScore(metrics) {
  if (!metrics || metrics.totalInquiries === 0) return 3 // no data yet — neutral, not punished
  const rateComponent  = (metrics.responseRate / 100) * 4 // up to 4
  const speedComponent = metrics.avgResponseTimeMs != null
    ? Math.max(0, Math.min(2, 2 - (metrics.avgResponseTimeMs / (2 * 3_600_000)) * 2))
    : 0
  return Math.min(6, Math.round((rateComponent + speedComponent) * 10) / 10)
}

// Healthy = approved, complete, not moderated — never a raw listing count.
async function healthyListingsScore(userId) {
  const healthyCount = await Listing.countDocuments({
    seller: userId, isHidden: { $ne: true }, status: { $ne: 'removed' },
    images: { $exists: true, $not: { $size: 0 } },
  })
  return Math.min(4, Math.floor(healthyCount / 3))
}
```

**Explanation:**
- **Active Tenure** checks `user.activeQuarters[]` (a persisted array like
  `["2026-Q1", "2026-Q2"]`). If the current quarter isn't already in there,
  `wasActiveThisQuarter()` queries whether the user sent any `Message` or
  created any `Listing` since the start of this quarter — if so, the quarter
  key gets added **once**, permanently. This is why tenure only ever grows
  through genuinely-lived quarters, never a backdated calculation.
- **Response Behaviour** blends response *rate* (up to 4 points) and
  response *speed* (up to 2 points, decaying linearly as average reply time
  approaches 2 hours). A user with zero inquiries gets a neutral `3` rather
  than `0` — no data shouldn't look like bad data.
- **Healthy Listings** deliberately uses `Math.floor(count / 3)` instead of
  a 1-point-per-listing reward, so posting 30 low-effort listings caps out
  at the same +4 as posting 12 solid ones.

### Pillar 5 — Moderation & Safety (max 20, starts full)

**File:** `backend/src/Services/trustEngine.js` (uses `moderationSeverity.js`)

```js
function moderationPillar(user) {
  const now = Date.now()
  let deduction = 0
  let hasCritical = false

  for (const m of (user.moderationRecord || [])) {
    if (!m.confirmedAt) continue
    const monthsSince = (now - new Date(m.confirmedAt).getTime()) / MONTH_MS

    if (m.severity === SEVERITY.CRITICAL) {
      hasCritical = true
      deduction += SEVERITY_META.critical.penalty // never recovers
    } else if (m.severity === SEVERITY.MEDIUM) {
      const recovered = monthsSince >= SEVERITY_META.medium.recoveryMonths
      deduction += recovered ? SEVERITY_META.medium.penalty / 2 : SEVERITY_META.medium.penalty
    } else if (m.severity === SEVERITY.MINOR) {
      const recovered = monthsSince >= SEVERITY_META.minor.recoveryMonths
      deduction += recovered ? 0 : SEVERITY_META.minor.penalty
    }
  }

  return { score: Math.max(0, 20 - deduction), hasCritical }
}
```

And the severity table it reads from, **`backend/src/Utils/moderationSeverity.js`**:

```js
const SEVERITY_META = {
  minor:    { penalty: 3,  recoveryMonths: 6 },   // fully recovers after N clean months
  medium:   { penalty: 8,  recoveryMonths: 12 },  // only PARTIALLY recovers (half penalty lifted)
  critical: { penalty: 20, recoveryMonths: null }, // never automatically recovers
}
```

**Explanation:** The pillar starts at 20 and only ever loses points by
looping over `user.moderationRecord[]` — entries only get added here when
an admin **removes** a listing for cause (`applyModerationPenalty()`), not
when a report is merely filed or a listing is provisionally hidden. For
each confirmed entry, `monthsSince` measures how long it's been since that
specific violation; minor violations fully zero out their own penalty past
6 months, medium violations only lose half their penalty past 12 months,
and critical violations' `−20` is added unconditionally forever — there's no
recovery branch for critical at all.

---

## 4. Anti-Abuse Logic

### Anti-Collusion Guard — `backend/src/Utils/collusionGuard.js`

```js
function isTransactionEligibleForTrust(listing) {
  if (!listing) return false
  if (!listing.transaction?.completedAt) return false
  if (listing.transaction.flaggedSuspicious) return false
  return true
}
```

**Explanation:** This one-function file is the single choke-point every
completed deal passes through before `countEligibleCompletedDeals()` (Pillar
2) counts it. Today it only checks `listing.transaction.flaggedSuspicious`
— a field on the `Listing` schema that nothing sets automatically yet. The
design intent: when a real collusion-detection system ships later (repeat
buyer/seller pairs, price anomalies, transaction velocity), it only has to
flip that one boolean, and every trust calculation instantly stops counting
that deal — no changes needed anywhere else in the engine.

### Reciprocal Review Protection — `backend/src/Utils/reviewTrust.js`

```js
const MAX_REVIEWS_PER_COUNTERPARTY = 2

async function getTrustEligibleReviews(revieweeId) {
  const all = await Review.find({ reviewee: revieweeId })
    .select('reviewer rating createdAt')
    .sort({ createdAt: 1 })
    .lean()

  const seenPerCounterparty = new Map()
  const eligible = []

  for (const review of all) {
    const key = String(review.reviewer)
    const count = seenPerCounterparty.get(key) || 0
    if (count < MAX_REVIEWS_PER_COUNTERPARTY) {
      eligible.push(review)
    }
    seenPerCounterparty.set(key, count + 1)
  }

  return { all, eligible }
}
```

**Explanation:** Reviews are fetched oldest-first, then walked in order
while a `Map` tracks how many times each distinct reviewer has already
reviewed this person. The 3rd, 4th, 5th... review from the *same* reviewer
still gets pushed into `all` (so it stays visible on the profile) but never
into `eligible` — which is the only array `computeReviewsPillar()` (Pillar
3) ever sees. Two accounts that keep trading with and reviewing only each
other therefore stop gaining any trust benefit after their second exchange.

### Trust Penalty Multiplier — `backend/src/Services/trustEngine.js`

```js
const MULTIPLIER_STEP    = 0.1
const MULTIPLIER_CEILING = 0.9
const MULTIPLIER_FLOOR   = 0.5
const POSITIVE_TRIGGERS  = new Set(['transaction_completed', 'review_received'])

function resolveMultiplier(user, hasCritical, trigger) {
  let multiplier = user.trust?.multiplier ?? 1

  if (hasCritical) {
    if (multiplier >= 1) {
      // First time this account crosses into "confirmed critical" territory.
      multiplier = MULTIPLIER_FLOOR
    } else if (POSITIVE_TRIGGERS.has(trigger) && multiplier < MULTIPLIER_CEILING) {
      // Gradual recovery — only for genuinely positive marketplace events.
      multiplier = Math.min(MULTIPLIER_CEILING, Math.round((multiplier + MULTIPLIER_STEP) * 100) / 100)
    }
  }

  return multiplier
}
```
Then in the orchestrator: `const displayed = Math.round(raw * multiplier)`.

**Explanation:** This replaces an old "instant suspension on first fraud"
policy with something gentler but still permanent. The multiplier only ever
moves in this function: it snaps to `0.5` the instant `hasCritical` becomes
true for an account that was previously clean (`multiplier >= 1`), then can
only creep upward — `+0.1` at a time — and *only* when the specific event
that triggered this recalculation was a real positive one (a completed
transaction or a received review), never on a passive recalculation. The
`Math.min(MULTIPLIER_CEILING, ...)` clamp means it mathematically cannot
reach `1.0` again — `0.9` is a permanent ceiling once critical is confirmed.

### Second Critical Strike → Permanent Ban — `backend/src/Services/trustEngine.js`

```js
async function applyModerationPenalty(userId, { severity, reason = '', listingId = null }) {
  const user = await User.findById(userId)
  if (!user) return { banned: false }

  user.moderationRecord.push({ severity, reason, listing: listingId, confirmedAt: new Date() })

  let banned = false
  if (severity === SEVERITY.CRITICAL) {
    user.criticalStrikes = (user.criticalStrikes || 0) + 1
    if (user.criticalStrikes >= 2) {
      user.accountStatus = 'banned'
      banned = true
    }
  }

  await user.save()
  if (!banned) await recalculateTrust(user, { trigger: 'listing_moderated', note: reason })
  return { banned }
}
```

And the very top of `recalculateTrust()` respects that freeze:

```js
if (user.accountStatus === 'banned' && (user.criticalStrikes || 0) >= 2) {
  return user.trust || null   // frozen — no further calculation, ever
}
```

**Explanation:** The first critical strike triggers the multiplier penalty
above but leaves the account active. The **second** critical strike bans
the account outright and — critically — `recalculateTrust()` is never even
called for it (`if (!banned)` guards the call), so a banned user's trust
state is frozen at whatever it was the moment they were banned, and any
future call to `recalculateTrust()` for them short-circuits immediately.

---

## 5. The Orchestrator — `recalculateTrust(userIdOrDoc, { trigger, note })`

This is the one function everything else calls — the real code, slightly
trimmed for readability (see `backend/src/Services/trustEngine.js` for the
untrimmed version):

```js
async function recalculateTrust(userIdOrDoc, opts = {}) {
  const { trigger = 'recalculation', note = '' } = opts

  const user = (userIdOrDoc && typeof userIdOrDoc.save === 'function')
    ? userIdOrDoc
    : await User.findById(userIdOrDoc)
  if (!user) return null

  // A permanently banned account (second confirmed critical) is frozen.
  if (user.accountStatus === 'banned' && (user.criticalStrikes || 0) >= 2) {
    return user.trust || null
  }

  const listingCount = await Listing.countDocuments({ seller: user._id })
  const metrics = await computeResponseMetrics(user._id)
  const { pct: profileCompletionPct } = computeProfileCompletion(user, listingCount)

  const identity = identityPillar(user, profileCompletionPct)
  const eligibleDealCount = await countEligibleCompletedDeals(user._id)
  const transactions = transactionPillar(eligibleDealCount)

  const { eligible: eligibleReviews } = await getTrustEligibleReviews(user._id)
  const reviewsCalc = computeReviewsPillar(eligibleReviews)

  const activity = await activityPillar(user, metrics)
  const moderation = moderationPillar(user)

  const raw = Math.min(100,
    identity.score + transactions.score + reviewsCalc.pillar + activity.score + moderation.score
  )

  const multiplier = resolveMultiplier(user, moderation.hasCritical, trigger)
  const displayed = Math.round(raw * multiplier)

  const tier = tierFor(displayed)
  const publicBadge = publicBadgeFor({
    tier: tier.label,
    moderationClean: moderation.score === 20,
    hasCritical: moderation.hasCritical,
  })
  const revealed = isRevealed(user, eligibleDealCount, reviewsCalc.reviewCount)
  const reasons = buildTrustReasons(user, { identity, eligibleDealCount, /* ...more */ })
  const badges = computeBadgesV2({ user, pillars, displayed, eligibleDealCount, listingCount, /* ... */ })

  // One history entry per meaningful trigger — not one per recompute.
  const HISTORY_LABELS = { /* trigger -> label map, see §7 */ }
  if (HISTORY_LABELS[trigger]) {
    const delta = displayed - (user.trust?.displayed ?? displayed)
    pushHistoryEvent(user, { type: trigger, description: note || HISTORY_LABELS[trigger], delta })
  }

  user.trustScore = displayed
  user.badges = badges
  user.activeQuarters = activity.activeQuarters
  user.trust = { pillars, raw, multiplier, displayed, tier: tier.label, publicBadge, revealed, reasons, lastCalculatedAt: new Date() }

  await user.save()
  return user.trust
}
```

**Explanation, step by step:**
1. **Ban check first** — if the account already ate two critical strikes,
   return immediately without touching anything.
2. **Fresh data every time** — `listingCount`, `metrics`, and every pillar are
   recomputed from live collections on every call. There's no partial cache
   to go stale; the whole score is rebuilt from scratch each time.
3. Each pillar function is called and summed into `raw`, capped at 100.
4. `resolveMultiplier()` is applied to get `displayed` — the number that
   actually gets shown and stored on `user.trustScore`.
5. `tierFor(displayed)` picks the ladder label, `publicBadgeFor()` decides
   what the public actually sees (can differ from the tier — see §6),
   `isRevealed()` decides if a number is shown at all publicly, and
   `computeBadgesV2()` computes the marketplace badges.
6. If this call was triggered by something history-worthy (a real event, not
   just a passive "recalculation" trigger), exactly one entry is appended to
   `trustHistory` with the score delta since last time.
7. Everything is written back to the `User` document in a single `save()`
   call — one atomic write per recalculation.

---

## 6. Tiers vs. Public Badge (two different things)

**Tier** (`TIERS` array in `trustEngine.js`) — the raw score ladder, always
computed, only ever shown to the owner/admin:

```js
const TIERS = [
  { min: 80, label: 'Elite Trusted',      stars: 5 },
  { min: 60, label: 'Highly Trusted',     stars: 4 },
  { min: 40, label: 'Established Member', stars: 3 },
  { min: 20, label: 'Building Trust',     stars: 2 },
  { min:  0, label: 'New Member',         stars: 1 },
]

function tierFor(displayedScore) {
  return TIERS.find((t) => displayedScore >= t.min) || TIERS[TIERS.length - 1]
}
```

**Public Badge** (`publicBadgeFor()`) — what everyone else actually sees.
It normally mirrors the tier, but **moderation status takes priority**:

```js
const PUBLIC_BADGE_MAP = {
  'Elite Trusted':      { emoji: '⭐', label: 'Elite Trusted',      colorKey: 'gold' },
  'Highly Trusted':     { emoji: '🟢', label: 'Trusted Member',     colorKey: 'green' },
  'Established Member': { emoji: '🔵', label: 'Established Member', colorKey: 'blue' },
  'Building Trust':     { emoji: '🟡', label: 'Building Trust',     colorKey: 'yellow' },
  'New Member':         { emoji: '🟡', label: 'Building Trust',     colorKey: 'yellow' },
}

function publicBadgeFor({ tier, moderationClean, hasCritical }) {
  if (hasCritical) return { emoji: '🔴', label: 'Restricted', colorKey: 'red' }
  if (!moderationClean) return { emoji: '🟠', label: 'Buy Carefully', colorKey: 'orange' }
  return PUBLIC_BADGE_MAP[tier] || PUBLIC_BADGE_MAP['New Member']
}
```

**Explanation:** `tierFor` walks the ladder top-down and returns the first
band the score qualifies for — because `TIERS` is sorted highest-`min`
first, `.find()` naturally picks the correct tier. `publicBadgeFor` is
checked *after* the tier is computed, and its two `if` guards run **before**
the normal tier lookup — meaning a seller sitting at "Elite Trusted"
underneath still gets shown 🟠 Buy Carefully or 🔴 Restricted to the public
the moment their Moderation pillar isn't clean, regardless of how good the
rest of their score looks. Moderation status is a hard override, not just
another input into the ladder.

---

## 7. Where Recalculation Actually Gets Triggered From

`recalculateTrust()` never runs on a timer — every call site below is a real
user action:

```js
// backend/src/Services/authFlow.service.js — right after OTP-verified signup
await recalculateTrust(user, { trigger: 'account_created' })

// backend/src/Controllers/user.controller.js — after a profile save
await recalculateTrust(user, { trigger: 'profile_completed' })

// backend/src/Controllers/user.controller.js — after self-service phone verification
await recalculateTrust(user, { trigger: 'phone_verified' })

// backend/src/Controllers/admin.controller.js — admin verify/unverify action
await recalculateTrust(user, {
  trigger: action === 'verify' ? 'verified_seller_approved' : 'verified_seller_revoked',
})

// backend/src/Controllers/listing.controller.js — both sides, when a deal completes
recalculateTrust(listing.seller, { trigger: 'transaction_completed' }).catch(() => {})
recalculateTrust(listing.transaction.buyer, { trigger: 'transaction_completed' }).catch(() => {})

// backend/src/Controllers/review.controller.js — the person being reviewed
recalculateTrust(revieweeId, { trigger: 'review_received' }).catch(() => {})

// backend/src/Controllers/adminListing.controller.js — via applyModerationPenalty()
// (fires internally when an admin REMOVES a listing, not just hides it)
```

**Explanation:** Each call passes a `trigger` string. That string does two
things inside `recalculateTrust()`: it looks up a friendly label in
`HISTORY_LABELS` to decide whether (and how) to log a `trustHistory` entry,
and — only for `transaction_completed` / `review_received` — it's checked
against `POSITIVE_TRIGGERS` to decide whether the Trust Penalty Multiplier
is allowed to recover this call (§4). The buyer/seller `.catch(() => {})`
calls are intentionally fire-and-forget: a trust recalculation failing
should never block the transaction/review request itself from succeeding.

---

## 8. Marketplace Badges & Progressive Reveal (real code)

**File:** `backend/src/Services/trustEngine.js`

```js
function computeBadgesV2({ user, pillars, displayed, eligibleDealCount, responseScore, listingCount }) {
  // Marketplace badges are seller-reputation signals — nobody earns any of
  // them until they've actually posted their first listing, no matter how
  // verified/trusted their account otherwise looks.
  if (!listingCount || listingCount < 1) return []

  const ageDays = Math.floor((Date.now() - new Date(user.createdAt)) / DAY_MS)
  const tier = tierFor(displayed)
  const earned = []
  const add = (id, label, description, icon) => earned.push({ id, label, description, icon, earnedAt: new Date() })

  if (eligibleDealCount < 3 || ageDays < 30) {
    add('new_seller', 'New Seller', 'Less than 3 completed deals or joined within 30 days', 'new_seller')
  }
  if (pillars.identity === 20) {
    add('verified_seller', 'Verified Seller', 'Identity pillar fully verified (20/20)', 'verified_seller')
  }
  if (responseScore >= 5) {
    add('quick_responder', 'Quick Responder', 'Top-band response behaviour', 'quick_responder')
  }
  if (['Established Member', 'Highly Trusted', 'Elite Trusted'].includes(tier.label) && eligibleDealCount >= 5) {
    add('trusted_seller', 'Trusted Seller', 'Established Member+ with 5 or more successful deals', 'trusted_seller')
  }
  if (tier.label === 'Elite Trusted' && eligibleDealCount >= 10) {
    add('top_seller', 'Top Seller', 'Elite Trusted with 10 or more successful deals', 'top_seller')
  }
  return earned
}
```

**Explanation:** The very first line is a hard gate — `listingCount < 1`
short-circuits the whole function to an empty array, so a user who has
never posted a listing can never hold a marketplace badge, however high
their underlying pillars are. Past that gate, each badge is an independent
`if` check against the already-computed pillars/tier/deal-count — badges
are non-exclusive, a user can hold several simultaneously.

Progressive reveal — deciding whether the public even gets to see a real
badge/number yet:

```js
function isRevealed(user, eligibleDealCount, eligibleReviewCount) {
  if (eligibleDealCount >= 1) return true
  if (eligibleReviewCount >= 3) return true
  const monthsActive = (Date.now() - new Date(user.createdAt).getTime()) / MONTH_MS
  return monthsActive >= 3
}
```

**Explanation:** Any ONE of three conditions unlocks reveal: a first
completed deal, three trust-eligible reviews, or three months of account
age. A brand-new account with none of these still gets a `trust.publicBadge`
computed internally (always 🟡 Building Trust at that point), but
`revealed: false` tells the frontend (`SellerReputationCard.jsx`,
`PublicProfilePage.jsx`) to show a generic "still building trust" message
instead of treating the badge as a confident signal.

---

## 9. Data Model (what's actually stored)

On `User` (see `backend/src/Models/User.js`):

```js
trustScore          // Number — the DISPLAYED score (post-multiplier). Kept top-level
                     // so every old read site (listing cards, admin tables) still works.
emailVerified       // Boolean
phoneVerified       // Boolean
isVerifiedSeller    // Boolean — set by an admin action only
trust: {
  pillars: { identity, transactions, reviews, activity, moderation },
  details: { ... },       // granular sub-scores for the "next steps" UI (owner-only)
  raw,                    // pre-multiplier sum of pillars
  multiplier,             // Trust Penalty Multiplier
  displayed,              // == trustScore
  tier, tierStars,        // owner/admin only
  publicBadge,            // { emoji, label, colorKey } — the only public-facing piece
  revealed,               // progressive-disclosure gate
  reasons,                // "Why buyers trust this member"
  lastCalculatedAt,
}
trustHistory[]        // { type, description, delta, createdAt } — private, capped at 50
moderationRecord[]     // { severity, reason, listing, confirmedAt, appealStatus } — confirmed actions only
criticalStrikes        // Number — 2 triggers a permanent ban
activeQuarters[]        // e.g. ["2026-Q1", "2026-Q2"] — Active Tenure sub-pillar
badges[]                // marketplace badges (existing field, reused from the old system)
```

---

## 10. Design Principles (why it's built this way)

- **Single source of truth**: every pillar, badge, and tier calculation
  lives in `trustEngine.js` — nothing duplicates this logic anywhere else.
- **Event-driven, not polled**: trust only recalculates on real events
  (registration, verification, a completed deal, a review, confirmed
  moderation) — there is no cron job silently rescoring everyone.
- **Progressive disclosure**: the public never sees a raw number, only a
  badge — and new accounts don't even get a real badge tier until they've
  actually done something (a deal, 3 reviews, or 3 months of real activity).
- **Anti-gaming by construction**: diminishing returns on deal count,
  Bayesian smoothing on ratings, reciprocal-review capping, and a collusion
  flag hook are all built into the math itself, not bolted on as a filter.
- **Moderation is a one-way ratchet for critical cases**: minor and medium
  violations can heal with clean time; critical violations permanently
  suppress the multiplier and can never fully restore trust, matching how a
  real trust & safety system should treat fraud vs. a listing mistake.
