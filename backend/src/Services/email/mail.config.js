const nodemailer = require('nodemailer')

/**
 * Phase 11A — single Nodemailer transporter for all of Xchange. Credentials
 * come exclusively from environment variables (never hardcoded); see
 * .env.example / README for MAIL_HOST / MAIL_PORT / MAIL_USER / MAIL_PASS /
 * MAIL_FROM. Built as a generic SMTP transport so swapping Gmail for any
 * other provider later is a config change, not a code change.
 */

let transporter = null

function getTransporter() {
  if (transporter) return transporter

  const { MAIL_HOST, MAIL_PORT, MAIL_USER, MAIL_PASS } = process.env
  if (!MAIL_HOST || !MAIL_USER || !MAIL_PASS) {
    throw new Error(
      'Email is not configured — set MAIL_HOST, MAIL_PORT, MAIL_USER and MAIL_PASS in .env'
    )
  }

  const port = Number(MAIL_PORT) || 587

  transporter = nodemailer.createTransport({
    host: MAIL_HOST,
    port,
    secure: port === 465, // 465 = implicit TLS; 587/25 use STARTTLS
    auth: { user: MAIL_USER, pass: MAIL_PASS },
  })

  return transporter
}

function getFromAddress() {
  const address = process.env.MAIL_FROM || process.env.MAIL_USER
  // A bare address with no display name (and a generic subject) is a classic
  // spam-filter red flag for transactional mail — give it a proper name.
  return `"Xchange" <${address}>`
}

module.exports = { getTransporter, getFromAddress }
