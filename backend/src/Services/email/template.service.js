const fs = require('fs')
const path = require('path')

/**
 * Phase 11A — loads HTML email templates from backend/src/templates and
 * fills in `{{placeholder}}` tokens. Deliberately not a templating engine
 * dependency (Handlebars/EJS/etc.) — the substitution need here is simple
 * enough that a dependency-free string replace keeps the email service
 * self-contained.
 */

const TEMPLATES_DIR = path.join(__dirname, '..', '..', 'templates')
const cache = new Map()

function loadTemplate(name) {
  if (cache.has(name)) return cache.get(name)
  const filePath = path.join(TEMPLATES_DIR, `${name}.html`)
  const raw = fs.readFileSync(filePath, 'utf8')
  cache.set(name, raw)
  return raw
}

/**
 * @param {string} name — template filename without extension (e.g. 'otp')
 * @param {object} vars — values substituted for every `{{key}}` occurrence
 * @returns {string} rendered HTML
 */
function render(name, vars = {}) {
  let html = loadTemplate(name)
  for (const [key, value] of Object.entries(vars)) {
    html = html.split(`{{${key}}}`).join(value === undefined || value === null ? '' : String(value))
  }
  return html
}

module.exports = { render }
