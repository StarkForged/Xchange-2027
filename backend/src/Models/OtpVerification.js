const mongoose = require('mongoose')

/**
 * Phase 11A — the single generic OTP record used by every non-registration
 * OTP flow (forgot password, change password, change email). Registration
 * has its own model (PendingRegistration) because it also has to hold the
 * not-yet-created user's name/password/role; these three flows only ever
 * need "which email got a code, for what purpose."
 *
 * Verification is two steps on purpose: verifying the OTP issues a
 * short-lived, single-use `resetToken` (hashed at rest, same as the OTP
 * itself) that the second step (set new password / the email is already
 * updated for change-email) must present. That's what makes "OTP invalid
 * immediately after verification" true even though the flow needs a second
 * request after the code is checked.
 */
const otpVerificationSchema = new mongoose.Schema(
  {
    user:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // The email address the OTP was actually sent to — for change_email
    // this is the NEW address, never the account's current one.
    email: { type: String, required: true, lowercase: true, trim: true },
    purpose: {
      type: String,
      enum: ['password_reset', 'change_password', 'change_email'],
      required: true,
    },

    otpHash:      { type: String, required: true },
    otpExpiresAt: { type: Date, required: true },
    attempts:     { type: Number, default: 0 },
    resendCount:  { type: Number, default: 0 },
    lastSentAt:   { type: Date, default: Date.now },

    // Set once the OTP itself has been successfully verified — the OTP
    // fields above become dead weight from this point on (single-use).
    verified: { type: Boolean, default: false },
    resetTokenHash:      { type: String, default: null },
    resetTokenExpiresAt: { type: Date, default: null },

    expiresAt: { type: Date, required: true }, // TTL cutoff, see PendingRegistration
  },
  { timestamps: true }
)

otpVerificationSchema.index({ email: 1, purpose: 1 })
otpVerificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

module.exports = mongoose.model('OtpVerification', otpVerificationSchema)
