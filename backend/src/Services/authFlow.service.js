/**
 * ═══════════════════════════════════════════════════════════════════════════
 * Auth Flow Service (Phase 11A)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Orchestrates every OTP-gated auth flow — registration, forgot password,
 * change password, change email — on top of the shared primitives in
 * services/email/otp.service.js and services/email/email.service.js.
 * Controllers stay thin; every rule (expiry, attempts, resend limits,
 * single-use tokens) lives here, once, and every flow calls the same code.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const bcrypt = require('bcryptjs')

const User                 = require('../Models/User')
const PendingRegistration  = require('../Models/PendingRegistration')
const OtpVerification      = require('../Models/OtpVerification')
const ApiError              = require('../Utils/ApiError')
const { recalculateTrust }  = require('./trustEngine')

const otp   = require('../services/email/otp.service')
const email = require('../services/email/email.service')

const PURPOSE_LABELS = {
  password_reset:  'reset your Xchange password',
  change_password: 'confirm your password change',
  change_email:    'confirm your new Xchange email address',
}

// ── Shared helpers (used by every non-registration OTP flow) ────────────────

async function issueOtp({ user = null, email: targetEmail, purpose, name }) {
  const normalizedEmail = targetEmail.toLowerCase().trim()
  const now = new Date()

  let doc = await OtpVerification.findOne({ email: normalizedEmail, purpose })

  if (doc && !doc.verified) {
    const { allowed, reason } = otp.canResend(doc)
    if (!allowed) throw new ApiError(429, reason)
  }

  const code = otp.generateOtp()
  const otpHash = await otp.hashOtp(code)

  if (doc) {
    doc.user = user?._id || doc.user
    doc.otpHash = otpHash
    doc.otpExpiresAt = otp.newOtpExpiry(now)
    doc.attempts = 0
    doc.resendCount = doc.verified ? 0 : doc.resendCount + 1 // fresh cycle if previous one already completed
    doc.lastSentAt = now
    doc.verified = false
    doc.resetTokenHash = null
    doc.resetTokenExpiresAt = null
    doc.expiresAt = otp.newDocumentTtl(now)
    await doc.save()
  } else {
    doc = await OtpVerification.create({
      user: user?._id || null,
      email: normalizedEmail,
      purpose,
      otpHash,
      otpExpiresAt: otp.newOtpExpiry(now),
      lastSentAt: now,
      expiresAt: otp.newDocumentTtl(now),
    })
  }

  await email.sendOtpEmail(normalizedEmail, {
    name,
    otp: code,
    purpose: PURPOSE_LABELS[purpose],
    expiryMinutes: otp.OTP_EXPIRY_MS / 60000,
  })

  return doc
}

/** Verifies the OTP and, on success, issues a short-lived single-use reset
 *  token — the OTP itself is dead the moment this returns successfully. */
async function verifyOtpAndIssueToken({ email: targetEmail, purpose, code }) {
  const normalizedEmail = targetEmail.toLowerCase().trim()
  const doc = await OtpVerification.findOne({ email: normalizedEmail, purpose })
  if (!doc) throw new ApiError(404, 'No verification code was requested for this email')

  if (doc.verified) throw new ApiError(400, 'This code has already been used')
  if (otp.attemptsExhausted(doc)) {
    await doc.deleteOne()
    throw new ApiError(429, 'Maximum verification attempts exceeded. Please request a new code.')
  }
  if (otp.isExpired(doc)) throw new ApiError(410, 'This code has expired. Please request a new one.')

  const valid = await otp.compareOtp(code, doc.otpHash)
  if (!valid) {
    doc.attempts += 1
    await doc.save()
    throw new ApiError(400, `Invalid code. ${otp.MAX_ATTEMPTS - doc.attempts} attempt(s) remaining.`)
  }

  const resetToken = otp.generateResetToken()
  doc.verified = true
  doc.resetTokenHash = await otp.hashResetToken(resetToken)
  doc.resetTokenExpiresAt = otp.newOtpExpiry(new Date()) // reuse the same 10-minute window
  // The OTP itself is now invalid — clear it so it can never be replayed.
  doc.otpHash = 'consumed'
  await doc.save()

  return { resetToken, docId: doc._id }
}

/** Consumes a reset token issued by verifyOtpAndIssueToken. Deletes the
 *  record on success so it can never be reused. */
async function consumeResetToken({ email: targetEmail, purpose, resetToken }) {
  const normalizedEmail = targetEmail.toLowerCase().trim()
  const doc = await OtpVerification.findOne({ email: normalizedEmail, purpose })
  if (!doc || !doc.verified) throw new ApiError(400, 'Please verify your code before continuing')

  if (!doc.resetTokenExpiresAt || new Date(doc.resetTokenExpiresAt).getTime() < Date.now()) {
    await doc.deleteOne()
    throw new ApiError(410, 'This session has expired. Please verify your code again.')
  }

  const valid = await otp.compareResetToken(resetToken, doc.resetTokenHash)
  if (!valid) throw new ApiError(400, 'Invalid or expired session token')

  await doc.deleteOne()
  return true
}

