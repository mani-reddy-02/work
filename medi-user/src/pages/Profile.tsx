import {
  Settings, User, MapPin, CreditCard, Users,
  FileText, HelpCircle, LogOut, ChevronRight,
  ShieldCheck, Mail, Phone, Camera, Trash2, AlertTriangle
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useProfile } from '../lib/profile';
import { useAuth } from '../lib/auth';
import { profileApi } from '../lib/profileApi';
import { UserAvatar, AvatarPickerModal } from '../components/UserAvatar';

const menuItems = [
  {
    icon: User,
    label: 'Personal Information',
    subLabel: 'Manage your personal details',
    path: '/profile/personal',
    colorClass: 'text-blue-500 bg-blue-50'
  },
  {
    icon: MapPin,
    label: 'My Addresses',
    subLabel: 'Manage your saved addresses',
    path: '/profile/addresses',
    colorClass: 'text-emerald-500 bg-emerald-50'
  },
  {
    icon: Users,
    label: 'Family Members',
    subLabel: 'Manage family members & dependents',
    path: '/family',
    colorClass: 'text-orange-500 bg-orange-50'
  },

  {
    icon: Settings,
    label: 'Language & Appearance',
    subLabel: 'Manage language and font size preferences',
    path: '/profile/preferences',
    colorClass: 'text-indigo-500 bg-indigo-50'
  },

  {
    icon: HelpCircle,
    label: 'Help & Support',
    subLabel: 'Get help and contact support',
    path: '/help',
    colorClass: 'text-blue-500 bg-blue-50'
  },
  {
    icon: ShieldCheck,
    label: 'Privacy Policy',
    subLabel: 'Data collection, security & deletion rights',
    path: '/privacy',
    colorClass: 'text-teal-600 bg-teal-50'
  },
  {
    icon: FileText,
    label: 'Terms & Conditions',
    subLabel: 'User agreement and service terms',
    path: '/terms',
    colorClass: 'text-slate-600 bg-slate-100'
  },
];

