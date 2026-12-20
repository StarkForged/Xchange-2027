const jwt = require('jsonwebtoken')
const User = require('../Models/User')
const ApiError = require('../Utils/ApiError')

exports.protect = async (req, res, next) => {
  try {
    let token
    const authHeader = req.headers.authorization

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1]
    }

    if (!token) {
      throw new ApiError(401, 'Not authorized, token missing')
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET)
    const user = await User.findById(decoded.id)

    if (!user) {
      throw new ApiError(401, 'Not authorized, user not found')
    }
    if (user.tokenIssuedBeforePasswordChange(decoded.iat)) {
      throw new ApiError(401, 'Your password was changed. Please sign in again.')
    }

    if (user.accountStatus === 'suspended') {
      throw new ApiError(403, 'Your account has been suspended. Contact support.')
    }
    if (user.accountStatus === 'banned') {
      throw new ApiError(403, 'Your account has been banned.')
    }

    req.user = user
    next()
  } catch (err) {
    if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
      return next(new ApiError(401, 'Not authorized, token invalid or expired'))
    }
    next(err)
  }
}

exports.requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return next(new ApiError(403, 'Admin access required'))
  }
  next()
}

// Decodes the bearer token if present, but never rejects the request —
// used on public routes that need to know "is this the owner/an admin
// viewing?" without requiring login (e.g. listing detail).
exports.attachUserIfPresent = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1]
      const decoded = jwt.verify(token, process.env.JWT_SECRET)
      const user = await User.findById(decoded.id)
      if (user && !user.tokenIssuedBeforePasswordChange(decoded.iat)) req.user = user
    }
  } catch {
    // invalid/expired token on a public route — treat as anonymous
  }
  next()
}