// ── Registration ──────────────────────────────────────────────────────────

async function initiateRegistration({ name, email: rawEmail, password, role }) {
  const normalizedEmail = rawEmail.toLowerCase().trim()

  const existingUser = await User.findOne({ email: normalizedEmail })
  if (existingUser) throw new ApiError(409, 'Email already exists')

  const passwordHash = await bcrypt.hash(password, await bcrypt.genSalt(10))
  const now = new Date()

  let pending = await PendingRegistration.findOne({ email: normalizedEmail })
  if (pending) {
    // Re-submitting the registration form is a fresh attempt, not a click
    // of "resend" — only the spam-prevention cooldown applies here; the
    // resend-count cap is enforced on the dedicated resend endpoint instead
    // (see resendRegistrationOtp), so it can never permanently lock someone
    // out of registering just because they used "resend" earlier.
    const { allowed, reason } = otp.canRequestFresh(pending)
    if (!allowed) throw new ApiError(429, reason)
  }

  const code = otp.generateOtp()
  const otpHash = await otp.hashOtp(code)
  const safeRole = role === 'admin' ? 'buyer' : (role || 'buyer')

  if (pending) {
    pending.name = name.trim()
    pending.password = passwordHash
    pending.role = safeRole
    pending.otpHash = otpHash
    pending.otpExpiresAt = otp.newOtpExpiry(now)
    pending.attempts = 0
    pending.resendCount = 0
    pending.lastSentAt = now
    pending.expiresAt = otp.newDocumentTtl(now)
    await pending.save()
  } else {
    pending = await PendingRegistration.create({
      name: name.trim(),
      email: normalizedEmail,
      password: passwordHash,
      role: safeRole,
      otpHash,
      otpExpiresAt: otp.newOtpExpiry(now),
      lastSentAt: now,
      expiresAt: otp.newDocumentTtl(now),
    })
  }

  await email.sendOtpEmail(normalizedEmail, {
    name: pending.name,
    otp: code,
    purpose: 'verify your Xchange account',
    expiryMinutes: otp.OTP_EXPIRY_MS / 60000,
  })

  return { email: normalizedEmail, expiresInMinutes: otp.OTP_EXPIRY_MS / 60000 }
}

async function resendRegistrationOtp({ email: rawEmail }) {
  const normalizedEmail = rawEmail.toLowerCase().trim()
  const pending = await PendingRegistration.findOne({ email: normalizedEmail })
  if (!pending) throw new ApiError(404, 'No pending registration found for this email')

  const { allowed, reason } = otp.canResend(pending)
  if (!allowed) throw new ApiError(429, reason)

  const now = new Date()
  const code = otp.generateOtp()
  pending.otpHash = await otp.hashOtp(code)
  pending.otpExpiresAt = otp.newOtpExpiry(now)
  pending.attempts = 0
  pending.resendCount += 1
  pending.lastSentAt = now
  pending.expiresAt = otp.newDocumentTtl(now)
  await pending.save()

  await email.sendOtpEmail(normalizedEmail, {
    name: pending.name,
    otp: code,
    purpose: 'verify your Xchange account',
    expiryMinutes: otp.OTP_EXPIRY_MS / 60000,
  })

  return { email: normalizedEmail }
}

async function verifyRegistrationOtp({ email: rawEmail, code }) {
  const normalizedEmail = rawEmail.toLowerCase().trim()
  const pending = await PendingRegistration.findOne({ email: normalizedEmail })
  if (!pending) throw new ApiError(404, 'No pending registration found for this email')

  if (otp.attemptsExhausted(pending)) {
    await pending.deleteOne()
    throw new ApiError(429, 'Maximum verification attempts exceeded. Please register again.')
  }
  if (otp.isExpired(pending)) throw new ApiError(410, 'This code has expired. Please request a new one.')

  const valid = await otp.compareOtp(code, pending.otpHash)
  if (!valid) {
    pending.attempts += 1
    await pending.save()
    throw new ApiError(400, `Invalid code. ${otp.MAX_ATTEMPTS - pending.attempts} attempt(s) remaining.`)
  }

  // Success — this is the ONLY place a User document gets created from a
  // registration. The password is already bcrypt-hashed; skipPasswordHash
  // tells User's pre-save hook not to hash it a second time.
  const user = new User({
    name: pending.name,
    email: pending.email,
    password: pending.password,
    role: pending.role,
  })
  user.$locals.skipPasswordHash = true
  await user.save()

  await pending.deleteOne()

  // Seed the Trust Framework state immediately, same as the old direct-
  // registration path did.
  await recalculateTrust(user, { trigger: 'account_created' })

  email.sendWelcomeEmail(user.email, { name: user.name }).catch(() => {})

  return user
}

