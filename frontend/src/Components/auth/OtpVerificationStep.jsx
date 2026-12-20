import { useState, useEffect, useRef, useCallback } from 'react'
import OtpInput from './OtpInput'
import { getOtpErrorMessage, getSendCodeErrorMessage } from '../../utils/otpErrors'

const OTP_LENGTH = 6

function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function isFatal(rawMessage = '') {
  return /maximum verification attempts|maximum resend attempts|no pending registration|no verification code was requested/i.test(rawMessage)
}

/**
 * Phase 11A.1 — the single reusable OTP verification step. Registration,
 * Forgot Password, Change Password, and Change Email all render this exact
 * component; only the copy (title/description) and the two async callbacks
 * differ per flow.
 *
 * @param {string} email                 — where the code was sent (for display)
 * @param {string} title                 — e.g. "Verification Code"
 * @param {string} description           — e.g. "We sent a 6-digit code to"
 * @param {Date|string} otpExpiresAt      — drives the "Expires in mm:ss" countdown
 * @param {Date|string} resendAvailableAt — drives the "Resend available in Ns" countdown
 * @param {(code:string)=>Promise<void>} onVerify
 * @param {()=>Promise<{otpExpiresAt, resendAvailableAt}>} onResend
 * @param {string} restartLabel          — e.g. "restart registration"
 * @param {()=>void} onRestart           — called after a fatal (unrecoverable) error
 */
export default function OtpVerificationStep({
  email,
  title = 'Verification Code',
  description = "We've sent a 6-digit code to",
  otpExpiresAt,
  resendAvailableAt,
  onVerify,
  onResend,
  restartLabel = 'start over',
  onRestart,
}) {
  const [code, setCode] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [resending, setResending] = useState(false)
  const [error, setError] = useState('')
  const [fatal, setFatal] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [attemptKey, setAttemptKey] = useState(0) // bumped to remount OtpInput and re-focus box 1
  const submittedRef = useRef(false)

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const expiresInMs = otpExpiresAt ? new Date(otpExpiresAt).getTime() - now : null
  const resendInMs = resendAvailableAt ? new Date(resendAvailableAt).getTime() - now : 0
  const isExpired = expiresInMs !== null && expiresInMs <= 0
  const canResend = resendInMs <= 0

  const runVerify = useCallback(async (submittedCode) => {
    if (submittedRef.current || fatal) return
    submittedRef.current = true
    setVerifying(true)
    setError('')
    try {
      await onVerify(submittedCode)
    } catch (err) {
      const rawMessage = err?.message || ''
      if (isFatal(rawMessage)) setFatal(true)
      setError(getOtpErrorMessage(err, { restartLabel }))
      setCode('')
      setAttemptKey((k) => k + 1)
    } finally {
      setVerifying(false)
      submittedRef.current = false
    }
  }, [onVerify, restartLabel, fatal])

  const handleResend = async () => {
    if (resending || !canResend || fatal) return
    setResending(true)
    setError('')
    try {
      await onResend()
      setCode('')
      setAttemptKey((k) => k + 1)
    } catch (err) {
      const rawMessage = err?.message || ''
      if (isFatal(rawMessage)) setFatal(true)
      setError(getSendCodeErrorMessage(err))
    } finally {
      setResending(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-gray-900">{title}</h2>
        <p className="text-sm text-gray-500 mt-1.5">
          {description} <span className="font-semibold text-gray-700">{email}</span>
        </p>
      </div>

      <OtpInput
        key={attemptKey}
        length={OTP_LENGTH}
        value={code}
        onChange={setCode}
        onComplete={runVerify}
        onEnter={runVerify}
        disabled={verifying || fatal}
        error={!!error}
      />

      {/* Expiry countdown */}
      {!fatal && otpExpiresAt && (
        <p className="text-center text-xs text-gray-400">
          {isExpired ? (
            <span className="text-red-500 font-semibold">Code expired</span>
          ) : (
            <>Expires in <span className="font-mono font-semibold text-gray-600">{formatCountdown(expiresInMs)}</span></>
          )}
        </p>
      )}

      {/* Error message */}
      {error && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-600" role="alert">
          <svg className="w-4 h-4 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <span>{error}</span>
        </div>
      )}

      {verifying && (
        <p className="text-center text-sm text-indigo-600 font-medium flex items-center justify-center gap-2">
          <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
          </svg>
          Verifying...
        </p>
      )}

      {/* Resend / restart */}
      <div className="text-center">
        {fatal ? (
          <button
            type="button"
            onClick={onRestart}
            className="text-sm font-semibold text-indigo-600 hover:text-indigo-700"
          >
            Start over →
          </button>
        ) : canResend ? (
          <button
            type="button"
            onClick={handleResend}
            disabled={resending}
            className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {resending ? 'Sending…' : 'Resend OTP'}
          </button>
        ) : (
          <p className="text-xs text-gray-400">
            Resend available in <span className="font-mono font-semibold text-gray-600">{Math.ceil(resendInMs / 1000)}s</span>
          </p>
        )}
      </div>
    </div>
  )
}
