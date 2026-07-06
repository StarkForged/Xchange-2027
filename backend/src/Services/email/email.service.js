const { getTransporter, getFromAddress } = require('./mail.config')
const { render } = require('./template.service')

/**
 * Phase 11A — the single gateway every part of Xchange sends email through.
 * Future features (transaction receipts, review reminders, trust updates,
 * admin/report notifications, etc. — see the "Future Ready" section of the
 * phase spec) should add a new `sendXxxEmail()` here rather than touching
 * Nodemailer directly anywhere else in the codebase.
 */

async function sendMail({ to, subject, html }) {
  const transporter = getTransporter()
  await transporter.sendMail({ from: getFromAddress(), to, subject, html })
}

// ── OTP — shared by registration, forgot-password, change-password, change-email ──

async function sendOtpEmail(to, { name, otp, purpose, expiryMinutes }) {
  const html = render('otp', {
    name: name || 'there',
    otp,
    purpose: purpose || 'verify your identity',
    expiryMinutes: expiryMinutes ?? 10,
    year: new Date().getFullYear(),
  })
  await sendMail({ to, subject: `${otp} is your Xchange verification code`, html })
}

async function sendWelcomeEmail(to, { name }) {
  const html = render('welcome', {
    name: name || 'there',
    clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
    year: new Date().getFullYear(),
  })
  await sendMail({ to, subject: 'Welcome to Xchange!', html })
}

async function sendPasswordChangedEmail(to, { name, changedAt } = {}) {
  const html = render('passwordReset', {
    name: name || 'there',
    changedAt: (changedAt || new Date()).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
    year: new Date().getFullYear(),
  })
  await sendMail({ to, subject: 'Your Xchange password was changed', html })
}

async function sendEmailChangedEmail(to, { name, newEmail }) {
  const html = render('emailChanged', {
    name: name || 'there',
    newEmail,
    year: new Date().getFullYear(),
  })
  await sendMail({ to, subject: 'Your Xchange email address was changed', html })
}

module.exports = {
  sendMail,
  sendOtpEmail,
  sendWelcomeEmail,
  sendPasswordChangedEmail,
  sendEmailChangedEmail,
}
