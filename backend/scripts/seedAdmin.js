/**
 * One-time admin seed script.
 * Creates the single administrator account. Safe to re-run — updates if already exists.
 *
 * Usage (from project root):
 *   node backend/scripts/seedAdmin.js
 *   (reads ADMIN_EMAIL / ADMIN_PASSWORD from backend/.env)
 */

require('dotenv').config({ path: require('path').join(__dirname, '../.env') })

const mongoose = require('mongoose')
const User     = require('../src/Models/User')

// Credentials come from backend/.env — never hardcode them here.
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').toLowerCase().trim()
const ADMIN_PASS  = process.env.ADMIN_PASSWORD || ''
const ADMIN_NAME  = process.env.ADMIN_NAME || 'Admin'

if (!ADMIN_EMAIL || ADMIN_PASS.length < 8) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) in backend/.env first.')
  process.exit(1)
}

async function seed() {
  await mongoose.connect(process.env.MONGO_URI)
  console.log('MongoDB connected.')

  const existing = await User.findOne({ email: ADMIN_EMAIL })

  if (existing) {
    existing.role          = 'admin'
    existing.password      = ADMIN_PASS   // pre('save') hook handles hashing
    existing.accountStatus = 'active'
    existing.name          = ADMIN_NAME
    await existing.save()
    console.log(`Admin account updated → ${ADMIN_EMAIL}`)
  } else {
    await User.create({
      name:          ADMIN_NAME,
      email:         ADMIN_EMAIL,
      password:      ADMIN_PASS,          // pre('save') hook handles hashing
      role:          'admin',
      accountStatus: 'active',
    })
    console.log(`Admin account created → ${ADMIN_EMAIL}`)
  }

  await mongoose.disconnect()
  console.log('Done.')
}

seed().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
