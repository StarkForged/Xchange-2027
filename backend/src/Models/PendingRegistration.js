const mongoose = require('mongoose')

/**
 * Phase 11A — holds a registration attempt until its OTP is verified. No
 * real User document is ever created from an unverified registration; this
 * is the "waiting room" so incomplete/unverified accounts never exist.
 *
 * `expiresAt` drives a Mongo TTL index so abandoned registrations clean
 * themselves up automatically — no cron job needed.
 */
const pendingRegistrationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Already bcrypt-hashed by authFlow.service.js before this document is
    // saved — never store a plain-text password, even temporarily.
    password: { type: String, required: true },
    role: { type: String, enum: ['buyer', 'seller'], default: 'buyer' },

    otpHash:      { type: String, required: true },
    otpExpiresAt: { type: Date, required: true },
    attempts:     { type: Number, default: 0 },
    resendCount:  { type: Number, default: 0 },
    lastSentAt:   { type: Date, default: Date.now },

    // TTL cutoff — a hard ceiling on how long an unverified registration can
    // linger, refreshed on every (re)send. Mongo's TTL monitor sweeps
    // expired documents automatically (typically within ~60s of expiry).
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
)

pendingRegistrationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

module.exports = mongoose.model('PendingRegistration', pendingRegistrationSchema)
