import api from './axios'

/**
 * Phase 11A.1 — frontend client for the Phase 11A account-security OTP
 * endpoints (backend/src/Routes/accountSecurity.routes.js, mounted at
 * /api/account). Forgot password is public; change password / change email
 * require the logged-in user's token (attached automatically by ./axios).
 */

// ── Forgot Password ───────────────────────────────────────────────────────

export const forgotPasswordAPI = async (email) => {
  const { data } = await api.post('/account/forgot-password', { email })
  return data
}

export const verifyForgotPasswordOtpAPI = async ({ email, otp }) => {
  const { data } = await api.post('/account/forgot-password/verify-otp', { email, otp })
  return data // { resetToken }
}

export const resetPasswordAPI = async ({ email, resetToken, newPassword }) => {
  const { data } = await api.post('/account/forgot-password/reset', { email, resetToken, newPassword })
  return data
}

// ── Change Password (logged in) ──────────────────────────────────────────

export const initiateChangePasswordAPI = async (currentPassword) => {
  const { data } = await api.post('/account/change-password/initiate', { currentPassword })
  return data
}

export const verifyChangePasswordOtpAPI = async (otp) => {
  const { data } = await api.post('/account/change-password/verify-otp', { otp })
  return data // { resetToken }
}

export const confirmChangePasswordAPI = async ({ resetToken, newPassword }) => {
  const { data } = await api.post('/account/change-password/confirm', { resetToken, newPassword })
  return data
}

// ── Change Email (logged in) ──────────────────────────────────────────────

export const initiateChangeEmailAPI = async (newEmail) => {
  const { data } = await api.post('/account/change-email/initiate', { newEmail })
  return data
}

export const verifyChangeEmailOtpAPI = async ({ newEmail, otp }) => {
  const { data } = await api.post('/account/change-email/verify-otp', { newEmail, otp })
  return data // { email }
}
