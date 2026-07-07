import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import useAuthStore from '../../store/auth.Store'
import { registerUser, resendRegisterOtp, verifyRegisterOtp } from '../../features/auth/auth.service'
import AuthShell from '../../components/auth/AuthShell'
import StepProgress from '../../components/auth/StepProgress'
import OtpVerificationStep from '../../components/auth/OtpVerificationStep'
import AuthSuccessScreen from '../../components/auth/AuthSuccessScreen'
import { getSendCodeErrorMessage } from '../../utils/otpErrors'

const ROLES = [
  { value: 'buyer', label: 'Buyer', desc: 'Browse and buy items' },
  { value: 'seller', label: 'Seller', desc: 'List and sell items' },
]

const STEPS = ['Details', 'Verify', 'Done']

// Matches the backend's documented OTP contract (Phase 11A): 10-minute
// expiry, 60-second resend cooldown. The resend endpoint doesn't echo these
// back, so the frontend applies the same known constants for its timers.
const OTP_EXPIRY_MINUTES = 10
const RESEND_COOLDOWN_SECONDS = 60

const validate = ({ name, email, password }) => {
  const errors = {}
  if (!name.trim()) errors.name = 'Name is required'
  else if (name.trim().length < 2) errors.name = 'Name must be at least 2 characters'
  if (!email) errors.email = 'Email is required'
  else if (!/\S+@\S+\.\S+/.test(email)) errors.email = 'Enter a valid email address'
  if (!password) errors.password = 'Password is required'
  else if (password.length < 6) errors.password = 'Password must be at least 6 characters'
  return errors
}

export default function RegisterPage() {
  const [step, setStep] = useState('form') // 'form' | 'otp' | 'success'
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'buyer' })
  const [errors, setErrors] = useState({})
  const [apiError, setApiError] = useState('')
  const [loading, setLoading] = useState(false)
  const [timers, setTimers] = useState({ otpExpiresAt: null, resendAvailableAt: null })
  const [pendingUser, setPendingUser] = useState(null)

  const { setAuth } = useAuthStore()
  const navigate = useNavigate()

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm((prev) => ({ ...prev, [name]: value }))
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }))
    if (apiError) setApiError('')
  }

  const startTimers = (expiresInMinutes = OTP_EXPIRY_MINUTES) => {
    const now = Date.now()
    setTimers({
      otpExpiresAt: new Date(now + expiresInMinutes * 60_000),
      resendAvailableAt: new Date(now + RESEND_COOLDOWN_SECONDS * 1000),
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const errs = validate(form)
    if (Object.keys(errs).length) {
      setErrors(errs)
      return
    }
    setLoading(true)
    setApiError('')
    try {
      const result = await registerUser(form)
      startTimers(result.expiresInMinutes)
      setStep('otp')
    } catch (err) {
      setApiError(getSendCodeErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const handleVerify = async (code) => {
    const { token, user } = await verifyRegisterOtp({ email: form.email, otp: code })
    setPendingUser({ token, user })
    setStep('success')
  }

  const handleResend = async () => {
    await resendRegisterOtp(form.email)
    startTimers()
  }

  const handleRestart = () => {
    setStep('form')
    setForm((prev) => ({ ...prev, password: '' }))
    setErrors({})
    setApiError('')
  }

  const handleContinue = () => {
    if (pendingUser) setAuth(pendingUser.user, pendingUser.token)
    navigate('/')
  }

  const inputClass = (field) =>
    `w-full px-4 py-2.5 rounded-lg border text-sm outline-none transition-colors ${
      errors[field]
        ? 'border-red-400 focus:border-red-500 bg-red-50'
        : 'border-gray-300 focus:border-indigo-500 bg-white'
    }`

  const stepIndex = step === 'form' ? 0 : step === 'otp' ? 1 : 2

  return (
    <AuthShell tagline="Create your free account">
      <StepProgress steps={STEPS} current={stepIndex} />

      {step === 'form' && (
        <>
          <h2 className="text-xl font-semibold text-gray-900 mb-6">Get started</h2>

          {apiError && (
            <div className="mb-5 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">
              {apiError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Full Name</label>
              <input
                type="text"
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="John Doe"
                className={inputClass('name')}
                autoComplete="name"
              />
              {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Email</label>
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                placeholder="you@example.com"
                className={inputClass('email')}
                autoComplete="email"
              />
              {errors.email && <p className="mt-1 text-xs text-red-500">{errors.email}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
              <input
                type="password"
                name="password"
                value={form.password}
                onChange={handleChange}
                placeholder="••••••••"
                className={inputClass('password')}
                autoComplete="new-password"
              />
              {errors.password && <p className="mt-1 text-xs text-red-500">{errors.password}</p>}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">I want to</label>
              <div className="grid grid-cols-2 gap-3">
                {ROLES.map((r) => (
                  <label
                    key={r.value}
                    className={`flex flex-col gap-0.5 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
                      form.role === r.value
                        ? 'border-indigo-500 bg-indigo-50'
                        : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value={r.value}
                      checked={form.role === r.value}
                      onChange={handleChange}
                      className="sr-only"
                    />
                    <span className="text-sm font-medium text-gray-900">{r.label}</span>
                    <span className="text-xs text-gray-500">{r.desc}</span>
                  </label>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-medium py-2.5 rounded-lg text-sm transition-colors cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {loading && (
                <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                </svg>
              )}
              {loading ? 'Sending verification code...' : 'Create Account'}
            </button>
          </form>

          <p className="text-center text-sm text-gray-500 mt-6">
            Already have an account?{' '}
            <Link to="/login" className="text-indigo-600 hover:text-indigo-700 font-medium">
              Sign in
            </Link>
          </p>
        </>
      )}

      {step === 'otp' && (
        <OtpVerificationStep
          email={form.email}
          otpExpiresAt={timers.otpExpiresAt}
          resendAvailableAt={timers.resendAvailableAt}
          onVerify={handleVerify}
          onResend={handleResend}
          restartLabel="restart registration"
          onRestart={handleRestart}
        />
      )}

      {step === 'success' && (
        <AuthSuccessScreen
          title="Email Verified Successfully"
          subtitle={`Welcome to Xchange! Your account has been created successfully.`}
          ctaLabel="Continue"
          onContinue={handleContinue}
        />
      )}
    </AuthShell>
  )
}
