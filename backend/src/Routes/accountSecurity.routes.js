const express = require('express')
const {
  forgotPassword,
  verifyForgotPasswordOtp,
  resetPassword,
  initiateChangePassword,
  verifyChangePasswordOtp,
  confirmChangePassword,
  initiateChangeEmail,
  verifyChangeEmailOtp,
} = require('../Controllers/accountSecurity.controller')
const { protect } = require('../Middleware/auth.middleware')
const { otpRequestLimiter, otpVerifyLimiter, loginLimiter, resetLimiter } = require('../Middleware/otpRateLimit.middleware')

const router = express.Router()

// ── Forgot Password (public — the user isn't logged in yet) ─────────────────
router.post('/forgot-password',              otpRequestLimiter, forgotPassword)
router.post('/forgot-password/verify-otp',   otpVerifyLimiter,  verifyForgotPasswordOtp)
router.post('/forgot-password/reset',        resetLimiter, resetPassword)

// ── Change Password (logged in) ─────────────────────────────────────────────
router.post('/change-password/initiate',     protect, otpRequestLimiter, initiateChangePassword)
router.post('/change-password/verify-otp',   protect, otpVerifyLimiter,  verifyChangePasswordOtp)
router.post('/change-password/confirm',      protect, resetLimiter, confirmChangePassword)

// ── Change Email (logged in) ────────────────────────────────────────────────
router.post('/change-email/initiate',        protect, otpRequestLimiter, initiateChangeEmail)
router.post('/change-email/verify-otp',      protect, otpVerifyLimiter,  verifyChangeEmailOtp)

module.exports = router
