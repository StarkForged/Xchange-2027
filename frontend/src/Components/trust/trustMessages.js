// Dynamic trust message per public badge (Final Trust UI Polish) — the
// message must match what buyers are actually being told, not a single
// generic line shown regardless of standing.
const TRUST_MESSAGES = {
  'Elite Trusted':      'This member has built an excellent reputation through verified identity, successful exchanges, genuine reviews, and responsible marketplace behaviour.',
  'Trusted Member':     'This member has consistently demonstrated reliable marketplace behaviour through successful exchanges, positive reviews, and responsible participation.',
  'Established Member': 'This member has established a positive reputation on Xchange and continues to build trust through genuine marketplace activity.',
  'Building Trust':     'This member has completed account verification and is actively building their reputation within the Xchange community.',
  'Buy Carefully':      'This member has received one or more confirmed moderation actions that reduced their marketplace reputation. Review listings carefully, communicate through Xchange, and inspect items before completing an exchange.',
  'Restricted':         'This account has received multiple confirmed policy violations and has significantly reduced marketplace trust. Exercise extreme caution.',
}

// Message banner tone — positive tiers read as reassurance, cautionary
// tiers read as a warning. Never implies WHY (no reasons/history exposed).
const MESSAGE_TONE = {
  'Elite Trusted':      { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', icon: 'info' },
  'Trusted Member':     { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', icon: 'info' },
  'Established Member': { bg: 'bg-sky-50',     border: 'border-sky-200',    text: 'text-sky-700',     icon: 'info' },
  'Building Trust':     { bg: 'bg-sky-50',     border: 'border-sky-200',    text: 'text-sky-700',     icon: 'info' },
  'Buy Carefully':      { bg: 'bg-amber-50',   border: 'border-amber-200',  text: 'text-amber-700',   icon: 'warning' },
  'Restricted':         { bg: 'bg-rose-50',    border: 'border-rose-200',   text: 'text-rose-700',    icon: 'warning' },
}

// The dynamic "why buyers should feel X" message for a given public badge —
// exported so PublicProfilePage (which renders its own hero) stays in sync
// with the exact same copy instead of duplicating it.
export function trustMessageFor(badgeLabel) {
  return TRUST_MESSAGES[badgeLabel] || TRUST_MESSAGES['Building Trust']
}
export function trustMessageTone(badgeLabel) {
  return MESSAGE_TONE[badgeLabel] || MESSAGE_TONE['Building Trust']
}
