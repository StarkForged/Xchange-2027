/**
 * Phase 11A.1 — small step indicator for the Register / Forgot Password
 * wizards. Purely presentational.
 */
export default function StepProgress({ steps, current }) {
  return (
    <div className="flex items-center justify-center gap-2 mb-6" aria-label={`Step ${current + 1} of ${steps.length}`}>
      {steps.map((label, i) => (
        <div key={label} className="flex items-center gap-2">
          <div className="flex flex-col items-center gap-1">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold transition-colors duration-200 ${
                i < current ? 'bg-indigo-600 text-white'
                  : i === current ? 'bg-indigo-600 text-white ring-4 ring-indigo-100'
                  : 'bg-gray-100 text-gray-400'
              }`}
            >
              {i < current ? (
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              ) : i + 1}
            </div>
            <span className={`text-[10px] font-medium hidden sm:block ${i === current ? 'text-indigo-600' : 'text-gray-400'}`}>{label}</span>
          </div>
          {i < steps.length - 1 && (
            <div className={`w-6 sm:w-10 h-0.5 rounded-full transition-colors duration-200 ${i < current ? 'bg-indigo-600' : 'bg-gray-100'}`} />
          )}
        </div>
      ))}
    </div>
  )
}
