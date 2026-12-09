import { useNavigate } from "react-router-dom"
import { WhatsAppPasswordResetCard } from "@/components/auth/WhatsAppPasswordResetCard"

export function ForgotPassword() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background decorative elements */}
      <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-400/20 rounded-full blur-3xl" />
      <div className="absolute bottom-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-400/20 rounded-full blur-3xl" />

      <WhatsAppPasswordResetCard
        mode="forgot"
        onCompleted={() => navigate("/login")}
      />
    </div>
  )
}
