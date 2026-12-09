import { useState, useEffect, useRef } from "react"
import { motion } from "framer-motion"
import { Link } from "react-router-dom"
import {
  Mail,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Lock,
  Eye,
  EyeOff,
  RefreshCw,
  AlertCircle,
} from "lucide-react"
import { authApi } from "@/services/authApi"
import type { Role } from "@/context/AuthContext"

const WhatsAppIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" className={className} fill="currentColor">
    <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.63C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 6.46 17.5 2 12.04 2M12.05 20.15C10.57 20.15 9.12 19.75 7.85 19L7.55 18.82L4.43 19.64L5.26 16.59L5.06 16.27C4.24 14.97 3.8 13.46 3.8 11.91C3.8 7.37 7.5 3.67 12.05 3.67C14.25 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.05 20.15M16.57 14.39C16.32 14.26 15.1 13.66 14.87 13.58C14.65 13.5 14.48 13.45 14.32 13.7C14.15 13.95 13.68 14.51 13.53 14.67C13.39 14.84 13.24 14.86 13 14.74C12.75 14.61 11.71 14.27 10.48 13.18C9.52 12.33 8.88 11.27 8.75 11.05C8.63 10.83 8.74 10.71 8.86 10.59C8.97 10.48 9.11 10.3 9.23 10.16C9.36 10.02 9.4 9.92 9.48 9.77C9.56 9.62 9.52 9.48 9.46 9.36C9.4 9.24 8.91 8.03 8.7 7.53C8.5 7.05 8.3 7.11 8.14 7.11C8 7.11 7.83 7.1 7.67 7.1C7.5 7.1 7.23 7.16 7 7.41C6.77 7.66 6.13 8.26 6.13 9.48C6.13 10.7 7.02 11.88 7.14 12.04C7.27 12.21 8.89 14.7 11.36 15.77C11.95 16.03 12.41 16.18 12.76 16.29C13.35 16.48 13.88 16.45 14.31 16.39C14.78 16.32 15.77 15.79 15.98 15.21C16.18 14.63 16.18 14.13 16.12 14.03C16.06 13.93 15.9 13.86 15.65 13.74L16.57 14.39Z" />
  </svg>
)

interface WhatsAppPasswordResetCardProps {
  mode: "forgot" | "change"
  initialRole?: Role | null
  initialIdentifier?: string
  onCompleted?: () => void
  onBack?: () => void
}

