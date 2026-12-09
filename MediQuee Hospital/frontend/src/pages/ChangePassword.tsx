import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/context/AuthContext";
import { WhatsAppPasswordResetCard } from "@/components/auth/WhatsAppPasswordResetCard";

export function ChangePassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { role, user } = useAuth();

  const returnPath = role === "lab" ? "/lab/security" : "/security";
  const handleBack = () => navigate(returnPath);

  return (
    <div className="flex flex-col bg-background min-h-[calc(100vh-80px)] pb-24 transition-colors">
      <div className="sticky top-0 z-30 bg-background pt-4 pb-3 px-4 flex items-center justify-between border-b border-border">
        <div className="flex items-center gap-3">
          <button
            onClick={handleBack}
            className="p-2 -ml-2 text-muted hover:text-foreground transition-colors"
            title="Go back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-xl font-bold text-foreground">{t("change_password")}</h1>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-4 relative overflow-hidden">
        <div className="absolute top-[-10%] right-[-10%] w-[35%] h-[35%] bg-blue-400/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-[-10%] left-[-10%] w-[35%] h-[35%] bg-purple-400/15 rounded-full blur-3xl pointer-events-none" />

        <WhatsAppPasswordResetCard
          mode="change"
          initialRole={role}
          initialIdentifier={user?.email || user?.phone || ""}
          onCompleted={handleBack}
          onBack={handleBack}
        />
      </div>
    </div>
  );
}
