import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Shield,
  Lock,
  Database,
  Users,
  FileCheck,
  Smartphone,
  HardDrive,
  Mail,
  CheckCircle2,
  Building2,
  Stethoscope,
  FlaskConical,
  ClipboardList,
  HeartPulse,
  AlertTriangle,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth, type Role } from "@/context/AuthContext";

const ROLE_CARDS: Array<{
  key: Role;
  title: string;
  badge: string;
  icon: typeof Building2;
  accent: string;
  summary: string;
  duties: string[];
}> = [
  {
    key: "admin",
    title: "Hospital Admin",
    badge: "Facility & Compliance Governance",
    icon: Building2,
    accent: "text-blue-600 bg-blue-50 dark:bg-blue-900/30",
    summary:
      "Manages hospital metadata, departments, staff onboarding, regulatory licenses, and financial settlements strictly within their verified facility tenant.",
    duties: [
      "Maintain accurate Clinical Establishment, NABH/NABL, biomedical waste, and tax compliance records.",
      "Assign minimum-necessary role permissions and promptly deactivate offboarded staff accounts.",
      "Ensure facility contact details used for operational alerts and WhatsApp recovery remain authorized.",
    ],
  },
  {
    key: "doctor",
    title: "Doctor",
    badge: "Clinical Consultation & e-Rx Confidentiality",
    icon: Stethoscope,
    accent: "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30",
    summary:
      "Processes patient symptoms, consultation notes, WebRTC video sessions, vital baselines, and digitally signed e-prescriptions in accordance with NMC Telemedicine Practice Guidelines (2020).",
    duties: [
      "Protect consultation notes, digital signatures, and patient diagnostic history against unauthorized disclosure.",
      "Conduct video and in-person OP consultations strictly within authorized clinical queues.",
      "Safeguard login credentials and verify account password updates via WhatsApp OTP.",
    ],
  },
  {
    key: "lab",
    title: "Lab (Laboratory Partner)",
    badge: "Diagnostics & Report Integrity",
    icon: FlaskConical,
    accent: "text-purple-600 bg-purple-50 dark:bg-purple-900/30",
    summary:
      "Manages diagnostic test catalogs, home sample collection phlebotomy workflows, biological sample tracking, and certified diagnostic report uploads.",
    duties: [
      "Upload authentic diagnostic reports solely against verified patient orders within signed-URL storage.",
      "Protect patient home-collection addresses, contact numbers, and GPS dispatch logs.",
      "Restrict sample status updates and report downloads to authorized laboratory staff.",
    ],
  },
  {
    key: "receptionist",
    title: "Receptionist",
    badge: "Front-Desk Intake & Queue Coordination",
    icon: ClipboardList,
    accent: "text-amber-600 bg-amber-50 dark:bg-amber-900/30",
    summary:
      "Coordinates walk-in/online check-ins, OP queue tokens, appointment scheduling, and patient intake without exposing private clinical therapy notes.",
    duties: [
      "Verify patient identity accurately before check-in, rescheduling, or billing updates.",
      "Limit desk access to scheduling and demographic coordination—never export patient lists to personal devices.",
      "Log out of shared reception terminals after every shift and keep WhatsApp OTP recovery secure.",
    ],
  },
  {
    key: "nurse",
    title: "Nurse",
    badge: "Home Nursing & Bedside Care Privacy",
    icon: HeartPulse,
    accent: "text-rose-600 bg-rose-50 dark:bg-rose-900/30",
    summary:
      "Delivers assigned home nursing visits, post-operative care, wound dressing, injections, and vital signs logging scoped exclusively to assigned patient bookings.",
    duties: [
      "Access patient home addresses and clinical care instructions strictly for assigned visits.",
      "Record visit completion, vitals, and care observations accurately in real time inside MediQuee.",
      "Respect patient household privacy and confidentiality during all home-care visits.",
    ],
  },
];