export function WhatsAppPasswordResetCard({
  mode,
  initialRole,
  initialIdentifier = "",
  onCompleted,
  onBack,
}: WhatsAppPasswordResetCardProps) {
  // 1: Identifier & Role, 2: WhatsApp OTP, 3: New Password, 4: Success
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)

  const [emailOrPhone, setEmailOrPhone] = useState(initialIdentifier)
  const [role, setRole] = useState<string>(initialRole || "admin")
  const [targetPhone, setTargetPhone] = useState("")
  const [maskedPhone, setMaskedPhone] = useState("")
  const [otpCode, setOtpCode] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [otpTimer, setOtpTimer] = useState(0)

  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([])

  useEffect(() => {
    if (mode === "change" && initialRole) {
      setRole(initialRole)
    }
  }, [mode, initialRole])

  useEffect(() => {
    if (mode === "change" && initialIdentifier) {
      setEmailOrPhone((prev) => prev || initialIdentifier)
    }
  }, [mode, initialIdentifier])

  useEffect(() => {
    if (otpTimer <= 0) return
    const timerId = window.setInterval(() => {
      setOtpTimer((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timerId)
  }, [otpTimer])

  useEffect(() => {
    if (step === 2) {
      const focusId = window.setTimeout(() => {
        otpInputRefs.current[0]?.focus()
      }, 100)
      return () => window.clearTimeout(focusId)
    }
  }, [step])

  const getPasswordStrength = (pass: string) => {
    if (!pass) return { label: "", color: "bg-slate-200", width: "0%" }
    if (pass.length < 6) return { label: "Weak", color: "bg-red-500", width: "33%" }
    if (pass.length < 10 || !/\d/.test(pass)) return { label: "Medium", color: "bg-amber-500", width: "66%" }
    return { label: "Strong", color: "bg-emerald-500", width: "100%" }
  }

  const strength = getPasswordStrength(newPassword)

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setError("")
    setNotice("")

    const cleanIdentifier = emailOrPhone.trim()
    if (!cleanIdentifier) {
      setError("Please enter your registered email or mobile number")
      return
    }

    setIsSubmitting(true)
    const res = await authApi.forgotPasswordSendOtp(cleanIdentifier, role)
    setIsSubmitting(false)

    if (res.success && res.phone) {
      setTargetPhone(res.phone)
      setMaskedPhone(res.maskedPhone || res.phone)
      setOtpCode("")
      setOtpTimer(res.cooldownSeconds || 60)
      setNotice(res.message || "OTP sent successfully to your WhatsApp number")
      setStep(2)
    } else {
      setError(res.error || "Failed to send WhatsApp OTP. Please check your details.")
    }
  }

  const handleVerifyOtp = async (codeOverride?: string) => {
    setError("")
    const code = (codeOverride !== undefined ? codeOverride : otpCode).trim()
    if (code.length < 4) {
      setError("Please enter the complete 6-digit WhatsApp OTP")
      return
    }

    setIsSubmitting(true)
    const res = await authApi.forgotPasswordVerifyOtp(targetPhone, code)
    setIsSubmitting(false)

    if (res.success) {
      setStep(3)
    } else {
      setError(res.error || "Invalid or expired WhatsApp OTP. Please try again.")
    }
  }

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")

    if (!newPassword) {
      setError("Please enter a new password")
      return
    }
    if (newPassword.length < 6) {
      setError("Password must be at least 6 characters long")
      return
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match")
      return
    }

    setIsSubmitting(true)
    const res = await authApi.forgotPasswordReset({
      phone: targetPhone,
      otp: otpCode,
      newPassword,
      identifier: emailOrPhone.trim(),
      role,
    })
    setIsSubmitting(false)

    if (res.success) {
      setStep(4)
      if (onCompleted) {
        window.setTimeout(() => {
          onCompleted()
        }, 2500)
      }
    } else {
      setError(res.error || "Failed to update password. Please try again.")
    }
  }

  const handleOtpBoxChange = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value.replace(/\D/g, "")
    if (error) setError("")

    if (!rawVal) {
      const arr = (otpCode + "      ").slice(0, 6).split("")
      arr[index] = ""
      setOtpCode(arr.join("").trimEnd())
      return
    }

    if (rawVal.length > 1) {
      const pasted = rawVal.slice(0, 6)
      setOtpCode(pasted)
      if (pasted.length === 6) {
        handleVerifyOtp(pasted)
      }
      otpInputRefs.current[Math.min(pasted.length, 5)]?.focus()
      return
    }

    const arr = (otpCode + "      ").slice(0, 6).split("")
    arr[index] = rawVal
    const nextStr = arr.join("").trimEnd()
    setOtpCode(nextStr)

    if (nextStr.length === 6) {
      handleVerifyOtp(nextStr)
    } else if (index < 5) {
      otpInputRefs.current[index + 1]?.focus()
    }
  }

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otpCode[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus()
    } else if (e.key === "ArrowLeft" && index > 0) {
      otpInputRefs.current[index - 1]?.focus()
    } else if (e.key === "ArrowRight" && index < 5) {
      otpInputRefs.current[index + 1]?.focus()
    }
  }

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6)
    if (pasted) {
      setOtpCode(pasted)
      if (pasted.length === 6) {
        handleVerifyOtp(pasted)
      }
      otpInputRefs.current[Math.min(pasted.length, 5)]?.focus()
    }
  }

  const isChangeMode = mode === "change"

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
      className="w-full max-w-md bg-surface backdrop-blur-xl border border-white/50 dark:border-border rounded-[32px] p-8 shadow-2xl shadow-blue-900/5 relative z-10"
    >
      <div className="flex flex-col items-center mb-6">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
          className="flex flex-col items-center mb-3"
        >
          <img
            src={import.meta.env.BASE_URL + "logo.png"}
            alt="MediQuee Hospital"
            className="h-10 w-auto object-contain"
          />
        </motion.div>
        <h1 className="text-xl font-bold text-foreground">
          {step === 1 && (isChangeMode ? "Change Password" : "Forgot Password")}
          {step === 2 && "Verify WhatsApp OTP"}
          {step === 3 && "Set New Password"}
          {step === 4 && "Password Updated"}
        </h1>
        <p className="text-muted text-xs mt-0.5 text-center">
          {step === 1 && "We will send a verification OTP to your WhatsApp number"}
          {step === 2 && `Enter the 6-digit OTP sent to ${maskedPhone}`}
          {step === 3 && `Create a strong password for ${maskedPhone}`}
          {step === 4 && "Your hospital portal password has been updated"}
        </p>
      </div>

      {error && step < 4 && (
        <div className="mb-4 p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {step === 1 && (
        <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground/80 ml-1">
              Role
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none text-muted/70">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <select
                value={role}
                onChange={(e) => {
                  setRole(e.target.value)
                  if (error) setError("")
                }}
                className="w-full pl-12 pr-4 py-3.5 bg-surface border border-border focus:border-primary focus:ring-primary/10 rounded-2xl outline-none focus:ring-4 transition-all text-sm font-medium appearance-none"
              >
                <option value="admin">Hospital Admin</option>
                <option value="doctor">Doctor</option>
                <option value="nurse">Nurse</option>
                <option value="receptionist">Receptionist</option>
                <option value="lab">Lab</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground/80 ml-1">
              Email or Mobile Number
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none text-muted/70">
                <Mail className="w-5 h-5" />
              </div>
              <input
                type="text"
                value={emailOrPhone}
                onChange={(e) => {
                  setEmailOrPhone(e.target.value)
                  if (error) setError("")
                }}
                placeholder="Enter registered email or phone"
                className={`w-full pl-12 pr-4 py-3.5 bg-surface border ${
                  error
                    ? "border-red-500 focus:ring-red-500/10"
                    : "border-border focus:border-primary focus:ring-primary/10"
                } rounded-2xl outline-none focus:ring-4 transition-all text-sm font-medium`}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full mt-2 py-3.5 bg-primary text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95 shadow-lg shadow-primary/20 transition-all disabled:opacity-50"
          >
            {isSubmitting ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <WhatsAppIcon className="w-4 h-4 text-emerald-300" />
                <span>Send WhatsApp OTP</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="flex items-center justify-center mt-2">
            {isChangeMode && onBack ? (
              <button
                type="button"
                onClick={onBack}
                className="text-xs font-semibold text-muted hover:text-foreground flex items-center gap-1.5 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Security
              </button>
            ) : (
              <Link
                to="/login"
                className="text-xs font-semibold text-muted hover:text-foreground flex items-center gap-1.5 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Login
              </Link>
            )}
          </div>
        </form>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-5">
          {notice && (
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
              <WhatsAppIcon className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <div className="flex justify-center gap-2" onPaste={handleOtpPaste}>
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <input
                key={index}
                ref={(el) => {
                  otpInputRefs.current[index] = el
                }}
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={otpCode[index] || ""}
                onChange={(e) => handleOtpBoxChange(index, e)}
                onKeyDown={(e) => handleOtpKeyDown(index, e)}
                className="w-11 h-12 text-center text-lg font-bold bg-surface border border-border focus:border-primary focus:ring-4 focus:ring-primary/10 rounded-xl outline-none transition-all"
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => handleVerifyOtp()}
            disabled={isSubmitting || otpCode.length < 4}
            className="w-full py-3.5 bg-primary text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95 shadow-lg shadow-primary/20 transition-all disabled:opacity-50"
          >
            {isSubmitting ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>Verify & Continue</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="flex items-center justify-between text-xs pt-1">
            <button
              type="button"
              onClick={() => {
                setError("")
                setStep(1)
              }}
              className="font-semibold text-muted hover:text-foreground flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Change Number
            </button>

            <button
              type="button"
              disabled={otpTimer > 0 || isSubmitting}
              onClick={() => handleSendOtp()}
              className="font-semibold text-primary hover:underline disabled:text-muted disabled:no-underline flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {otpTimer > 0 ? `Resend in ${otpTimer}s` : "Resend WhatsApp OTP"}
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <form onSubmit={handleResetPassword} className="flex flex-col gap-4">
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>WhatsApp OTP verified for {maskedPhone}</span>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground/80 ml-1">
              New Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none text-muted/70">
                <Lock className="w-5 h-5" />
              </div>
              <input
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value)
                  if (error) setError("")
                }}
                placeholder="Enter new password (min 6 chars)"
                className="w-full pl-12 pr-12 py-3.5 bg-surface border border-border focus:border-primary focus:ring-primary/10 rounded-2xl outline-none focus:ring-4 transition-all text-sm font-medium"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-4 flex items-center text-muted hover:text-foreground"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {newPassword && (
              <div className="mt-1 px-1">
                <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${strength.color} transition-all duration-300`}
                    style={{ width: strength.width }}
                  />
                </div>
                <p className="text-[11px] text-muted mt-1">Strength: {strength.label}</p>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground/80 ml-1">
              Confirm New Password
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none text-muted/70">
                <Lock className="w-5 h-5" />
              </div>
              <input
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value)
                  if (error) setError("")
                }}
                placeholder="Re-enter new password"
                className="w-full pl-12 pr-12 py-3.5 bg-surface border border-border focus:border-primary focus:ring-primary/10 rounded-2xl outline-none focus:ring-4 transition-all text-sm font-medium"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="absolute inset-y-0 right-4 flex items-center text-muted hover:text-foreground"
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full mt-2 py-3.5 bg-primary text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95 shadow-lg shadow-primary/20 transition-all disabled:opacity-50"
          >
            {isSubmitting ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>{isChangeMode ? "Update Password" : "Reset Password"}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      )}

      {step === 4 && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex flex-col items-center text-center gap-4 py-2"
        >
          <div className="w-14 h-14 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center shadow-inner">
            <CheckCircle2 className="w-7 h-7" />
          </div>

          <div>
            <h2 className="text-base font-bold text-foreground">
              {isChangeMode ? "Password Changed Successfully" : "Password Reset Successful"}
            </h2>
            <p className="text-xs text-muted mt-2 leading-relaxed">
              {isChangeMode
                ? "Your password has been updated. Returning to Security..."
                : "Your password has been updated. Redirecting you to the login screen..."}
            </p>
          </div>

          {isChangeMode && onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="w-full mt-2 py-3.5 bg-primary text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95 shadow-lg shadow-primary/20 transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Security
            </button>
          ) : (
            <Link
              to="/login"
              className="w-full mt-2 py-3.5 bg-primary text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95 shadow-lg shadow-primary/20 transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
              Go to Login
            </Link>
          )}
        </motion.div>
      )}

      <div className="mt-8 pt-6 border-t border-border/50 text-center">
        <p className="text-xs text-muted">
          Need help? Call Support:{" "}
          <a
            href="tel:8331045500"
            className="text-foreground font-bold hover:underline"
          >
            8331045500
          </a>
        </p>
      </div>
    </motion.div>
  )
}
