import { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import {
  Loader2,
  AlertCircle,
  ShieldCheck,
  ArrowLeft,
  RotateCw,
  MapPin,
  Calendar,
  Droplet,
  User,
  PhoneCall,
  CheckCircle2,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../lib/auth';

const POSTER_ITEMS = [
  { src: '/optimized/Fever.webp', label: 'Fever & Flu' },
  { src: '/optimized/Blood%20Test.webp', label: 'Lab Tests' },
  { src: '/optimized/Heart%20Disease.webp', label: 'Cardiology' },
  { src: '/optimized/X-Ray.webp', label: 'Radiology' },
  { src: '/optimized/ECG.webp', label: 'ECG Check' },
  { src: '/optimized/Diabetes.webp', label: 'Diabetes Care' },
  { src: '/optimized/MRI%20Scan.webp', label: 'MRI & CT' },
  { src: '/optimized/Vitamin%20D%20Test.webp', label: 'Health Check' },
  { src: '/optimized/Asthma.webp', label: 'Pulmonology' },
  { src: '/optimized/Thyroid%20Disorder.webp', label: 'Thyroid' },
  { src: '/optimized/Ultrasound%20Scan.webp', label: 'Diagnostics' },
  { src: '/optimized/Allergy.webp', label: 'ENT & Allergy' },
];

type AuthStep = 'phone' | 'otp' | 'details';

const IndiaFlagIcon = () => (
  <svg viewBox="0 0 24 16" className="w-5 h-3.5 rounded-[2px] shadow-xs shrink-0" aria-hidden="true">
    <rect width="24" height="5.33" fill="#FF9933" />
    <rect y="5.33" width="24" height="5.34" fill="#FFFFFF" />
    <rect y="10.67" width="24" height="5.33" fill="#138808" />
    <circle cx="12" cy="8" r="1.9" fill="none" stroke="#000080" strokeWidth="0.6" />
    <circle cx="12" cy="8" r="0.5" fill="#000080" />
  </svg>
);

const HospitalSkylineBg = () => (
  <svg
    viewBox="0 0 420 96"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="w-full max-w-md mx-auto opacity-30 pointer-events-none select-none"
    aria-hidden="true"
  >
    <path
      d="M0 96 C90 66, 330 66, 420 96 L420 96 L0 96 Z"
      fill="#B7D4FA"
    />
    {/* Trees */}
    <ellipse cx="42" cy="72" rx="10" ry="13" fill="#9EC5F8" />
    <rect x="40.5" y="82" width="3" height="10" fill="#8AB8F5" />
    <ellipse cx="64" cy="76" rx="8" ry="10" fill="#9EC5F8" />
    <rect x="62.5" y="84" width="3" height="8" fill="#8AB8F5" />
    <ellipse cx="356" cy="76" rx="8" ry="10" fill="#9EC5F8" />
    <rect x="354.5" y="84" width="3" height="8" fill="#8AB8F5" />
    <ellipse cx="378" cy="72" rx="10" ry="13" fill="#9EC5F8" />
    <rect x="376.5" y="82" width="3" height="10" fill="#8AB8F5" />

    {/* Side Wings */}
    <rect x="116" y="48" width="44" height="44" rx="2" fill="#A9CCF8" />
    <rect x="260" y="48" width="44" height="44" rx="2" fill="#A9CCF8" />
    {/* Center Hospital Tower */}
    <rect x="160" y="24" width="100" height="68" rx="3" fill="#97C0F7" />
    <rect x="192" y="12" width="36" height="12" rx="2" fill="#97C0F7" />
    {/* Medical Cross on Roof */}
    <rect x="208" y="14" width="4" height="8" rx="0.8" fill="#FFFFFF" />
    <rect x="206" y="16" width="8" height="4" rx="0.8" fill="#FFFFFF" />
    {/* Windows */}
    {[172, 188, 220, 236].map((x) => (
      <g key={x}>
        <rect x={x} y="34" width="10" height="10" rx="1.5" fill="#DCEBFF" />
        <rect x={x} y="50" width="10" height="10" rx="1.5" fill="#DCEBFF" />
      </g>
    ))}
    <rect x="204" y="34" width="12" height="10" rx="1.5" fill="#DCEBFF" />
    <rect x="204" y="50" width="12" height="10" rx="1.5" fill="#DCEBFF" />
    {[124, 140, 268, 284].map((x) => (
      <g key={x}>
        <rect x={x} y="56" width="10" height="10" rx="1.5" fill="#DCEBFF" />
        <rect x={x} y="72" width="10" height="10" rx="1.5" fill="#DCEBFF" />
      </g>
    ))}
    {/* Entrance Canopy */}
    <rect x="194" y="72" width="32" height="20" rx="2" fill="#DCEBFF" />
    <rect x="202" y="76" width="16" height="16" rx="1" fill="#84B4F5" />
  </svg>
);

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { loginWithWhatsAppOtp, sendWhatsAppOtp, register } = useAuth();

  const [step, setStep] = useState<AuthStep>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpTimer, setOtpTimer] = useState(0);

  // New-user common personal details (Step 3)
  const [personalData, setPersonalData] = useState({
    name: '',
    age: '',
    dob: '',
    gender: 'Male',
    place: '',
    bloodGroup: '',
    email: '',
    emergencyContact: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    if (otpTimer <= 0) return;
    const t = setInterval(() => setOtpTimer((prev) => prev - 1), 1000);
    return () => clearInterval(t);
  }, [otpTimer]);

  const cleanDigits = phone.replace(/\D/g, '').slice(0, 10);
  const isPhoneReady = cleanDigits.length === 10;

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setApiError('');
    if (!isPhoneReady) {
      setErrors({ phone: 'Please enter a valid 10-digit mobile number' });
      return;
    }

    setIsLoading(true);
    const res = await sendWhatsAppOtp(cleanDigits);
    setIsLoading(false);

    if (res.success) {
      setStep('otp');
      setOtp('');
      setOtpTimer(30);
    } else {
      setApiError(res.error || 'Could not send WhatsApp OTP. Please try again.');
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError('');
    const cleanOtp = otp.trim();
    if (cleanOtp.length < 4) {
      setErrors({ otp: 'Please enter the OTP sent to your WhatsApp' });
      return;
    }

    setIsLoading(true);
    const res = await loginWithWhatsAppOtp(cleanDigits, cleanOtp);
    setIsLoading(false);

    if (!res.success) {
      setApiError(res.error || 'Invalid or expired OTP');
      return;
    }

    if (res.exists) {
      setShowSuccess(true);
      const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
      const safeTarget =
        fromState?.pathname && fromState.pathname.startsWith('/') && !fromState.pathname.startsWith('//')
          ? `${fromState.pathname}${fromState.search || ''}`
          : '/';
      setTimeout(() => navigate(safeTarget, { replace: true }), 600);
    } else {
      setStep('details');
    }
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError('');

    const newErrors: Record<string, string> = {};
    if (!personalData.name.trim() || personalData.name.trim().length < 2) {
      newErrors.name = 'Full name is required';
    }
    if (!personalData.age || isNaN(Number(personalData.age)) || Number(personalData.age) < 1 || Number(personalData.age) > 120) {
      newErrors.age = 'Enter a valid age (1–120)';
    }
    if (!personalData.place.trim()) {
      newErrors.place = 'Place / City is required';
    }
    if (personalData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personalData.email.trim())) {
      newErrors.email = 'Enter a valid email address';
    }
    if (personalData.emergencyContact && !/^\d{10}$/.test(personalData.emergencyContact.replace(/\D/g, ''))) {
      newErrors.emergencyContact = 'Emergency contact must be 10 digits';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    setIsLoading(true);
    const randomPass = `Mq#${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const res = await register({
      name: personalData.name.trim(),
      phone: cleanDigits,
      password: randomPass,
      otp: otp.trim(),
      whatsappConsent: true,
      email: personalData.email.trim() || undefined,
      age: Number(personalData.age),
      dob: personalData.dob || undefined,
      gender: personalData.gender,
      place: personalData.place.trim(),
      address: personalData.place.trim(),
      bloodGroup: personalData.bloodGroup || undefined,
      emergencyContact: personalData.emergencyContact.replace(/\D/g, '') || undefined,
    });
    setIsLoading(false);

    if (res.success) {
      setShowSuccess(true);
      setTimeout(() => navigate('/'), 700);
    } else {
      setApiError(res.error || 'Could not complete registration. Please try again.');
    }
  };

  return (
    <div className="min-h-screen relative overflow-hidden bg-gradient-to-b from-[#DCEBFF] via-[#EEF5FF] to-[#DFEEFF] flex flex-col justify-between">
      {/* Subtle Decorative Medical Crosses Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden select-none" aria-hidden="true">
        <div className="absolute -left-16 top-1/3 w-72 h-72 rounded-full bg-white/40 blur-3xl" />
        <div className="absolute -right-16 top-1/2 w-72 h-72 rounded-full bg-[#BFDBFE]/40 blur-3xl" />
        <span className="absolute left-6 top-[42%] text-[#B8D4FA] text-4xl font-black leading-none">+</span>
        <span className="absolute left-20 top-[53%] text-[#C7DDFB] text-xl font-black leading-none">+</span>
        <span className="absolute right-6 top-[47%] text-[#B8D4FA] text-4xl font-black leading-none">+</span>
        <span className="absolute right-20 top-[63%] text-[#C7DDFB] text-lg font-black leading-none">+</span>
      </div>

      {/* Main Centered Container */}
      <div className="relative z-10 w-full max-w-[440px] mx-auto px-4 pt-5 pb-2 flex-1 flex flex-col justify-center">
        {/* Top 4x3 Healthcare Poster Grid (NO Skip button) */}
        {step !== 'details' && (
          <div className="grid grid-cols-4 gap-2.5 sm:gap-3 mb-6 select-none">
            {POSTER_ITEMS.map((item) => (
              <div
                key={item.label}
                className="aspect-square rounded-2xl bg-white/95 border border-white shadow-[0_6px_18px_rgba(23,105,224,0.08)] flex flex-col items-center justify-center p-1.5 sm:p-2"
              >
                <img
                  src={item.src}
                  alt={item.label}
                  className="w-10 h-10 sm:w-12 sm:h-12 object-contain"
                  loading="eager"
                />
                <span className="mt-1 text-[9px] sm:text-[10.5px] font-bold text-slate-800 tracking-tight text-center leading-tight truncate max-w-full">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Centered MediQuee Badge, Wordmark & Tagline */}
        {step !== 'details' && (
          <div className="text-center mb-5">
            <Link
              to="/"
              className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-white shadow-[0_8px_24px_rgba(23,105,224,0.14)] border border-white mb-3"
            >
              <img src="/favicon.png" alt="MediQuee" className="w-11 h-11 object-contain" />
            </Link>

            <div className="text-[32px] sm:text-[36px] font-extrabold tracking-tight leading-none">
              <span className="text-[#0B5CC4]">Medi</span>
              <span className="text-[#0BAE86]">Quee</span>
            </div>
            <p className="text-sm sm:text-[15px] font-bold text-slate-900 mt-1.5">
              Healthcare at Your Doorstep
            </p>

            {/* Hairline Divider Header */}
            <div className="flex items-center gap-3 mt-4 px-2">
              <div className="flex-1 h-px bg-slate-300/80" />
              <span className="text-xs sm:text-[13px] font-medium text-slate-600">
                Log In or Sign Up
              </span>
              <div className="flex-1 h-px bg-slate-300/80" />
            </div>
          </div>
        )}

        {showSuccess && (
          <div className="mb-4 p-3.5 bg-emerald-50 text-emerald-700 rounded-2xl border border-emerald-200 font-semibold text-sm flex items-center justify-center gap-2 shadow-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Welcome to MediQuee! Redirecting...</span>
          </div>
        )}

        {apiError && (
          <div className="mb-4 p-3.5 bg-red-50 text-red-700 rounded-2xl border border-red-200 font-medium text-sm flex items-center gap-2.5 shadow-xs">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
            <span>{apiError}</span>
          </div>
        )}

        {/* STEP 1: Mobile Number Entry */}
        {step === 'phone' && (
          <form onSubmit={handleSendOtp} className="space-y-3.5">
            <div>
              <div
                className={`flex items-center w-full rounded-2xl bg-white px-4 py-3.5 shadow-[0_6px_20px_rgba(15,23,42,0.06)] border transition-all ${errors.phone
                  ? 'border-red-300 ring-2 ring-red-500/15'
                  : 'border-white focus-within:border-[#0B66C3] focus-within:ring-2 focus-within:ring-blue-500/20'
                  }`}
              >
                <div className="flex items-center gap-2 pr-3 border-r border-slate-200 shrink-0 select-none">
                  <IndiaFlagIcon />
                  <span className="text-slate-900 font-bold text-[15px]">+91</span>
                </div>
                <Smartphone className="w-4 h-4 text-slate-400 ml-3 shrink-0" />
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  placeholder="Enter mobile number"
                  value={cleanDigits}
                  onChange={(e) => {
                    setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                    if (errors.phone) setErrors({});
                    if (apiError) setApiError('');
                  }}
                  className="w-full pl-2.5 text-[15px] font-semibold text-slate-900 placeholder-slate-400 focus:outline-none bg-transparent"
                />
              </div>
              {errors.phone && (
                <p className="mt-1.5 text-xs font-semibold text-red-600 pl-2">{errors.phone}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading || !isPhoneReady}
              className={`w-full py-3.5 rounded-2xl font-bold text-base text-white shadow-[0_8px_22px_rgba(11,115,190,0.28)] transition-all flex items-center justify-center gap-2 ${isPhoneReady
                ? 'bg-gradient-to-r from-[#0A5EC2] via-[#0B7CC0] to-[#08B388] hover:brightness-105 cursor-pointer'
                : 'bg-gradient-to-r from-[#0A5EC2]/70 via-[#0B7CC0]/70 to-[#08B388]/70 cursor-not-allowed'
                }`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Sending OTP...</span>
                </>
              ) : (
                <span>Continue</span>
              )}
            </button>
          </form>
        )}

        {/* STEP 2: WhatsApp OTP Verification */}
        {step === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-white/90 border border-white shadow-xs flex items-center justify-between text-xs">
              <span className="text-slate-700 font-medium">
                WhatsApp OTP sent to <strong className="text-slate-900">+91 {cleanDigits}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setStep('phone');
                  setOtp('');
                  setApiError('');
                }}
                className="text-[#0B5CC4] font-bold hover:underline cursor-pointer"
              >
                Change
              </button>
            </div>

            <div>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="Enter 6-digit OTP"
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (errors.otp) setErrors({});
                  if (apiError) setApiError('');
                }}
                className="w-full px-4 py-3.5 bg-white text-center tracking-[0.35em] text-lg font-bold border border-white rounded-2xl shadow-[0_6px_20px_rgba(15,23,42,0.06)] focus:outline-none focus:border-[#0B66C3] focus:ring-2 focus:ring-blue-500/20"
              />
              {errors.otp && <p className="mt-1.5 text-xs font-semibold text-red-600 pl-2">{errors.otp}</p>}
            </div>

            <button
              type="submit"
              disabled={isLoading || otp.trim().length < 4}
              className={`w-full py-3.5 rounded-2xl font-bold text-base text-white shadow-[0_8px_22px_rgba(11,115,190,0.28)] transition-all flex items-center justify-center gap-2 ${otp.trim().length >= 4
                ? 'bg-gradient-to-r from-[#0A5EC2] via-[#0B7CC0] to-[#08B388] hover:brightness-105 cursor-pointer'
                : 'bg-gradient-to-r from-[#0A5EC2]/70 via-[#0B7CC0]/70 to-[#08B388]/70 cursor-not-allowed'
                }`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Verifying...</span>
                </>
              ) : (
                <span>Verify &amp; Continue</span>
              )}
            </button>

            <div className="flex items-center justify-between text-xs text-slate-600 pt-1 px-1">
              <button
                type="button"
                onClick={() => {
                  setStep('phone');
                  setApiError('');
                }}
                className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
              <button
                type="button"
                disabled={otpTimer > 0 || isLoading}
                onClick={() => handleSendOtp()}
                className={`inline-flex items-center gap-1 font-semibold ${otpTimer > 0 ? 'text-slate-400 cursor-not-allowed' : 'text-[#0B5CC4] hover:underline cursor-pointer'
                  }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
                {otpTimer > 0 ? `Resend OTP in ${otpTimer}s` : 'Resend OTP'}
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: New User Common Personal Details */}
        {step === 'details' && (
          <div className="bg-white/95 backdrop-blur-xs rounded-3xl shadow-[0_10px_30px_rgba(23,105,224,0.1)] border border-white p-6 sm:p-7 my-4">
            <div className="text-center mb-5">
              <img src="/logo.png" alt="MediQuee" className="h-9 w-auto mx-auto mb-3 object-contain" />
              <div className="flex items-center justify-center gap-3 text-xs font-bold mb-4">
                <span className="inline-flex items-center gap-1.5 text-[#0BAE86]">
                  <span className="w-6 h-6 rounded-full bg-[#0BAE86] text-white inline-flex items-center justify-center">✓</span>
                  OTP Verified
                </span>
                <span className="h-0.5 w-10 bg-gradient-to-r from-[#0BAE86] to-[#0B5CC4]" />
                <span className="inline-flex items-center gap-1.5 text-[#0B5CC4]">
                  <span className="w-6 h-6 rounded-full bg-[#0B5CC4] text-white inline-flex items-center justify-center">2</span>
                  Personal Details
                </span>
              </div>
            </div>

            <div className="mb-5 p-3 rounded-2xl bg-[#EEF5FF] border border-blue-100 text-xs text-slate-700 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#0B5CC4] shrink-0 mt-0.5" />
              <span>
                Mobile number <strong>+91 {cleanDigits}</strong> verified via WhatsApp. Please finish setting up your profile below.
              </span>
            </div>

            <form onSubmit={handleCompleteRegistration} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name *</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    placeholder="Enter your full name"
                    value={personalData.name}
                    onChange={(e) => {
                      setPersonalData({ ...personalData, name: e.target.value });
                      if (errors.name) setErrors({ ...errors, name: '' });
                    }}
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:border-[#0B5CC4]"
                  />
                </div>
                {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name}</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Age (Years) *</label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    placeholder="e.g. 28"
                    value={personalData.age}
                    onChange={(e) => {
                      setPersonalData({ ...personalData, age: e.target.value });
                      if (errors.age) setErrors({ ...errors, age: '' });
                    }}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:border-[#0B5CC4]"
                  />
                  {errors.age && <p className="mt-1 text-xs text-red-600">{errors.age}</p>}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Date of Birth (Optional)</label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                    <input
                      type="date"
                      value={personalData.dob}
                      onChange={(e) => setPersonalData({ ...personalData, dob: e.target.value })}
                      className="w-full pl-9 pr-2.5 py-2.5 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:border-[#0B5CC4]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Gender *</label>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { value: 'Male', icon: '👨' },
                    { value: 'Female', icon: '👩' },
                    { value: 'Other', icon: '🧑' },
                  ].map((g) => {
                    const active = personalData.gender === g.value;
                    return (
                      <button
                        key={g.value}
                        type="button"
                        onClick={() => setPersonalData({ ...personalData, gender: g.value })}
                        className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${active
                          ? 'border-[#0B5CC4] bg-[#EEF5FF] text-[#0B5CC4]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                      >
                        <span className="text-base">{g.icon}</span>
                        <span>{g.value}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Place / City *</label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    placeholder="Enter city or town (e.g. Hyderabad, Vijayawada)"
                    value={personalData.place}
                    onChange={(e) => {
                      setPersonalData({ ...personalData, place: e.target.value });
                      if (errors.place) setErrors({ ...errors, place: '' });
                    }}
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:border-[#0B5CC4]"
                  />
                </div>
                {errors.place && <p className="mt-1 text-xs text-red-600">{errors.place}</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Blood Group (Optional)</label>
                  <div className="relative">
                    <Droplet className="w-4 h-4 text-rose-400 absolute left-3 top-3 pointer-events-none" />
                    <select
                      value={personalData.bloodGroup}
                      onChange={(e) => setPersonalData({ ...personalData, bloodGroup: e.target.value })}
                      className="w-full pl-9 pr-3 py-2.5 border border-slate-200 rounded-xl text-sm font-medium bg-white focus:outline-none focus:border-[#0B5CC4]"
                    >
                      <option value="">Select Blood Group</option>
                      {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Email Address (Optional)</label>
                  <input
                    type="email"
                    placeholder="e.g. user@example.com"
                    value={personalData.email}
                    onChange={(e) => {
                      setPersonalData({ ...personalData, email: e.target.value });
                      if (errors.email) setErrors({ ...errors, email: '' });
                    }}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:border-[#0B5CC4]"
                  />
                  {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Emergency Contact Number (Optional)</label>
                <div className="relative">
                  <PhoneCall className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10-digit emergency contact phone number"
                    value={personalData.emergencyContact}
                    onChange={(e) => {
                      setPersonalData({
                        ...personalData,
                        emergencyContact: e.target.value.replace(/\D/g, '').slice(0, 10),
                      });
                      if (errors.emergencyContact) setErrors({ ...errors, emergencyContact: '' });
                    }}
                    className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:border-[#0B5CC4]"
                  />
                </div>
                {errors.emergencyContact && <p className="mt-1 text-xs text-red-600">{errors.emergencyContact}</p>}
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setStep('otp');
                    setApiError('');
                  }}
                  className="px-4 py-3 rounded-xl border border-slate-200 text-slate-700 font-bold text-sm hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="flex-1 py-3 rounded-xl bg-gradient-to-r from-[#0A5EC2] via-[#0B7CC0] to-[#08B388] hover:brightness-105 text-white font-bold text-sm shadow-md shadow-blue-600/20 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Completing...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Complete Registration</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Shield Divider + Terms & Privacy Policy */}
        {step !== 'details' && (
          <div className="mt-6 text-center">
            <div className="flex items-center gap-3 px-2 mb-3">
              <div className="flex-1 h-px bg-slate-300/70" />
              <span className="w-6 h-6 rounded-full bg-white/80 border border-blue-100 flex items-center justify-center shadow-2xs">
                <svg viewBox="0 0 20 20" className="w-3.5 h-3.5 text-[#3B82F6]" fill="currentColor" aria-hidden="true">
                  <path d="M10 1.5L3.5 4.2v4.9c0 4.3 2.8 8.2 6.5 9.4 3.7-1.2 6.5-5.1 6.5-9.4V4.2L10 1.5z" />
                  <path d="M9.2 6.8h1.6v2.4h2.4v1.6h-2.4v2.4H9.2v-2.4H6.8V9.2h2.4V6.8z" fill="#FFFFFF" />
                </svg>
              </span>
              <div className="flex-1 h-px bg-slate-300/70" />
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              By continuing, you agree to our
              <br />
              <Link to="/terms" className="font-semibold text-[#0B5CC4] hover:underline">
                Terms of Service
              </Link>{' '}
              &amp;{' '}
              <Link to="/privacy" className="font-semibold text-[#0B5CC4] hover:underline">
                Privacy Policy
              </Link>
            </p>
          </div>
        )}
      </div>

      {/* Subtle Hospital Skyline Silhouette anchored at bottom */}
      {step !== 'details' && (
        <div className="relative z-0 w-full mt-2 leading-none">
          <HospitalSkylineBg />
        </div>
      )}
    </div>
  );
}
