import { loginAPI, registerAPI, resendRegisterOtpAPI, verifyRegisterOtpAPI } from '../../api/auth.api'

// Business logic layer — sits between the page and the API.
// Returns { token, user } on success; throws on failure.
export const loginUser = async (data) => {
  const response = await loginAPI(data)
  return response
}

// REGISTER — Phase 11A: starts the OTP flow, does not return a token yet.
export const registerUser = async (data) => {
  const response = await registerAPI(data)
  return response
}

export const resendRegisterOtp = async (email) => {
  const response = await resendRegisterOtpAPI(email)
  return response
}

export const verifyRegisterOtp = async (data) => {
  const response = await verifyRegisterOtpAPI(data)
  return response
}
