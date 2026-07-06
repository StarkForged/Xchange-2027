const bcrypt = require('bcryptjs')
const crypto = require('crypto')

/**
 * Phase 11A — the ONE place OTP generation, hashing, and lifecycle rules
 * live. Registration, forgot-password, change-password, and change-email
 * all call these same functions — no flow re-implements its own OTP logic.
 */

const OTP_LENGTH            = 6
const OTP_EXPIRY_MS         = 10 * 60 * 1000   // 10 minutes
const MAX_ATTEMPTS          = 5
const MAX_RESENDS           = 3
const RESEND_COOLDOWN_MS    = 60 * 1000        // 60 seconds
// Hard ceiling before the Mongo TTL index reaps an abandoned OTP record
// entirely, independent of the OTP's own (shorter) expiry.
const DOCUMENT_TTL_MS       = 30 * 60 * 1000

// ── Generation & hashing — OTP comparison works exactly like a password ────

function generateOtp() {
  const min = 10 ** (OTP_LENGTH - 1)
  const max = 10 ** OTP_LENGTH - 1
  return String(crypto.randomInt(min, max + 1))
}

async function hashOtp(otp) {
  const salt = await bcrypt.genSalt(10)
  return bcrypt.hash(otp, salt)
}

async function compareOtp(otp, hash) {
  if (!otp || !hash) return false
  return bcrypt.compare(String(otp), hash)
}

// ── Single-use reset tokens (bridges "OTP verified" → "action performed") ──

function generateResetToken() {
  return crypto.randomBytes(32).toString('hex')
}

async function hashResetToken(token) {
  const salt = await bcrypt.genSalt(10)
  return bcrypt.hash(token, salt)
}

async function compareResetToken(token, hash) {
  if (!token || !hash) return false
  return bcrypt.compare(token, hash)
}

// ── Lifecycle helpers ────────────────────────────────────────────────────────

function newOtpExpiry(from = new Date()) {
  return new Date(from.getTime() + OTP_EXPIRY_MS)
}

function newDocumentTtl(from = new Date()) {
  return new Date(from.getTime() + DOCUMENT_TTL_MS)
}

function isExpired(doc) {
  return !doc?.otpExpiresAt || new Date(doc.otpExpiresAt).getTime() < Date.now()
}

function attemptsExhausted(doc) {
  return (doc?.attempts ?? 0) >= MAX_ATTEMPTS
}

/** @returns {{ allowed: boolean, reason?: string, retryAfterSeconds?: number }} */
function canResend(doc) {
  if (!doc) return { allowed: true }
  if ((doc.resendCount ?? 0) >= MAX_RESENDS) {
    return { allowed: false, reason: 'Maximum resend attempts reached. Please start over.' }
  }
  return canRequestFresh(doc)
}

/** Cooldown-only check — used when re-submitting an entire flow from
 *  scratch (e.g. the registration form again) rather than clicking
 *  "resend," so a fresh submission is never permanently blocked just
 *  because the resend button was used earlier. Still prevents spam. */
function canRequestFresh(doc) {
  if (!doc) return { allowed: true }
  const elapsedMs = Date.now() - new Date(doc.lastSentAt).getTime()
  if (elapsedMs < RESEND_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000)
    return { allowed: false, reason: `Please wait ${retryAfterSeconds}s before requesting another code.`, retryAfterSeconds }
  }
  return { allowed: true }
}

module.exports = {
  OTP_LENGTH,
  OTP_EXPIRY_MS,
  MAX_ATTEMPTS,
  MAX_RESENDS,
  RESEND_COOLDOWN_MS,
  generateOtp,
  hashOtp,
  compareOtp,
  generateResetToken,
  hashResetToken,
  compareResetToken,
  newOtpExpiry,
  newDocumentTtl,
  isExpired,
  attemptsExhausted,
  canResend,
  canRequestFresh,
}
