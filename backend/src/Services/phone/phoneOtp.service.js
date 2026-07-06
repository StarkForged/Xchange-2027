/**
 * Phase 11A — architecture-only placeholder for phone/SMS OTP.
 *
 * Deliberately NOT implemented — no SMS provider is wired up. This file
 * exists so a future phase can drop in a real provider (Twilio, MSG91, AWS
 * SNS, etc.) behind this exact interface without any caller needing to
 * change: it reuses the same generate/hash/compare primitives as email OTP
 * (backend/src/services/email/otp.service.js) so phone verification is
 * "just another channel," not a parallel system.
 *
 * Wiring it up later means: implement `deliverPhoneOtp()` to call a real
 * SMS API, then reuse the same OtpVerification-style persistence pattern
 * used by email OTP flows (see backend/src/Services/authFlow.service.js).
 */

const NOT_IMPLEMENTED = 'Phone/SMS OTP is not implemented yet — architecture only (Phase 11A).'

/**
 * @param {string} phone — E.164-formatted phone number
 * @param {string} otp — plaintext OTP to deliver
 */
async function deliverPhoneOtp(_phone, _otp) {
  throw new Error(NOT_IMPLEMENTED)
}

/** Placeholder for provider selection (Twilio/MSG91/etc.) once implemented. */
function getProviderName() {
  return process.env.SMS_PROVIDER || 'none'
}

module.exports = { deliverPhoneOtp, getProviderName }
