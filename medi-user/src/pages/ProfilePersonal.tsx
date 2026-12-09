import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, CheckCircle2, AlertCircle, Loader2, MessageSquare, ShieldCheck, Check } from 'lucide-react';
import { useProfile } from '../lib/profile';
import { useAuth } from '../lib/auth';
import { UserAvatar, AvatarPickerModal } from '../components/UserAvatar';

function isSamePhoneNumber(a?: string | null, b?: string | null): boolean {
  const ta = (a || '').trim();
  const tb = (b || '').trim();
  if (!ta || !tb) return ta === tb;
  if (ta === tb) return true;
  const da = ta.replace(/\D/g, '');
  const db = tb.replace(/\D/g, '');
  if (!da || !db) return false;
  if (da === db) return true;
  return da.length >= 10 && db.length >= 10 && da.slice(-10) === db.slice(-10);
}

export default function ProfilePersonal() {
  const navigate = useNavigate();
  const { profile, updateProfile, isLoading: isProfileLoading } = useProfile();
  const { sendWhatsAppOtp, verifyWhatsAppOtp } = useAuth();
  
  const [isEditing, setIsEditing] = useState(false);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [formData, setFormData] = useState(profile);
  const [isSaving, setIsSaving] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);

  // WhatsApp OTP verification state for mobile number change
  const [phoneOtp, setPhoneOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [otpCountdown, setOtpCountdown] = useState(0);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpMessage, setOtpMessage] = useState<string | null>(null);

  const isPhoneChanged = Boolean(formData.phone.trim() && !isSamePhoneNumber(formData.phone, profile.phone));

  useEffect(() => {
    if (otpCountdown <= 0) return;
    const timer = setInterval(() => {
      setOtpCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCountdown]);

  const resetOtpState = () => {
    setPhoneOtp('');
    setOtpSent(false);
    setOtpVerified(false);
    setOtpCountdown(0);
    setOtpError(null);
    setOtpMessage(null);
  };

  useEffect(() => {
    if (!isEditing) {
      setFormData(profile);
    }
  }, [profile, isEditing]);

  const handleSendPhoneOtp = async () => {
    setOtpError(null);
    setOtpMessage(null);
    const digits = formData.phone.replace(/\D/g, '');
    if (digits.length < 10) {
      setOtpError('Enter a valid mobile number of at least 10 digits before requesting an OTP.');
      return;
    }

    setIsSendingOtp(true);
    const res = await sendWhatsAppOtp(formData.phone.trim());
    setIsSendingOtp(false);

    if (!res.success) {
      setOtpError(res.error || 'Failed to send WhatsApp OTP. Please try again.');
      return;
    }

    setOtpSent(true);
    setOtpVerified(false);
    setOtpCountdown(60);
    setOtpMessage(res.message || 'OTP sent to your new WhatsApp number.');
  };

  const handleVerifyPhoneOtp = async () => {
    setOtpError(null);
    const code = phoneOtp.trim();
    if (code.length < 4) {
      setOtpError('Please enter the 6-digit OTP sent to your WhatsApp.');
      return;
    }

    setIsVerifyingOtp(true);
    const res = await verifyWhatsAppOtp(formData.phone.trim(), code);
    setIsVerifyingOtp(false);

    if (!res.success) {
      setOtpError(res.error || 'Invalid or expired OTP code.');
      setOtpVerified(false);
      return;
    }

    setOtpVerified(true);
    setOtpMessage('Mobile number verified. Click Save Changes to apply.');
  };

  const handleSave = async () => {
    setApiError(null);
    if (isPhoneChanged && phoneOtp.trim().length < 4) {
      const msg = 'Please request and enter the WhatsApp OTP for your new mobile number.';
      setOtpError(msg);
      setApiError(msg);
      return;
    }

    setIsSaving(true);

    const res = await updateProfile({
      name: formData.name.trim(),
      email: formData.email.trim(),
      phone: formData.phone.trim(),
      ...(isPhoneChanged ? { otp: phoneOtp.trim() } : {}),
      dob: formData.dob || undefined,
      gender: formData.gender || undefined,
    });

    setIsSaving(false);

    if (res.success) {
      resetOtpState();
      setIsEditing(false);
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
    } else {
      setApiError(res.error || 'Failed to update profile');
    }
  };

  const handleCancel = () => {
    setFormData(profile);
    resetOtpState();
    setApiError(null);
    setIsEditing(false);
  };

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 overflow-x-hidden">
      <div className="bg-white sticky top-0 z-20 border-b border-slate-100 shadow-sm">
        <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center">
          <button 
            onClick={() => navigate('/profile')} 
            className="p-1 -ml-1 mr-3 text-slate-600 hover:text-blue-600 transition-colors rounded-full hover:bg-slate-50 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex-1 truncate">Personal Information</h1>
          {!isEditing && (
            <button 
              onClick={() => {
                setApiError(null);
                setIsEditing(true);
              }}
              className="text-sm sm:text-base font-bold text-blue-600 hover:text-blue-700 cursor-pointer shrink-0 ml-2"
            >
              Edit Profile
            </button>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto w-full">
        {showSuccess && (
          <div className="mb-4 bg-emerald-50 text-emerald-600 p-3 sm:p-4 rounded-xl flex items-center gap-2 border border-emerald-100 animate-in fade-in slide-in-from-top-4">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <p className="text-sm sm:text-base font-medium">Profile updated successfully</p>
          </div>
        )}

        {apiError && (
          <div className="mb-4 bg-red-50 text-red-600 p-3 sm:p-4 rounded-xl flex items-center gap-2 border border-red-100 animate-in fade-in slide-in-from-top-4">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <p className="text-sm sm:text-base font-medium">{apiError}</p>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-100 p-6 sm:p-8 shadow-sm mb-6 flex flex-col items-center">
          <div className="relative mb-4">
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border-4 border-slate-50 overflow-hidden shadow-sm">
              <UserAvatar
                name={profile.name}
                gender={profile.gender}
                avatar={profile.avatar}
                size="xl"
                className="w-full h-full"
              />
            </div>
            <button 
              type="button"
              onClick={() => setShowAvatarPicker(true)}
              className="absolute bottom-0 right-0 p-2 bg-blue-600 text-white rounded-full shadow-md hover:bg-blue-700 hover:scale-105 active:scale-95 transition-all cursor-pointer"
              title="Change Avatar"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900">{profile.name || 'Patient'}</h2>
          <p className="text-slate-500 text-sm sm:text-base break-all">{profile.email}</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 p-5 sm:p-7 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wider">Full Name</label>
            {isEditing ? (
              <input 
                type="text" 
                value={formData.name}
                onChange={(e) => setFormData({...formData, name: e.target.value})}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium text-slate-900 text-sm sm:text-base"
              />
            ) : (
              <p className="text-slate-900 font-medium py-1 text-sm sm:text-base">{profile.name || '-'}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wider">Email Address</label>
            {isEditing ? (
              <input 
                type="email" 
                value={formData.email}
                onChange={(e) => setFormData({...formData, email: e.target.value})}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium text-slate-900 text-sm sm:text-base"
              />
            ) : (
              <p className="text-slate-900 font-medium py-1 text-sm sm:text-base break-all">{profile.email || '-'}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wider">Phone Number</label>
            {isEditing ? (
              <div className="space-y-2.5">
                <input 
                  type="tel" 
                  value={formData.phone}
                  onChange={(e) => {
                    setFormData({...formData, phone: e.target.value});
                    resetOtpState();
                    setApiError(null);
                  }}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium text-slate-900 text-sm sm:text-base"
                />

                {isPhoneChanged && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-blue-800 flex items-center gap-1.5">
                        {otpVerified ? (
                          <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <MessageSquare className="w-4 h-4 text-blue-600" />
                        )}
                        WhatsApp OTP Verification Required
                      </span>
                      {otpVerified && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">
                          <Check className="w-3 h-3" /> Verified
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={phoneOtp}
                        onChange={(e) => {
                          setPhoneOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                          setOtpError(null);
                          if (otpVerified) setOtpVerified(false);
                        }}
                        placeholder="Enter 6-digit OTP"
                        disabled={otpVerified}
                        className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono tracking-widest outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:opacity-60"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleSendPhoneOtp}
                          disabled={isSendingOtp || otpCountdown > 0 || otpVerified}
                          className="px-3 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          {isSendingOtp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          {otpCountdown > 0
                            ? `Resend (${otpCountdown}s)`
                            : otpSent
                            ? 'Resend OTP'
                            : 'Send OTP'}
                        </button>
                        {!otpVerified && (
                          <button
                            type="button"
                            onClick={handleVerifyPhoneOtp}
                            disabled={isVerifyingOtp || phoneOtp.trim().length < 4}
                            className="px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            {isVerifyingOtp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            Verify
                          </button>
                        )}
                      </div>
                    </div>

                    {otpMessage && !otpError && (
                      <p className="text-xs font-medium text-emerald-700">{otpMessage}</p>
                    )}
                    {otpError && (
                      <p className="text-xs font-medium text-red-600">{otpError}</p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-900 font-medium py-1 text-sm sm:text-base">{profile.phone || '-'}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wider">Date of Birth</label>
            {isEditing ? (
              <input 
                type="date" 
                value={formData.dob ? formData.dob.split('T')[0] : ''}
                onChange={(e) => setFormData({...formData, dob: e.target.value})}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium text-slate-900 text-sm sm:text-base"
              />
            ) : (
              <p className="text-slate-900 font-medium py-1 text-sm sm:text-base">{profile.dob ? profile.dob.split('T')[0] : '-'}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1.5 uppercase tracking-wider">Gender</label>
            {isEditing ? (
              <select 
                value={formData.gender || 'Male'}
                onChange={(e) => setFormData({...formData, gender: e.target.value})}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium text-slate-900 text-sm sm:text-base"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            ) : (
              <p className="text-slate-900 font-medium py-1 text-sm sm:text-base">{profile.gender || '-'}</p>
            )}
          </div>
        </div>

        {isEditing && (
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <button 
              onClick={handleCancel}
              disabled={isSaving}
              className="flex-1 py-3.5 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200 transition-colors disabled:opacity-50 cursor-pointer text-sm sm:text-base"
            >
              Cancel
            </button>
            <button 
              onClick={handleSave}
              disabled={isSaving}
              className="flex-1 py-3.5 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition-colors shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer text-sm sm:text-base"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSaving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        )}
      </div>

      {/* Avatar Picker Modal */}
      <AvatarPickerModal
        isOpen={showAvatarPicker}
        onClose={() => setShowAvatarPicker(false)}
        currentAvatar={profile.avatar}
        userName={formData.name || profile.name}
        userGender={formData.gender || profile.gender}
        onSelectAvatar={(url) => {
          setFormData((prev) => ({ ...prev, avatar: url }));
        }}
      />
    </div>
  );
}
