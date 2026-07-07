const { getTransporter, getFromAddress } = require('./mail.config')
const { render } = require('./template.service')

/**
 * Phase 11A — the single gateway every part of Xchange sends email through.
 * Future features (transaction receipts, review reminders, trust updates,
 * admin/report notifications, etc. — see the "Future Ready" section of the
 * phase spec) should add a new `sendXxxEmail()` here rather than touching
 * Nodemailer directly anywhere else in the codebase.
 */

async function sendMail({ to, subject, html, text }) {
  const transporter = getTransporter()
  await transporter.sendMail({
    from: getFromAddress(),
    replyTo: getFromAddress(),
    to,
    subject,
    html,
    // A text/plain alternative is one of the biggest spam-score factors for
    // transactional mail — an HTML-only message is a common reason a
    // legitimately-sent email still lands in Spam/Junk instead of the inbox.
    text: text || htmlToPlainText(html),
  })
}

// Minimal, dependency-free HTML→text fallback — good enough for a spam-filter
// friendly alternative body, not meant to be a pixel-perfect rendering.
function htmlToPlainText(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

// ── OTP — shared by registration, forgot-password, change-password, change-email ──

async function sendOtpEmail(to, { name, otp, purpose, expiryMinutes }) {
  const resolvedExpiry = expiryMinutes ?? 10
  const resolvedPurpose = purpose || 'verify your identity'
  const html = render('otp', {
    name: name || 'there',
    otp,
    purpose: resolvedPurpose,
    expiryMinutes: resolvedExpiry,
    year: new Date().getFullYear(),
  })
  const text = `Hi ${name || 'there'},\n\nUse this code to ${resolvedPurpose}: ${otp}\n\nThis code expires in ${resolvedExpiry} minutes.\n\nDidn't request this code? You can safely ignore this email.\n\n— Xchange`
  await sendMail({ to, subject: `${otp} is your Xchange verification code`, html, text })
}

async function sendWelcomeEmail(to, { name }) {
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173'
  const html = render('welcome', {
    name: name || 'there',
    clientUrl,
    year: new Date().getFullYear(),
  })
  const text = `Welcome, ${name || 'there'}!\n\nYour email has been verified and your Xchange account is ready to go.\n\nStart exploring: ${clientUrl}\n\n— Xchange`
  await sendMail({ to, subject: 'Welcome to Xchange!', html, text })
}

async function sendPasswordChangedEmail(to, { name, changedAt } = {}) {
  const changedAtLabel = (changedAt || new Date()).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
  const html = render('passwordReset', {
    name: name || 'there',
    changedAt: changedAtLabel,
    year: new Date().getFullYear(),
  })
  const text = `Hi ${name || 'there'},\n\nYour Xchange account password was changed on ${changedAtLabel}.\n\nDidn't make this change? Contact support immediately.\n\n— Xchange`
  await sendMail({ to, subject: 'Your Xchange password was changed', html, text })
}

async function sendEmailChangedEmail(to, { name, newEmail }) {
  const html = render('emailChanged', {
    name: name || 'there',
    newEmail,
    year: new Date().getFullYear(),
  })
  const text = `Hi ${name || 'there'},\n\nThe email address on your Xchange account was changed to ${newEmail}.\n\nDidn't make this change? Contact support immediately.\n\n— Xchange`
  await sendMail({ to, subject: 'Your Xchange email address was changed', html, text })
}

module.exports = {
  sendMail,
  sendOtpEmail,
  sendWelcomeEmail,
  sendPasswordChangedEmail,
  sendEmailChangedEmail,
}
