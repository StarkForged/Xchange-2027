const notFound = (req, res, next) => {
  res.status(404).json({ message: `Route not found: ${req.originalUrl}` })
}

// Maps well-known library errors to the right status instead of a 500:
//   • CastError        — malformed ObjectId in the URL/body (`/listings/abc`)
//   • duplicate key    — unique index race (e.g. two registrations at once)
//   • multer           — file too large / too many files / wrong type
//   • body-parser      — malformed JSON or an oversized body
function classify(err) {
  if (err.name === 'ValidationError' && err.errors) {
    return { status: 400, message: Object.values(err.errors).map((e) => e.message).join(', ') }
  }
  if (err.name === 'CastError') {
    return err.kind === 'ObjectId'
      ? { status: 404, message: 'Not found' }
      : { status: 400, message: `Invalid value for ${err.path}` }
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || err.keyPattern || {})[0]
    return { status: 409, message: field ? `That ${field} is already in use` : 'Duplicate value' }
  }
  if (err.name === 'MulterError') {
    const messages = {
      LIMIT_FILE_SIZE:       'File is too large',
      LIMIT_FILE_COUNT:      'Too many files',
      LIMIT_UNEXPECTED_FILE: 'Too many files or unexpected file field',
    }
    return { status: 400, message: messages[err.code] || err.message }
  }
  // File-type rejections from our multer fileFilters
  if (/^Only .+ (files )?are allowed$/.test(err.message || '')) {
    return { status: 400, message: err.message }
  }
  if (err.type === 'entity.parse.failed') return { status: 400, message: 'Malformed JSON body' }
  if (err.type === 'entity.too.large')    return { status: 413, message: 'Request body is too large' }
  return null
}

const errorHandler = (err, req, res, _next) => {
  const known = classify(err)
  const statusCode = err.statusCode || known?.status || 500
  const isServerError = statusCode >= 500 && !err.isOperational
  // Never leak internal error text for unexpected 500s in production.
  const message = known?.message
    || (isServerError && process.env.NODE_ENV === 'production' ? 'Internal Server Error' : err.message)
    || 'Internal Server Error'

  if (process.env.NODE_ENV !== 'production') {
    console.error(`[${statusCode}] ${message}`)
    if (isServerError) console.error(err.stack)
  } else if (isServerError) {
    console.error(err)
  }

  res.status(statusCode).json({
    message,
    ...(process.env.NODE_ENV !== 'production' && isServerError ? { stack: err.stack } : {}),
  })
}

module.exports = { notFound, errorHandler }
