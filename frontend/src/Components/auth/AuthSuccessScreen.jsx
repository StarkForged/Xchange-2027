/**
 * Phase 11A.1 — the single reusable "action succeeded" screen. Used for
 * Account Created, Email Verified, Password Changed, and Email Updated so
 * every terminal success state in the auth flow looks and feels identical.
 */
export default function AuthSuccessScreen({ title, subtitle, ctaLabel = 'Continue', onContinue, autoContinueLabel }) {
  return (
    <div className="text-center space-y-6 py-2">
      <div className="mx-auto w-16 h-16 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center shadow-lg shadow-emerald-200/50">
        <svg className="w-8 h-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      </div>

      <div>
        <h2 className="text-xl font-bold text-gray-900">{title}</h2>
        {subtitle && <p className="text-sm text-gray-500 mt-2 leading-relaxed">{subtitle}</p>}
      </div>

      {onContinue && (
        <button
          type="button"
          onClick={onContinue}
          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
        >
          {ctaLabel}
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
          </svg>
        </button>
      )}
      {autoContinueLabel && (
        <p className="text-xs text-gray-400">{autoContinueLabel}</p>
      )}
    </div>
  )
}
