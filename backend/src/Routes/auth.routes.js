const express = require('express')
const {
  registerUser,
  resendRegisterOtp,
  verifyRegisterOtp,
  loginUser,
} = require('../Controllers/auth.controller')
const { otpRequestLimiter, otpVerifyLimiter, loginLimiter, resetLimiter } = require('../Middleware/otpRateLimit.middleware')

const router = express.Router()

// Phase 11A — registration now goes through OTP verification before any
// User document is created. Login is unchanged.
router.post('/register',                otpRequestLimiter, registerUser)
router.post('/register/resend-otp',      otpRequestLimiter, resendRegisterOtp)
router.post('/register/verify-otp',      otpVerifyLimiter,  verifyRegisterOtp)

router.post('/login',                   loginLimiter, loginUser)

module.exports = router
