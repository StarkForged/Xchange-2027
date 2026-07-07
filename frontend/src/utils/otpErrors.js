/**
 * Phase 11A.1 — translates raw backend error messages into the sanitized,
 * user-facing copy specified for the OTP UI. Never renders a backend
 * message, status code, or stack trace directly — this is the one place
 * that mapping happens so every OTP screen shows consistent wording.
 *
 * `err` is expected in the shape the shared axios interceptor rejects with:
 * `{ message, status, data }` (see api/axios.js).
 */
export function getOtpErrorMessage(err, { restartLabel = 'start over' } = {}) {
  const msg = err?.message || ''

  if (!err?.status) {
    return 'Network error. Please check your connection.'
  }
  if (/invalid code/i.test(msg)) {
    return 'Incorrect verification code. Please try again.'
  }
  if (/expired/i.test(msg) && !/session/i.test(msg)) {
    return 'Your verification code has expired. Request a new code to continue.'
  }
  if (/maximum verification attempts/i.test(msg)) {
    return `Verification failed. Please ${restartLabel}.`
  }
  if (/maximum resend attempts/i.test(msg)) {
    return `Maximum resend attempts reached. Please ${restartLabel}.`
  }
  if (/please wait/i.test(msg)) {
    // Timing info, not a security detail — safe to surface as-is.
    return msg
  }
  if (/no pending registration|no verification code was requested|session has expired/i.test(msg)) {
    return `Your session has expired. Please ${restartLabel}.`
  }
  if (/already exists/i.test(msg)) {
    return 'An account with this email already exists.'
  }
  if (/already in use/i.test(msg)) {
    return 'This email is already in use.'
  }
  if (/incorrect|not found/i.test(msg) && err.status === 401) {
    return 'That password is incorrect.'
  }
  return 'Something went wrong. Please try again.'
}

/** Sanitized message for a failed "send code" request (initiate/resend). */
export function getSendCodeErrorMessage(err) {
  if (!err?.status) return 'Network error. Please check your connection.'
  if (/please wait/i.test(err.message || '')) return err.message
  if (/maximum resend attempts/i.test(err.message || '')) return 'Maximum resend attempts reached. Please restart.'
  return 'Unable to send verification code. Please try again.'
}
