const rateLimit = require('express-rate-limit')

/**
 * Phase 11A — OTP endpoints get their own (tighter) rate limits on top of
 * the per-flow resend-cooldown/attempt-count rules enforced in
 * authFlow.service.js. This layer stops brute-force/flooding at the HTTP
 * level before it ever reaches the database.
 */

// Requesting a code (register/resend/forgot-password/change-email initiate…)
// — keyed by IP, since the target email may not exist yet at this point.
const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many code requests. Please try again later.' },
})

// Submitting a code — a tighter cap, since this is exactly what brute-force
// guessing would hammer.
const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many verification attempts. Please try again later.' },
})

module.exports = { otpRequestLimiter, otpVerifyLimiter }

// Password logins (user + admin portal) — brute-force guard. Failed attempts
// only, keyed by IP + submitted email so one attacker can't lock out a whole
// shared network and a real user's successful logins never count.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase().trim() : ''
    return `${rateLimit.ipKeyGenerator(req.ip)}|${email}`
  },
  message: { message: 'Too many sign-in attempts. Please wait 15 minutes and try again.' },
})

// Setting a new password with a reset token — the token is already single-use
// and short-lived; this just stops hammering.
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts. Please try again later.' },
})

module.exports.loginLimiter = loginLimiter
module.exports.resetLimiter = resetLimiter
