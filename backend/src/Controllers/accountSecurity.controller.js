/**
 * Phase 11A — thin controllers for the three OTP-gated account-security
 * flows (forgot password, change password, change email). All business
 * logic lives in Services/authFlow.service.js.
 */

const ApiError = require('../Utils/ApiError')
const authFlow = require('../Services/authFlow.service')
const generateToken = require('../Utils/generateToken')

// ── Forgot Password ───────────────────────────────────────────────────────

// POST /api/account/forgot-password
exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body
    if (!email) throw new ApiError(400, 'Email is required')

    const result = await authFlow.initiateForgotPassword({ email })
    res.json({ message: 'Verification code sent to your email', ...result })
  } catch (err) {
    next(err)
  }
}

// POST /api/account/forgot-password/verify-otp
exports.verifyForgotPasswordOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body
    if (!email || !otp) throw new ApiError(400, 'Email and code are required')

    const result = await authFlow.verifyForgotPasswordOtp({ email, code: otp })
    res.json({ message: 'Code verified', ...result })
  } catch (err) {
    next(err)
  }
}

// POST /api/account/forgot-password/reset
exports.resetPassword = async (req, res, next) => {
  try {
    const { email, resetToken, newPassword } = req.body
    if (!email || !resetToken || !newPassword) {
      throw new ApiError(400, 'Email, resetToken and newPassword are required')
    }
    if (newPassword.length < 6) throw new ApiError(400, 'Password must be at least 6 characters')
    if (newPassword.length > 72) throw new ApiError(400, 'Password must be at most 72 characters')

    await authFlow.resetPassword({ email, resetToken, newPassword })
    res.json({ message: 'Password reset successful. Please log in with your new password.' })
  } catch (err) {
    next(err)
  }
}

// ── Change Password (logged in) ──────────────────────────────────────────

// POST /api/account/change-password/initiate
exports.initiateChangePassword = async (req, res, next) => {
  try {
    const { currentPassword } = req.body
    if (!currentPassword) throw new ApiError(400, 'Current password is required')

    const result = await authFlow.initiateChangePassword(req.user, { currentPassword })
    res.json({ message: 'Verification code sent to your email', ...result })
  } catch (err) {
    next(err)
  }
}

// POST /api/account/change-password/verify-otp
exports.verifyChangePasswordOtp = async (req, res, next) => {
  try {
    const { otp } = req.body
    if (!otp) throw new ApiError(400, 'Code is required')

    const result = await authFlow.verifyChangePasswordOtp(req.user, { code: otp })
    res.json({ message: 'Code verified', ...result })
  } catch (err) {
    next(err)
  }
}

// POST /api/account/change-password/confirm
exports.confirmChangePassword = async (req, res, next) => {
  try {
    const { resetToken, newPassword } = req.body
    if (!resetToken || !newPassword) throw new ApiError(400, 'resetToken and newPassword are required')
    if (newPassword.length < 6) throw new ApiError(400, 'Password must be at least 6 characters')
    if (newPassword.length > 72) throw new ApiError(400, 'Password must be at most 72 characters')

    await authFlow.confirmChangePassword(req.user, { resetToken, newPassword })
    // Changing the password signs out every other session (older tokens are
    // rejected) — hand this session a fresh token so it stays signed in.
    res.json({ message: 'Password changed successfully', token: generateToken(req.user._id) })
  } catch (err) {
    next(err)
  }
}

// ── Change Email (logged in) ──────────────────────────────────────────────

// POST /api/account/change-email/initiate
exports.initiateChangeEmail = async (req, res, next) => {
  try {
    const { newEmail } = req.body
    if (!newEmail) throw new ApiError(400, 'New email is required')

    const result = await authFlow.initiateChangeEmail(req.user, { newEmail })
    res.json({ message: 'Verification code sent to your new email address', ...result })
  } catch (err) {
    next(err)
  }
}

// POST /api/account/change-email/verify-otp
exports.verifyChangeEmailOtp = async (req, res, next) => {
  try {
    const { newEmail, otp } = req.body
    if (!newEmail || !otp) throw new ApiError(400, 'New email and code are required')

    const user = await authFlow.verifyChangeEmailOtp(req.user, { newEmail, code: otp })
    res.json({ message: 'Email address updated successfully', email: user.email })
  } catch (err) {
    next(err)
  }
}