export function PrivacyPolicy() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { role } = useAuth();

  const activeRoleMeta = ROLE_CARDS.find((r) => r.key === role) || null;

  return (
    <div className="flex flex-col bg-background min-h-[calc(100vh-80px)] pb-24 transition-colors">
      <div className="sticky top-0 z-30 bg-background/95 backdrop-blur-md pt-4 pb-3 px-4 flex items-center justify-between border-b border-border">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 -ml-2 text-muted hover:text-foreground transition-colors rounded-xl"
            title="Go back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-foreground">{t("privacy_policy")}</h1>
            <p className="text-[11px] text-muted hidden sm:block">
              MediQuee Partner Portal — Hospital Admin, Doctor, Lab, Receptionist & Nurse
            </p>
          </div>
        </div>

        {activeRoleMeta && (
          <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/20">
            Role: {activeRoleMeta.title}
          </span>
        )}
      </div>

      <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full mt-2">
        <div className="bg-surface rounded-3xl p-6 sm:p-10 shadow-sm border border-border">
          {/* Header Banner */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pb-7 border-b border-border">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 border border-blue-100 dark:border-blue-800/40">
              <Shield className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/30 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/40">
                  DPDPA 2023 Compliant
                </span>
                <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 px-2.5 py-0.5 rounded-full border border-blue-200 dark:border-blue-800/40">
                  NMC Telemedicine Guidelines
                </span>
                <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/30 px-2.5 py-0.5 rounded-full border border-indigo-200 dark:border-indigo-800/40">
                  Multi-Tenant RBAC Protected
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-foreground tracking-tight">
                Partner Portal Privacy Policy & Clinical Data Charter
              </h2>
              <p className="text-xs sm:text-sm text-muted font-medium mt-1">
                Last updated & effective: December 2026 • MediQuee Healthcare Solutions Pvt. Ltd.
              </p>
            </div>
          </div>

          {/* Key Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 my-7">
            <div className="bg-background border border-border rounded-2xl p-4 flex items-start gap-3">
              <div className="p-2 bg-emerald-100/70 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 rounded-xl shrink-0 mt-0.5">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-foreground">Strict Multi-Tenant Isolation</h4>
                <p className="text-[11px] text-muted leading-normal mt-0.5">
                  Each hospital and laboratory only accesses appointments, reports, and staff records scoped to its verified facility ID.
                </p>
              </div>
            </div>

            <div className="bg-background border border-border rounded-2xl p-4 flex items-start gap-3">
              <div className="p-2 bg-blue-100/70 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 rounded-xl shrink-0 mt-0.5">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-foreground">Signed Files & Transport Encryption</h4>
                <p className="text-[11px] text-muted leading-normal mt-0.5">
                  All reports, e-prescriptions, and regulatory licenses use expiring HMAC-signed URLs and TLS 1.3 / AES-256 encryption.
                </p>
              </div>
            </div>

            <div className="bg-background border border-border rounded-2xl p-4 flex items-start gap-3">
              <div className="p-2 bg-purple-100/70 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400 rounded-xl shrink-0 mt-0.5">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-foreground">Role-Scoped Least Privilege</h4>
                <p className="text-[11px] text-muted leading-normal mt-0.5">
                  Enforced role boundaries across Hospital Admin, Doctor, Lab, Receptionist, and Nurse workflows.
                </p>
              </div>
            </div>

            <div className="bg-background border border-border rounded-2xl p-4 flex items-start gap-3">
              <div className="p-2 bg-amber-100/70 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 rounded-xl shrink-0 mt-0.5">
                <Smartphone className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-foreground">WhatsApp OTP & Audit Logging</h4>
                <p className="text-[11px] text-muted leading-normal mt-0.5">
                  Account recovery, password changes, and sensitive access-control checks are protected by WhatsApp OTP and audit trails.
                </p>
              </div>
            </div>
          </div>

          {/* Policy Sections */}
          <div className="space-y-8 text-sm leading-relaxed text-foreground/80 divide-y divide-border">
            <section className="pt-2">
              <h3 className="text-base sm:text-lg font-bold text-foreground mb-2.5 flex items-center gap-2">
                <Lock className="w-4 h-4 text-primary shrink-0" />
                <span>1. Scope & Regulatory Compliance</span>
              </h3>
              <p>
                MediQuee Healthcare Solutions Pvt. Ltd. (&quot;MediQuee&quot;) provides the MediQuee Partner Portal (<span className="font-semibold text-foreground">https://mediquee.in/hospital</span>) for healthcare establishments and credentialed personnel operating as <strong className="text-foreground">Hospital Admins, Doctors, Laboratory Partners, Receptionists, and Nurses</strong>.
              </p>
              <ul className="list-disc pl-5 mt-2.5 space-y-1">
                <li><strong>Digital Personal Data Protection Act, 2023 (DPDPA)</strong> of India (obligations for Data Fiduciaries &amp; Data Processors).</li>
                <li><strong>Information Technology Act, 2000</strong> and SPDI Rules, 2011 for sensitive personal &amp; health data.</li>
                <li><strong>Telemedicine Practice Guidelines (2020)</strong> issued by the National Medical Commission (NMC) &amp; MoHFW.</li>
                <li><strong>Clinical Establishments (Registration and Regulation) Act</strong> and state medical/diagnostic licensing norms.</li>
              </ul>
            </section>

            <section className="pt-7">
              <h3 className="text-base sm:text-lg font-bold text-foreground mb-2.5 flex items-center gap-2">
                <Database className="w-4 h-4 text-primary shrink-0" />
                <span>2. Categories of Partner & Clinical Data Processed</span>
              </h3>
              <div className="space-y-3 mt-3">
                <div className="bg-background border border-border rounded-2xl p-4">
                  <h4 className="font-bold text-foreground text-xs sm:text-sm">
                    A. Facility & Regulatory Verification Metadata
                  </h4>
                  <p className="text-xs text-muted mt-1">
                    Hospital/Lab legal names, registration numbers, Clinical Establishment certificates, NABH/NABL accreditations, biomedical waste &amp; fire-safety certificates, GST/PAN tax documents, operational contacts, clinic hours, and settlement bank/share configurations.
                  </p>
                </div>
                <div className="bg-background border border-border rounded-2xl p-4">
                  <h4 className="font-bold text-foreground text-xs sm:text-sm">
                    B. Clinician, Lab & Staff Account Data
                  </h4>
                  <p className="text-xs text-muted mt-1">
                    Staff names, verified mobile numbers (used for WhatsApp OTP login, recovery &amp; password changes), official emails, roles/designations, medical/nursing council registration numbers, qualifications, consultation fee &amp; roster schedules, and uploaded clinician digital signatures for official e-prescriptions.
                  </p>
                </div>
                <div className="bg-background border border-border rounded-2xl p-4">
                  <h4 className="font-bold text-foreground text-xs sm:text-sm">
                    C. Patient Care, Diagnostic & Telemetry Records
                  </h4>
                  <p className="text-xs text-muted mt-1">
                    OP booking tokens, triage complaints, vitals baseline, digital prescriptions, lab test orders, home sample collection addresses &amp; phlebotomist assignments, uploaded diagnostic reports, home nursing care notes, WebRTC video session metadata, masked Exotel call logs, and authentication audit events.
                  </p>
                </div>
              </div>
            </section>

            <section className="pt-7">
              <h3 className="text-base sm:text-lg font-bold text-foreground mb-2.5 flex items-center gap-2">
                <Users className="w-4 h-4 text-primary shrink-0" />
                <span>3. Role-Based Access & Confidentiality Matrix</span>
              </h3>
              <p className="mb-4">
                Every user role inside MediQuee Partner Portal is governed by technical Role-Based Access Control (RBAC) and legal confidentiality duties:
              </p>

              <div className="space-y-3">
                {ROLE_CARDS.map((card) => {
                  const Icon = card.icon;
                  const isCurrentRole = role === card.key;
                  return (
                    <div
                      key={card.key}
                      className={`rounded-2xl p-4 border transition-all ${
                        isCurrentRole
                          ? "bg-primary/[0.04] border-primary/40 ring-2 ring-primary/10"
                          : "bg-background border-border"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.accent}`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-bold text-foreground text-sm">{card.title}</h4>
                              {isCurrentRole && (
                                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary text-white">
                                  Your Active Role
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-semibold text-muted">{card.badge}</p>
                          </div>
                        </div>
                      </div>
                      <p className="text-xs text-foreground/80 mt-2.5">{card.summary}</p>
                      <ul className="list-disc pl-5 mt-2 space-y-1 text-xs text-muted">
                        {card.duties.map((duty, idx) => (
                          <li key={idx}>{duty}</li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="pt-7">
              <h3 className="text-base sm:text-lg font-bold text-foreground mb-2.5 flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-primary shrink-0" />
                <span>4. Document Storage, Signed Access & Audit Logging</span>
              </h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li><strong>Private Document Storage:</strong> Uploaded patient reports, e-prescriptions, and hospital/lab regulatory licenses are stored in private cloud storage buckets and served only through short-lived signed links authorized for the owning facility or patient.</li>
                <li><strong>WhatsApp OTP Account Protection:</strong> Forgot Password and Change Password workflows across Hospital Admin, Doctor, Lab, Receptionist, and Nurse accounts require 6-digit OTP verification delivered to the registered WhatsApp number.</li>
                <li><strong>Security &amp; Compliance Audit Trail:</strong> Authentication events, failed logins, password resets, cross-tenant IDOR blocks, and medical record updates are logged with actor ID, role, and timestamp.</li>
              </ul>
            </section>

            <section className="pt-7">
              <h3 className="text-base sm:text-lg font-bold text-foreground mb-2.5 flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-primary shrink-0" />
                <span>5. Third-Party Processors, Retention & Staff Offboarding</span>
              </h3>
              <p>
                MediQuee integrates exclusively with audited infrastructure providers solely to operate clinical care: <strong className="text-foreground">Meta WhatsApp Cloud API</strong> (OTPs and operational alerts), <strong className="text-foreground">Exotel / LiveKit</strong> (masked calls and encrypted teleconsultations), <strong className="text-foreground">Razorpay</strong> (PCI-DSS compliant billing &amp; settlements), and MeitY-compliant Indian cloud database/storage hosting. MediQuee never sells partner or patient data.
              </p>

              <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 rounded-2xl p-4 mt-4">
                <h4 className="text-xs font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  Statutory Retention & Account Deactivation
                </h4>
                <p className="text-xs text-amber-900/90 dark:text-amber-200/80 mt-1 leading-relaxed">
                  Deactivating a Hospital Admin, Doctor, Lab, Receptionist, or Nurse immediately blocks portal sign-in while preserving legally mandated medical prescriptions, diagnostic lab reports, and settlement ledgers for statutory retention (3–7 years under Indian healthcare and tax law).
                </p>
              </div>
            </section>

            <section className="pt-7">
              <h3 className="text-base sm:text-lg font-bold text-foreground mb-2.5 flex items-center gap-2">
                <Mail className="w-4 h-4 text-primary shrink-0" />
                <span>6. Data Protection Officer (DPO) & Partner Support</span>
              </h3>
              <div className="bg-background border border-border rounded-2xl p-5 text-xs sm:text-sm space-y-1.5">
                <p><strong>Entity:</strong> MediQuee Healthcare Solutions Pvt. Ltd.</p>
                <p><strong>Designation:</strong> Data Protection &amp; Compliance Officer</p>
                <p>
                  <strong>Email:</strong>{" "}
                  <a href="mailto:mediqueetech@gmail.com" className="text-primary font-bold hover:underline">
                    mediqueetech@gmail.com
                  </a>
                </p>
                <p>
                  <strong>Partner Helpline:</strong>{" "}
                  <a href="tel:8331045500" className="text-primary font-bold hover:underline">
                    +91 8331045500
                  </a>
                </p>
                <p><strong>Headquarters:</strong> MS NAGAR, Yemmiganur, Kurnool, Kurnool- 518360, Andhra Pradesh</p>
                <p className="text-xs text-muted pt-2 border-t border-border">
                  Grievance SLA: Privacy inquiries, access audits, and partner data requests are acknowledged within 24–48 hours and resolved within 30 days.
                </p>
              </div>
            </section>
          </div>

          <div className="mt-8 pt-6 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-muted">
              © 2026 MediQuee Healthcare Solutions Pvt. Ltd. All rights reserved.
            </span>
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="w-full sm:w-auto px-7 py-3 bg-primary hover:opacity-95 text-white font-bold rounded-xl text-sm transition-all cursor-pointer"
            >
              I Understand & Acknowledge
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