// ── Forgot Password ───────────────────────────────────────────────────────

async function initiateForgotPassword({ email: rawEmail }) {
  const normalizedEmail = rawEmail.toLowerCase().trim()
  const user = await User.findOne({ email: normalizedEmail })
  if (!user) throw new ApiError(404, 'No account found with this email')

  await issueOtp({ user, email: normalizedEmail, purpose: 'password_reset', name: user.name })
  return { email: normalizedEmail }
}

async function verifyForgotPasswordOtp({ email: rawEmail, code }) {
  const normalizedEmail = rawEmail.toLowerCase().trim()
  const { resetToken } = await verifyOtpAndIssueToken({ email: normalizedEmail, purpose: 'password_reset', code })
  return { resetToken }
}

async function resetPassword({ email: rawEmail, resetToken, newPassword }) {
  const normalizedEmail = rawEmail.toLowerCase().trim()
  await consumeResetToken({ email: normalizedEmail, purpose: 'password_reset', resetToken })

  const user = await User.findOne({ email: normalizedEmail })
  if (!user) throw new ApiError(404, 'Account not found')

  user.password = newPassword // plain — User's pre-save hook hashes it normally
  await user.save()

  email.sendPasswordChangedEmail(user.email, { name: user.name }).catch(() => {})
  return true
}

// ── Change Password (logged in) ──────────────────────────────────────────

async function initiateChangePassword(user, { currentPassword }) {
  const fresh = await User.findById(user._id).select('+password')
  const matches = await fresh.matchPassword(currentPassword)
  if (!matches) throw new ApiError(401, 'Current password is incorrect')

  await issueOtp({ user: fresh, email: fresh.email, purpose: 'change_password', name: fresh.name })
  return { email: fresh.email }
}

async function verifyChangePasswordOtp(user, { code }) {
  const { resetToken } = await verifyOtpAndIssueToken({ email: user.email, purpose: 'change_password', code })
  return { resetToken }
}

async function confirmChangePassword(user, { resetToken, newPassword }) {
  await consumeResetToken({ email: user.email, purpose: 'change_password', resetToken })

  const fresh = await User.findById(user._id)
  fresh.password = newPassword
  await fresh.save()

  email.sendPasswordChangedEmail(fresh.email, { name: fresh.name }).catch(() => {})
  return true
}

// ── Change Email (logged in) ──────────────────────────────────────────────

async function initiateChangeEmail(user, { newEmail: rawNewEmail }) {
  const normalizedNewEmail = rawNewEmail.toLowerCase().trim()
  if (normalizedNewEmail === user.email) throw new ApiError(400, 'This is already your current email address')

  const taken = await User.findOne({ email: normalizedNewEmail })
  if (taken) throw new ApiError(409, 'This email is already in use')

  // OTP goes to the NEW address — never the current one.
  await issueOtp({ user, email: normalizedNewEmail, purpose: 'change_email', name: user.name })
  return { email: normalizedNewEmail }
}

async function verifyChangeEmailOtp(user, { newEmail: rawNewEmail, code }) {
  const normalizedNewEmail = rawNewEmail.toLowerCase().trim()
  const doc = await OtpVerification.findOne({ email: normalizedNewEmail, purpose: 'change_email', user: user._id })
  if (!doc) throw new ApiError(404, 'No verification code was requested for this email')

  if (otp.attemptsExhausted(doc)) {
    await doc.deleteOne()
    throw new ApiError(429, 'Maximum verification attempts exceeded. Please start over.')
  }
  if (otp.isExpired(doc)) throw new ApiError(410, 'This code has expired. Please request a new one.')

  const valid = await otp.compareOtp(code, doc.otpHash)
  if (!valid) {
    doc.attempts += 1
    await doc.save()
    throw new ApiError(400, `Invalid code. ${otp.MAX_ATTEMPTS - doc.attempts} attempt(s) remaining.`)
  }

  // Success — update the email immediately (never before verification) and
  // invalidate the OTP record in the same step.
  const oldEmail = user.email
  const fresh = await User.findById(user._id)
  fresh.email = normalizedNewEmail
  await fresh.save()
  await doc.deleteOne()

  // Notify both addresses — the classic "did you do this?" security signal.
  email.sendEmailChangedEmail(oldEmail, { name: fresh.name, newEmail: normalizedNewEmail }).catch(() => {})
  email.sendEmailChangedEmail(normalizedNewEmail, { name: fresh.name, newEmail: normalizedNewEmail }).catch(() => {})

  return fresh
}

module.exports = {
  initiateRegistration,
  resendRegistrationOtp,
  verifyRegistrationOtp,
  initiateForgotPassword,
  verifyForgotPasswordOtp,
  resetPassword,
  initiateChangePassword,
  verifyChangePasswordOtp,
  confirmChangePassword,
  initiateChangeEmail,
  verifyChangeEmailOtp,
}
