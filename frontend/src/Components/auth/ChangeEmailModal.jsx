import { useState, useEffect } from 'react'
import OtpVerificationStep from './OtpVerificationStep'
import AuthSuccessScreen from './AuthSuccessScreen'
import { initiateChangeEmailAPI, verifyChangeEmailOtpAPI } from '../../api/accountSecurity.api'
import { getSendCodeErrorMessage } from '../../utils/otpErrors'

const OTP_EXPIRY_MINUTES = 10
const RESEND_COOLDOWN_SECONDS = 60

/**
 * Phase 11A.1 — reusable "Change Email" OTP flow, used from Settings.
 * Enter New Email → OTP (sent to the NEW address) → Email Updated.
 */
export default function ChangeEmailModal({ onClose, onSuccess }) {
  const [step, setStep] = useState('email') // 'email' | 'otp' | 'success'
  const [newEmail, setNewEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [loading, setLoading] = useState(false)
  const [timers, setTimers] = useState({ otpExpiresAt: null, resendAvailableAt: null })

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const startTimers = () => {
    const now = Date.now()
    setTimers({
      otpExpiresAt: new Date(now + OTP_EXPIRY_MINUTES * 60_000),
      resendAvailableAt: new Date(now + RESEND_COOLDOWN_SECONDS * 1000),
    })
  }

  const handleEmailSubmit = async (e) => {
    e.preventDefault()
    if (!newEmail) { setEmailError('Email is required'); return }
    if (!/\S+@\S+\.\S+/.test(newEmail)) { setEmailError('Enter a valid email address'); return }

    setLoading(true)
    setEmailError('')
    try {
      await initiateChangeEmailAPI(newEmail)
      startTimers()
      setStep('otp')
    } catch (err) {
      setEmailError(getSendCodeErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const handleVerify = async (code) => {
    const { email } = await verifyChangeEmailOtpAPI({ newEmail, otp: code })
    setStep('success')
    onSuccess?.(email)
  }

  const handleResend = async () => {
    await initiateChangeEmailAPI(newEmail)
    startTimers()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        {step !== 'success' && (
          <button onClick={onClose} className="absolute top-3 right-3 w-7 h-7 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors" aria-label="Close">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        )}

        {step === 'email' && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-bold text-gray-900">Change Email Address</h3>
              <p className="text-xs text-gray-400 mt-1">We'll send a verification code to your new email address.</p>
            </div>
            <form onSubmit={handleEmailSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">New Email Address</label>
                <input
                  type="email"
                  autoFocus
                  value={newEmail}
                  onChange={(e) => { setNewEmail(e.target.value); setEmailError('') }}
                  className={`w-full px-4 py-2.5 rounded-xl border text-sm outline-none transition-all ${
                    emailError ? 'border-red-400 bg-red-50 focus:ring-2 focus:ring-red-100' : 'border-gray-200 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100'
                  }`}
                  placeholder="you@example.com"
                  autoComplete="email"
                />
                {emailError && <p className="mt-1.5 text-xs text-red-600 font-medium">{emailError}</p>}
              </div>
              <button
                type="submit"
                disabled={loading || !newEmail}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading && (
                  <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                  </svg>
                )}
                {loading ? 'Sending verification code...' : 'Send Verification Code'}
              </button>
            </form>
          </div>
        )}

        {step === 'otp' && (
          <OtpVerificationStep
            email={newEmail}
            description="We've sent a 6-digit code to your new address"
            otpExpiresAt={timers.otpExpiresAt}
            resendAvailableAt={timers.resendAvailableAt}
            onVerify={handleVerify}
            onResend={handleResend}
            restartLabel="start over"
            onRestart={onClose}
          />
        )}

        {step === 'success' && (
          <AuthSuccessScreen
            title="Email Updated Successfully"
            subtitle={`Your account email is now ${newEmail}.`}
            ctaLabel="Done"
            onContinue={onClose}
          />
        )}
      </div>
    </div>
  )
}
