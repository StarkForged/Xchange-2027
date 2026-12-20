const ApiError = require('../Utils/ApiError')

/**
 * Auth / account endpoints only ever take flat string fields (email,
 * password, otp, tokens…). Rejecting anything else up front closes NoSQL
 * operator injection (`{"email": {"$ne": null}}`) and the 500s that
 * `.toLowerCase()` / `.length` on a non-string used to cause.
 */
const MAX_FIELD_LENGTH = 1000

function stringBody(req, _res, next) {
  const body = req.body
  if (body === undefined || body === null) return next()
  if (typeof body !== 'object' || Array.isArray(body)) {
    return next(new ApiError(400, 'Invalid request body'))
  }
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined || value === null) continue
    if (typeof value !== 'string') return next(new ApiError(400, `${key} must be text`))
    if (value.length > MAX_FIELD_LENGTH) return next(new ApiError(400, `${key} is too long`))
  }
  next()
}

module.exports = { stringBody }
