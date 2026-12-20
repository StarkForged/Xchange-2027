import { useState, useEffect } from 'react'
import useAuthStore from '../../Store/auth.Store'
import OtpVerificationStep from './OtpVerificationStep'
import AuthSuccessScreen from './AuthSuccessScreen'
import {
  initiateChangePasswordAPI,
  verifyChangePasswordOtpAPI,
  confirmChangePasswordAPI,
} from '../../api/accountSecurity.api'
import { getSendCodeErrorMessage } from '../../utils/otpErrors'

const OTP_EXPIRY_MINUTES = 10
const RESEND_COOLDOWN_SECONDS = 60

/**
 * Phase 11A.1 — reusable "Change Password" OTP flow, used from Settings.
 * Current Password → OTP (sent to the account's own email) → New Password → Success.
 */
export default function ChangePasswordModal({ onClose, onSuccess }) {
  const { user } = useAuthStore()
  const [step, setStep] = useState('current') // 'current' | 'otp' | 'new' | 'success'
  const [currentPassword, setCurrentPassword] = useState('')
  const [currentError, setCurrentError] = useState('')
  const [loading, setLoading] = useState(false)
  const [timers, setTimers] = useState({ otpExpiresAt: null, resendAvailableAt: null })
  const [resetToken, setResetToken] = useState('')

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordErrors, setPasswordErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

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

  const handleCurrentSubmit = async (e) => {
    e.preventDefault()
    if (!currentPassword) { setCurrentError('Current password is required'); return }
    setLoading(true)
    setCurrentError('')
    try {
      await initiateChangePasswordAPI(currentPassword)
      startTimers()
      setStep('otp')
    } catch (err) {
      setCurrentError(err?.status === 401 ? 'Current password is incorrect' : getSendCodeErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const handleVerify = async (code) => {
    const { resetToken: token } = await verifyChangePasswordOtpAPI(code)
    setResetToken(token)
    setStep('new')
  }

  const handleResend = async () => {
    await initiateChangePasswordAPI(currentPassword)
    startTimers()
  }

  const handleNewPasswordSubmit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!newPassword) errs.newPassword = 'Password is required'
    else if (newPassword.length < 6) errs.newPassword = 'Password must be at least 6 characters'
    if (confirmPassword !== newPassword) errs.confirmPassword = 'Passwords do not match'
    if (Object.keys(errs).length) { setPasswordErrors(errs); return }

    setSaving(true)
    setSaveError('')
    try {
      const data = await confirmChangePasswordAPI({ resetToken, newPassword })
      // Other sessions are signed out by the password change; keep this one.
      if (data?.token) useAuthStore.setState({ token: data.token })
      setStep('success')
    } catch {
      setSaveError('Unable to update your password. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const inputClass = (hasError) =>
    `w-full px-4 py-2.5 rounded-xl border text-sm outline-none transition-all ${
      hasError ? 'border-red-400 bg-red-50 focus:ring-2 focus:ring-red-100' : 'border-gray-200 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100'
    }`

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        {step !== 'success' && (
          <button onClick={onClose} className="absolute top-3 right-3 w-7 h-7 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors" aria-label="Close">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        )}

        {step === 'current' && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-bold text-gray-900">Change Password</h3>
              <p className="text-xs text-gray-400 mt-1">Confirm your current password to continue. We'll send a verification code to your email.</p>
            </div>
            <form onSubmit={handleCurrentSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">Current Password</label>
                <input
                  type="password"
                  autoFocus
                  value={currentPassword}
                  onChange={(e) => { setCurrentPassword(e.target.value); setCurrentError('') }}
                  className={inputClass(!!currentError)}
                  placeholder="Enter your current password"
                  autoComplete="current-password"
                />
                {currentError && <p className="mt-1.5 text-xs text-red-600 font-medium">{currentError}</p>}
              </div>
              <button
                type="submit"
                disabled={loading || !currentPassword}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loading && (
                  <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                  </svg>
                )}
                {loading ? 'Sending verification code...' : 'Continue'}
              </button>
            </form>
          </div>
        )}

        {step === 'otp' && (
          <OtpVerificationStep
            email={user?.email}
            otpExpiresAt={timers.otpExpiresAt}
            resendAvailableAt={timers.resendAvailableAt}
            onVerify={handleVerify}
            onResend={handleResend}
            restartLabel="start over"
            onRestart={onClose}
          />
        )}

        {step === 'new' && (
          <div className="space-y-5">
            <div>
              <h3 className="text-base font-bold text-gray-900">Set a New Password</h3>
              <p className="text-xs text-gray-400 mt-1">Choose a strong password you haven't used before.</p>
            </div>
            {saveError && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-600">{saveError}</div>}
            <form onSubmit={handleNewPasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">New Password</label>
                <input
                  type="password"
                  autoFocus
                  value={newPassword}
                  onChange={(e) => { setNewPassword(e.target.value); setPasswordErrors((p) => ({ ...p, newPassword: '' })) }}
                  className={inputClass(!!passwordErrors.newPassword)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                />
                {passwordErrors.newPassword && <p className="mt-1.5 text-xs text-red-600 font-medium">{passwordErrors.newPassword}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">Confirm Password</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => { setConfirmPassword(e.target.value); setPasswordErrors((p) => ({ ...p, confirmPassword: '' })) }}
                  className={inputClass(!!passwordErrors.confirmPassword)}
                  placeholder="••••••••"
                  autoComplete="new-password"
                />
                {passwordErrors.confirmPassword && <p className="mt-1.5 text-xs text-red-600 font-medium">{passwordErrors.confirmPassword}</p>}
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {saving && (
                  <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                  </svg>
                )}
                {saving ? 'Updating password...' : 'Update Password'}
              </button>
            </form>
          </div>
        )}

        {step === 'success' && (
          <AuthSuccessScreen
            title="Password Changed"
            subtitle="Your password has been updated successfully."
            ctaLabel="Done"
            onContinue={() => { onSuccess?.(); onClose() }}
          />
        )}
      </div>
    </div>
  )
}
