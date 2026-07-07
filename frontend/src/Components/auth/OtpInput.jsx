import { useRef, useEffect, useCallback } from 'react'

/**
 * Phase 11A.1 — the one shared six-box OTP input. Used by every OTP-gated
 * flow (registration, forgot password, change password, change email) so
 * there is exactly one place this interaction is implemented.
 *
 * Supports: auto-focus, auto-advance, backspace navigation, left/right
 * arrow-key navigation, pasting a full code, numeric mobile keyboard,
 * Enter-to-submit, and screen-reader-friendly labelling.
 */
export default function OtpInput({
  length = 6,
  value,
  onChange,
  onComplete,
  onEnter,
  disabled = false,
  error = false,
  autoFocus = true,
}) {
  const inputRefs = useRef([])
  const digits = Array.from({ length }, (_, i) => value[i] || '')

  useEffect(() => {
    if (autoFocus) inputRefs.current[0]?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const setDigit = useCallback((index, char) => {
    const next = digits.slice()
    next[index] = char
    const joined = next.join('')
    onChange(joined)
    if (joined.length === length && !next.includes('')) onComplete?.(joined)
  }, [digits, length, onChange, onComplete])

  const handleChange = (index, e) => {
    const raw = e.target.value.replace(/\D/g, '')
    if (!raw) { setDigit(index, ''); return }

    // A full/partial paste can land in a single box depending on the
    // browser — spread it across the remaining boxes either way.
    if (raw.length > 1) {
      const chars = raw.slice(0, length - index).split('')
      const next = digits.slice()
      chars.forEach((c, i) => { next[index + i] = c })
      const joined = next.join('')
      onChange(joined)
      const lastFilled = Math.min(index + chars.length, length - 1)
      inputRefs.current[lastFilled]?.focus()
      if (joined.length === length && !next.includes('')) onComplete?.(joined)
      return
    }

    setDigit(index, raw)
    if (index < length - 1) inputRefs.current[index + 1]?.focus()
  }

  const handleKeyDown = (index, e) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        setDigit(index, '')
      } else if (index > 0) {
        inputRefs.current[index - 1]?.focus()
        setDigit(index - 1, '')
      }
      e.preventDefault()
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus()
      e.preventDefault()
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      inputRefs.current[index + 1]?.focus()
      e.preventDefault()
    } else if (e.key === 'Enter') {
      onEnter?.(digits.join(''))
    }
  }

  const handlePaste = (e) => {
    e.preventDefault()
    const pasted = (e.clipboardData || window.clipboardData).getData('text').replace(/\D/g, '').slice(0, length)
    if (!pasted) return
    const filled = pasted.split('')
    const next = Array.from({ length }, (_, i) => filled[i] || '')
    onChange(next.join(''))
    const focusIndex = Math.min(pasted.length, length - 1)
    inputRefs.current[focusIndex]?.focus()
    if (pasted.length === length) onComplete?.(pasted)
  }

  return (
    <div role="group" aria-label="Verification code" className="flex items-center justify-center gap-2 sm:gap-3">
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => { inputRefs.current[i] = el }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          pattern="\d*"
          maxLength={1}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${i + 1} of ${length}`}
          onChange={(e) => handleChange(i, e)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
          className={`w-10 h-12 sm:w-12 sm:h-14 text-center text-xl sm:text-2xl font-bold rounded-xl border-2 outline-none transition-all duration-150 ${
            disabled ? 'bg-gray-50 border-gray-200 text-gray-400 cursor-not-allowed' : (
              error
                ? 'border-red-400 bg-red-50 text-red-600 focus:ring-4 focus:ring-red-100'
                : 'border-gray-200 bg-white text-gray-900 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100'
            )
          }`}
        />
      ))}
    </div>
  )
}
