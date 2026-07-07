import { Link } from 'react-router-dom'

/**
 * Phase 11A.1 — shared branded shell for every standalone auth page
 * (Login, Register, Forgot Password). Keeps the Xchange logo header + white
 * rounded card consistent instead of each page re-implementing it.
 */
export default function AuthShell({ tagline, title, children, maxWidth = 'max-w-md' }) {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4 py-10">
      <div className={`w-full ${maxWidth}`}>
        <div className="text-center mb-8">
          <Link to="/" className="text-3xl font-bold text-indigo-600 hover:text-indigo-700">
            Xchange
          </Link>
          {tagline && <p className="text-gray-500 mt-1 text-sm">{tagline}</p>}
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 transition-all duration-200">
          {title && <h2 className="text-xl font-semibold text-gray-900 mb-6">{title}</h2>}
          {children}
        </div>
      </div>
    </div>
  )
}