const Profile = () => {
  const { profile, isLoading } = useProfile();
  const { logout } = useAuth();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const navigate = useNavigate();

  const handleLogout = () => {
    setShowLogoutModal(false);
    logout();
    navigate('/login');
  };

  const handleConfirmDeleteAccount = async () => {
    setIsDeletingAccount(true);
    setDeleteError(null);
    const res = await profileApi.deleteAccount();
    setIsDeletingAccount(false);

    if (!res.success) {
      setDeleteError(res.error || 'Failed to delete your account. Please try again.');
      return;
    }

    setShowDeleteModal(false);
    logout(true);
    navigate('/login');
  };

  if (isLoading && !profile.name) {
    return (
      <div className="flex flex-col min-h-screen bg-slate-50 items-center justify-center">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 pb-20 overflow-x-hidden">
      {/* Header Profile Card */}
      <div className="bg-gradient-to-br from-blue-600 to-cyan-400 pt-6 pb-24 px-4 sm:px-6 lg:px-8 text-white relative rounded-b-[32px] overflow-hidden">

        {/* Background decorative elements */}
        <div className="absolute right-0 bottom-0 opacity-20 pointer-events-none">
          <svg width="200" height="150" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="0.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
            <path d="M3 12h4l3-9 5 18 3-9h3" />
          </svg>
        </div>

        <div className="relative z-10 w-full max-w-5xl mx-auto">
          <div className="flex items-center justify-between mb-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">My Profile</h1>
            <button
              type="button"
              onClick={() => navigate('/profile/preferences')}
              aria-label="Language and appearance settings"
              className="p-2 hover:bg-white/20 bg-white/10 rounded-full transition-colors backdrop-blur-sm cursor-pointer"
            >
              <Settings className="w-5 h-5" />
            </button>
          </div>
          <p className="text-white/90 text-sm sm:text-base mb-6">Manage your personal information</p>

          <div className="flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-4 sm:gap-6">
            <div className="relative shrink-0">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border-4 border-white/90 overflow-hidden shadow-xl bg-white/20">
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
                className="absolute bottom-1 right-1 p-2 bg-white rounded-full text-blue-600 shadow-md hover:bg-slate-50 hover:scale-105 active:scale-95 transition-all cursor-pointer"
                title="Change Avatar"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-col items-center sm:items-start">
              <h2 className="text-xl sm:text-2xl md:text-3xl font-bold flex items-center gap-2">
                {profile.name || 'Patient'}
              </h2>
              <div className="flex items-center gap-1.5 bg-white/20 px-3 py-1 rounded-full text-white text-xs font-medium w-fit mb-3 mt-1.5 backdrop-blur-sm border border-white/20">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Verified User</span>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-white/90 text-xs sm:text-sm">
                  <Mail className="w-4 h-4 shrink-0" />
                  <span className="break-all">{profile.email}</span>
                </div>
                {profile.phone && (
                  <div className="flex items-center gap-2 text-white/90 text-xs sm:text-sm">
                    <Phone className="w-4 h-4 shrink-0" />
                    <span>{profile.phone}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 -mt-10 relative z-20 flex-1 w-full max-w-5xl mx-auto">

        {/* Menu Options */}
        <div className="bg-white md:bg-transparent rounded-2xl shadow-sm md:shadow-none border border-slate-100 md:border-none overflow-hidden md:overflow-visible divide-y divide-slate-100 md:divide-y-0 mb-6 md:grid md:grid-cols-2 lg:grid-cols-2 gap-4">
          {menuItems.map((item, index) => (
            <Link
              key={index}
              to={item.path}
              className="flex items-center p-4 sm:p-5 hover:bg-slate-50 transition-all group md:bg-white md:rounded-2xl md:border md:border-slate-100 md:shadow-sm hover:shadow-md"
            >
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center mr-4 shrink-0 transition-colors ${item.colorClass}`}>
                <item.icon className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-800 text-sm sm:text-base group-hover:text-primary transition-colors truncate">{item.label}</p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">{item.subLabel}</p>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
            </Link>
          ))}

          <button
            onClick={() => setShowLogoutModal(true)}
            className="w-full flex items-center p-4 sm:p-5 hover:bg-red-50/50 transition-all group md:bg-white md:rounded-2xl md:border md:border-slate-100 md:shadow-sm hover:shadow-md cursor-pointer text-left"
          >
            <div className="w-11 h-11 rounded-xl bg-red-50 flex items-center justify-center text-red-500 mr-4 shrink-0">
              <LogOut className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-red-600 text-sm sm:text-base truncate">Logout</p>
              <p className="text-xs text-slate-500 mt-0.5 truncate">Sign out from your account</p>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-red-500 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
          </button>

          <button
            type="button"
            onClick={() => {
              setDeleteError(null);
              setShowDeleteModal(true);
            }}
            className="w-full flex items-center p-4 sm:p-5 hover:bg-rose-50/70 transition-all group md:bg-white md:rounded-2xl md:border md:border-rose-100 md:shadow-sm hover:shadow-md cursor-pointer text-left"
          >
            <div className="w-11 h-11 rounded-xl bg-rose-50 flex items-center justify-center text-rose-600 mr-4 shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-rose-700 text-sm sm:text-base truncate">Delete Account</p>
              <p className="text-xs text-slate-500 mt-0.5 truncate">Permanently delete your profile &amp; all data</p>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-rose-600 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
          </button>
        </div>
      </div>

      {/* Delete Account Confirmation Alert */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-slate-900/60 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-account-alert-title"
        >
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-rose-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 id="delete-account-alert-title" className="text-lg font-extrabold text-slate-900">
                  Delete Account Permanently?
                </h3>
                <p className="text-xs font-semibold text-rose-600">This action cannot be undone</p>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-3">
              Clicking <strong>Okay, Delete All Data</strong> will permanently delete your MediQuee user profile and completely erase all of your data from our database, including:
            </p>
            <ul className="text-xs text-slate-600 space-y-1.5 bg-rose-50/60 border border-rose-100 rounded-xl p-3.5 mb-5 list-disc pl-6">
              <li>Personal profile, login credentials, saved addresses, and family members</li>
              <li>OP appointments, video consultations, lab tests, and home nursing bookings</li>
              <li>Prescriptions, uploaded medical reports, reviews, notifications, and logs</li>
            </ul>

            {deleteError && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {deleteError}
              </div>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 py-3 bg-slate-100 text-slate-700 font-semibold rounded-xl hover:bg-slate-200 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={handleConfirmDeleteAccount}
                className="flex-1 py-3 bg-rose-600 text-white font-bold rounded-xl hover:bg-rose-700 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isDeletingAccount ? 'Deleting...' : 'Okay, Delete All Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Logout Modal */}
      {showLogoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 shadow-xl animate-in fade-in zoom-in-95 duration-200">
            <h3 className="text-xl font-bold text-slate-900 mb-2">Logout?</h3>
            <p className="text-slate-600 mb-6">Are you sure you want to log out?</p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowLogoutModal(false)}
                className="flex-1 py-3 bg-slate-100 text-slate-700 font-semibold rounded-xl hover:bg-slate-200 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleLogout}
                className="flex-1 py-3 bg-red-500 text-white font-semibold rounded-xl hover:bg-red-600 transition-colors"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Avatar Picker Modal */}
      <AvatarPickerModal
        isOpen={showAvatarPicker}
        onClose={() => setShowAvatarPicker(false)}
        currentAvatar={profile.avatar}
        userName={profile.name}
        userGender={profile.gender}
      />
    </div>
  );
};

export default Profile;
