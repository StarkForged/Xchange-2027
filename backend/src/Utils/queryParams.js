/**
 * Helpers for untrusted request input.
 *
 * Express parses `?a=1&a=2` into an array, and JSON bodies can carry objects
 * where a string was expected — both used to crash handlers (`.trim()` on an
 * array) or reach Mongo as operators. These coerce to the expected shape.
 */

/** Escapes RegExp metacharacters so user text matches literally (no ReDoS, no "Invalid regular expression" 500s). */
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A single trimmed string, or `fallback` when the value is missing / not a plain string. */
const str = (v, fallback = '', maxLen = 200) => {
  if (Array.isArray(v)) v = v[0]
  if (typeof v !== 'string') return fallback
  return v.trim().slice(0, maxLen)
}

/** Case-insensitive literal-match RegExp for a search box, or null if empty. */
const searchRegex = (v, maxLen = 100) => {
  const s = str(v, '', maxLen)
  return s ? new RegExp(escapeRegex(s), 'i') : null
}

/** Positive integer from the query, clamped to [min, max]. */
const intParam = (v, fallback, { min = 1, max = 100 } = {}) => {
  const n = parseInt(str(v, ''), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.min(Math.max(n, min), max)
}

module.exports = { escapeRegex, str, searchRegex, intParam }
