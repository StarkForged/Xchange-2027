const ApiError = require('../Utils/ApiError')
const generateToken = require('../Utils/generateToken')
const authFlow = require('../Services/authFlow.service')
const User = require('../Models/User')

const sanitizeUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  profileImage: user.profileImage,
  trustScore: user.trustScore,
  createdAt: user.createdAt,
})

// ── POST /api/auth/register  (Phase 11A — starts the OTP flow, does NOT
// create a User yet; see verifyRegisterOtp for the only place that happens) ──
exports.registerUser = async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body

    if (!name || !email || !password) {
      throw new ApiError(400, 'Name, email and password are required')
    }
    if (password.length < 6) {
      throw new ApiError(400, 'Password must be at least 6 characters')
    }
    // bcrypt only uses the first 72 bytes; a longer limit would silently
    // accept passwords that differ only after that point.
    if (password.length > 72) {
      throw new ApiError(400, 'Password must be at most 72 characters')
    }
    if (!name.trim() || name.trim().length > 60) {
      throw new ApiError(400, 'Name must be between 1 and 60 characters')
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      throw new ApiError(400, 'Please provide a valid email')
    }
    if (role && !['buyer', 'seller'].includes(role)) {
      throw new ApiError(400, 'Role must be buyer or seller')
    }

    const result = await authFlow.initiateRegistration({ name, email, password, role })

    res.status(200).json({
      message: 'Verification code sent to your email',
      ...result,
    })
  } catch (err) {
    next(err)
  }
}

// ── POST /api/auth/register/resend-otp ───────────────────────────────────────
exports.resendRegisterOtp = async (req, res, next) => {
  try {
    const { email } = req.body
    if (!email) throw new ApiError(400, 'Email is required')

    const result = await authFlow.resendRegistrationOtp({ email })
    res.json({ message: 'Verification code resent', ...result })
  } catch (err) {
    next(err)
  }
}

// ── POST /api/auth/register/verify-otp — the ONLY place a User is created ───
exports.verifyRegisterOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body
    if (!email || !otp) throw new ApiError(400, 'Email and code are required')

    const user = await authFlow.verifyRegistrationOtp({ email, code: otp })
    const token = generateToken(user._id)

    res.status(201).json({
      message: 'Registration successful',
      token,
      user: sanitizeUser(user),
    })
  } catch (err) {
    next(err)
  }
}

// ── POST /api/auth/login  (unchanged) ────────────────────────────────────────
exports.loginUser = async (req, res, next) => {
  try {
    const { email, password } = req.body

    if (!email || !password) {
      throw new ApiError(400, 'Email and password are required')
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select('+password')
    if (!user) {
      throw new ApiError(401, 'Invalid email or password')
    }

    // Password first: checking the role before it let anyone probe which
    // emails belong to admins without knowing a password.
    const isMatch = await user.matchPassword(password)
    if (!isMatch) {
      throw new ApiError(401, 'Invalid email or password')
    }

    if (user.role === 'admin') {
      throw new ApiError(403, 'Please use the Admin Portal.')
    }

    if (user.accountStatus === 'suspended') {
      throw new ApiError(403, 'Your account has been suspended. Please contact support.')
    }
    if (user.accountStatus === 'banned') {
      throw new ApiError(403, 'Your account has been permanently banned. Please contact support.')
    }

    const token = generateToken(user._id)

    res.status(200).json({
      message: 'Login successful',
      token,
      user: sanitizeUser(user),
    })
  } catch (err) {
    next(err)
  }
}
