import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AuthShell from '../../components/auth/AuthShell'
import StepProgress from '../../components/auth/StepProgress'
import OtpVerificationStep from '../../components/auth/OtpVerificationStep'
import AuthSuccessScreen from '../../components/auth/AuthSuccessScreen'
import {
  forgotPasswordAPI,
  verifyForgotPasswordOtpAPI,
  resetPasswordAPI,
} from '../../api/accountSecurity.api'
import { getSendCodeErrorMessage } from '../../utils/otpErrors'

const STEPS = ['Email', 'Verify', 'Password', 'Done']

const OTP_EXPIRY_MINUTES = 10
const RESEND_COOLDOWN_SECONDS = 60

export default function ForgotPasswordPage() {
  const [step, setStep] = useState('email') // 'email' | 'otp' | 'password' | 'success'
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState('')
  const [apiError, setApiError] = useState('')
  const [loading, setLoading] = useState(false)
  const [timers, setTimers] = useState({ otpExpiresAt: null, resendAvailableAt: null })
  const [resetToken, setResetToken] = useState('')

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordErrors, setPasswordErrors] = useState({})
  const [savingPassword, setSavingPassword] = useState(false)
  const [passwordApiError, setPasswordApiError] = useState('')

  const navigate = useNavigate()

  const startTimers = () => {
    const now = Date.now()
    setTimers({
      otpExpiresAt: new Date(now + OTP_EXPIRY_MINUTES * 60_000),
      resendAvailableAt: new Date(now + RESEND_COOLDOWN_SECONDS * 1000),
    })
  }

  const handleEmailSubmit = async (e) => {
    e.preventDefault()
    if (!email) { setEmailError('Email is required'); return }
    if (!/\S+@\S+\.\S+/.test(email)) { setEmailError('Enter a valid email address'); return }

    setLoading(true)
    setApiError('')
    try {
      await forgotPasswordAPI(email)
      startTimers()
      setStep('otp')
    } catch (err) {
      setApiError(getSendCodeErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const handleVerify = async (code) => {
    const { resetToken: token } = await verifyForgotPasswordOtpAPI({ email, otp: code })
    setResetToken(token)
    setStep('password')
  }

  const handleResend = async () => {
    await forgotPasswordAPI(email)
    startTimers()
  }

  const handleRestart = () => {
    setStep('email')
    setEmail('')
    setEmailError('')
    setApiError('')
  }

  const handlePasswordSubmit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!newPassword) errs.newPassword = 'Password is required'
    else if (newPassword.length < 6) errs.newPassword = 'Password must be at least 6 characters'
    if (confirmPassword !== newPassword) errs.confirmPassword = 'Passwords do not match'
    if (Object.keys(errs).length) { setPasswordErrors(errs); return }

    setSavingPassword(true)
    setPasswordApiError('')
    try {
      await resetPasswordAPI({ email, resetToken, newPassword })
      setStep('success')
    } catch {
      setPasswordApiError('Unable to reset your password. Please try the process again.')
    } finally {
      setSavingPassword(false)
    }
  }

  const stepIndex = { email: 0, otp: 1, password: 2, success: 3 }[step]

  const inputClass = (hasError) =>
    `w-full px-4 py-2.5 rounded-lg border text-sm outline-none transition-colors ${
      hasError ? 'border-red-400 focus:border-red-500 bg-red-50' : 'border-gray-300 focus:border-indigo-500 bg-white'
    }`

  return (
    <AuthShell tagline="Reset your password">
      <StepProgress steps={STEPS} current={stepIndex} />

      {step === 'email' && (
        <>
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Forgot your password?</h2>
          <p className="text-sm text-gray-500 mb-6">Enter your email and we'll send you a verification code.</p>

          {apiError && (
            <div className="mb-5 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">{apiError}</div>
          )}

          <form onSubmit={handleEmailSubmit} noValidate className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setEmailError(''); setApiError('') }}
                placeholder="you@example.com"
                className={inputClass(!!emailError)}
                autoComplete="email"
                autoFocus
              />
              {emailError && <p className="mt-1 text-xs text-red-500">{emailError}</p>}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-medium py-2.5 rounded-lg text-sm transition-colors flex items-center justify-center gap-2"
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

          <p className="text-center text-sm text-gray-500 mt-6">
            <Link to="/login" className="text-indigo-600 hover:text-indigo-700 font-medium">← Back to sign in</Link>
          </p>
        </>
      )}

      {step === 'otp' && (
        <OtpVerificationStep
          email={email}
          otpExpiresAt={timers.otpExpiresAt}
          resendAvailableAt={timers.resendAvailableAt}
          onVerify={handleVerify}
          onResend={handleResend}
          restartLabel="start over"
          onRestart={handleRestart}
        />
      )}

      {step === 'password' && (
        <>
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Create a new password</h2>
          <p className="text-sm text-gray-500 mb-6">Choose a strong password you haven't used before.</p>

          {passwordApiError && (
            <div className="mb-5 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">{passwordApiError}</div>
          )}

          <form onSubmit={handlePasswordSubmit} noValidate className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">New Password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => { setNewPassword(e.target.value); setPasswordErrors((p) => ({ ...p, newPassword: '' })) }}
                placeholder="••••••••"
                className={inputClass(!!passwordErrors.newPassword)}
                autoComplete="new-password"
                autoFocus
              />
              {passwordErrors.newPassword && <p className="mt-1 text-xs text-red-500">{passwordErrors.newPassword}</p>}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Confirm Password</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value); setPasswordErrors((p) => ({ ...p, confirmPassword: '' })) }}
                placeholder="••••••••"
                className={inputClass(!!passwordErrors.confirmPassword)}
                autoComplete="new-password"
              />
              {passwordErrors.confirmPassword && <p className="mt-1 text-xs text-red-500">{passwordErrors.confirmPassword}</p>}
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-medium py-2.5 rounded-lg text-sm transition-colors flex items-center justify-center gap-2"
            >
              {savingPassword && (
                <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                </svg>
              )}
              {savingPassword ? 'Updating password...' : 'Reset Password'}
            </button>
          </form>
        </>
      )}

      {step === 'success' && (
        <AuthSuccessScreen
          title="Password Changed Successfully"
          subtitle="Your password has been updated. You can now sign in with your new password."
          ctaLabel="Go to Sign In"
          onContinue={() => navigate('/login')}
        />
      )}
    </AuthShell>
  )
}
