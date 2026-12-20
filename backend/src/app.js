const express = require('express')
const cors = require('cors')

const authRoutes         = require('./Routes/auth.routes')
const accountSecurityRoutes = require('./Routes/accountSecurity.routes')
const listingRoutes      = require('./Routes/listing.routes')
const chatRoutes         = require('./Routes/chat.routes')
const userRoutes         = require('./Routes/user.routes')
const notificationRoutes = require('./Routes/notification.routes')
const reviewRoutes       = require('./Routes/review.routes')
const reportRoutes       = require('./Routes/report.routes')
const adminRoutes        = require('./Routes/admin.routes')
const { notFound, errorHandler } = require('./Middleware/error.middleware')
const { stringBody } = require('./Middleware/stringBody.middleware')

const app = express()
app.disable('x-powered-by')
// Behind a proxy (Render/Railway/Vercel…) set TRUST_PROXY=1 so rate limits key
// on the real client IP instead of the proxy's.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1)

app.use(cors({
  origin: [process.env.CLIENT_URL || 'http://localhost:5173', 'http://localhost:3000'],
  credentials: true,
}))

app.use(express.json({ limit: '1mb' }))

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

app.use('/api/auth',          stringBody, authRoutes)
app.use('/api/account',       stringBody, accountSecurityRoutes)
app.use('/api/admin/login',   stringBody)
app.use('/api/listings',      listingRoutes)
app.use('/api/chats',         chatRoutes)
app.use('/api/users',         userRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/reviews',       reviewRoutes)
app.use('/api/reports',       reportRoutes)
app.use('/api/admin',         adminRoutes)

app.use(notFound)
app.use(errorHandler)

module.exports = app
