import { useState, useEffect } from 'react';
import { updateGlobalProfile, clearGlobalProfile } from './profile';
import { clearNotifications, initializeNotifications } from './notifications';
import { syncPreferredLanguageFromUser } from './PreferencesContext';
import { clearSessionTranslationCache } from './translationService';

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
}

import { API_BASE_URL } from './apiConfig';

let currentToken: string | null = localStorage.getItem('mediquee_token');
let currentUser: User | null = null;
let isAuthLoading = !!currentToken;
let isGlobalLoggedIn = !!currentToken;

const listeners = new Set<() => void>();

const notifyListeners = () => {
  listeners.forEach((listener) => listener());
};

// Verify session against backend on startup if token exists
const verifySession = async () => {
  if (!currentToken) {
    isAuthLoading = false;
    isGlobalLoggedIn = false;
    notifyListeners();
    return;
  }

  try {
    const res = await fetch(`${API_BASE_URL}/users/me`, {
      headers: {
        Authorization: `Bearer ${currentToken}`,
      },
    });

    if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
      const data = await res.json();
      if (data.success && data.data) {
        const userRole = (data.data.role || '').toUpperCase();
        if (userRole && userRole !== 'PATIENT') {
          throw new Error('Unauthorized role for Patient portal');
        }
        currentUser = data.data;
        isGlobalLoggedIn = true;
        localStorage.setItem('mediquee_is_logged_in', 'true');
        
        // Sync with global profile state
        updateGlobalProfile({
          name: data.data.name,
          email: data.data.email,
          phone: data.data.phone || '',
          dob: data.data.dob || '1990-01-01',
          gender: data.data.gender || 'Not specified',
          address: data.data.address || '',
        });
        if (data.data.preferredLanguage === 'te' || (data.data.preferredLanguage === 'en' && !localStorage.getItem('mediquee_preferences'))) {
          syncPreferredLanguageFromUser(data.data.preferredLanguage);
        }
      } else {
        throw new Error('Invalid user payload');
      }
    } else {
      throw new Error('Session expired or invalid');
    }
  } catch (error) {
    // Clear invalid session
    currentToken = null;
    currentUser = null;
    isGlobalLoggedIn = false;
    localStorage.removeItem('mediquee_token');
    localStorage.setItem('mediquee_is_logged_in', 'false');
  } finally {
    isAuthLoading = false;
    notifyListeners();
  }
};

// Initial verification run
verifySession();

export const useAuth = () => {
  const [state, setState] = useState({
    isLoggedIn: isGlobalLoggedIn,
    isLoading: isAuthLoading,
    user: currentUser,
  });

  useEffect(() => {
    const listener = () => {
      setState({
        isLoggedIn: isGlobalLoggedIn,
        isLoading: isAuthLoading,
        user: currentUser,
      });
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const login = async (identifier?: string, password?: string) => {
    // If called with credentials, execute real backend API login
    if (identifier && password) {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier, password }),
        });

        if (!res.ok) {
          const contentType = res.headers.get('content-type') || '';
          if (contentType.includes('application/json')) {
            const errJson = await res.json().catch(() => null);
            return {
              success: false,
              error: errJson?.error?.message || errJson?.message || 'Invalid email/mobile or password.',
            };
          }
          if (res.status === 502 || res.status === 503 || res.status === 504) {
            return {
              success: false,
              error: `Backend server is temporarily unavailable (${res.status} Bad Gateway). Please ensure the backend Node.js service is running on the server.`,
            };
          }
          return {
            success: false,
            error: `Server returned ${res.status} ${res.statusText || 'Error'}. Please try again later.`,
          };
        }

        const json = await res.json();
        if (!json.success) {
          return {
            success: false,
            error: json.error?.message || 'Invalid email/mobile or password.',
          };
        }

        const userRole = (json.data?.user?.role || json.data?.role || '').toUpperCase();
        if (userRole && userRole !== 'PATIENT') {
          return {
            success: false,
            error: 'This account belongs to Hospital or Admin staff. Please sign in on the Hospital or Admin portal.',
          };
        }

        currentToken = json.data.token;
        currentUser = json.data.user;
        isGlobalLoggedIn = true;
        isAuthLoading = false;

        localStorage.setItem('mediquee_token', json.data.token);
        localStorage.setItem('mediquee_is_logged_in', 'true');

        if (json.data.user) {
          updateGlobalProfile({
            name: json.data.user.name,
            email: json.data.user.email,
            phone: json.data.user.phone || '',
            dob: json.data.user.dob || '1990-01-01',
            gender: json.data.user.gender || 'Not specified',
            address: json.data.user.address || '',
          });
          if (json.data.user.preferredLanguage === 'te' || json.data.user.preferredLanguage === 'en') {
            syncPreferredLanguageFromUser(json.data.user.preferredLanguage);
          }
        }

        initializeNotifications();
        notifyListeners();
        return { success: true, user: json.data.user };
      } catch (err: any) {
        return {
          success: false,
          error: err.message || 'Network error. Please check your connection.',
        };
      }
    }

    return { success: false, error: 'Credentials are required.' };
  };

  const sendWhatsAppOtp = async (phone: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/whatsapp/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to send WhatsApp OTP' };
      }
      return { success: true, message: json.data?.message || 'OTP sent successfully', debugOtp: json.data?.debugOtp };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while sending OTP' };
    }
  };

  const verifyWhatsAppOtp = async (phone: string, code: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/whatsapp/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Invalid or expired OTP' };
      }
      return { success: true, verified: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while verifying OTP' };
    }
  };

  const forgotPasswordSendOtp = async (identifier: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/forgot-password/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        return {
          success: false,
          error: json?.error?.message || 'Failed to dispatch WhatsApp OTP. Please verify your details.',
        };
      }
      return {
        success: true,
        message: json.data?.message || 'OTP sent successfully to your WhatsApp number',
        phone: json.data?.phone,
        maskedPhone: json.data?.maskedPhone,
        cooldownSeconds: json.data?.cooldownSeconds || 60,
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while requesting OTP' };
    }
  };

  const forgotPasswordVerifyOtp = async (phone: string, code: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/forgot-password/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        return { success: false, error: json?.error?.message || 'Invalid or expired OTP' };
      }
      return { success: true, verified: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while verifying OTP' };
    }
  };

  const forgotPasswordReset = async (payload: { phone: string; otp: string; newPassword: string }) => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/forgot-password/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        return {
          success: false,
          error: json?.error?.message || 'Failed to reset password. Please try again.',
        };
      }
      return { success: true, message: json.data?.message || 'Password reset successfully!' };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while resetting password' };
    }
  };

  const register = async (data: {
    name: string;
    phone: string;
    password: string;
    email?: string;
    otp?: string;
    whatsappConsent?: boolean;
    age?: number | string;
    gender?: string;
    place?: string;
    address?: string;
    dob?: string;
    bloodGroup?: string;
    emergencyContact?: string;
  }) => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        const errorMsg =
          res.status === 409
            ? 'An account already exists with this mobile number.'
            : json.error?.message || 'Registration failed. Please check your details.';
        return { success: false, error: errorMsg };
      }

      currentToken = json.data.token;
      currentUser = json.data.user;
      isGlobalLoggedIn = true;
      isAuthLoading = false;

      localStorage.setItem('mediquee_token', json.data.token);
      localStorage.setItem('mediquee_is_logged_in', 'true');

      if (json.data.user) {
        updateGlobalProfile({
          name: json.data.user.name,
          email: json.data.user.email || '',
          phone: json.data.user.phone || '',
          dob: json.data.user.dob || '1990-01-01',
          gender: json.data.user.gender || 'Not specified',
          address: json.data.user.address || '',
        });
      }

      initializeNotifications();
      notifyListeners();
      return { success: true, user: json.data.user };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Network error. Could not connect to server.',
      };
    }
  };

  const loginWithWhatsAppOtp = async (phone: string, code: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/whatsapp/otp-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, code }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        return {
          success: false,
          error: json?.error?.message || 'Invalid or expired WhatsApp OTP',
        };
      }

      if (json.data?.exists && json.data?.token) {
        currentToken = json.data.token;
        currentUser = json.data.user;
        isGlobalLoggedIn = true;
        isAuthLoading = false;

        localStorage.setItem('mediquee_token', json.data.token);
        localStorage.setItem('mediquee_is_logged_in', 'true');

        if (json.data.user) {
          updateGlobalProfile({
            name: json.data.user.name,
            email: json.data.user.email,
            phone: json.data.user.phone || '',
            dob: json.data.user.dob || '1990-01-01',
            gender: json.data.user.gender || 'Not specified',
            address: json.data.user.address || '',
          });
          if (json.data.user.preferredLanguage === 'te' || json.data.user.preferredLanguage === 'en') {
            syncPreferredLanguageFromUser(json.data.user.preferredLanguage);
          }
        }

        initializeNotifications();
        notifyListeners();
        return { success: true, exists: true, user: json.data.user };
      }

      return { success: true, exists: false, phone: json.data?.phone || phone };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Network error while verifying OTP',
      };
    }
  };

  const logout = (clearAllUserData = false) => {
    currentToken = null;
    currentUser = null;
    isGlobalLoggedIn = false;
    isAuthLoading = false;

    localStorage.removeItem('mediquee_token');
    localStorage.setItem('mediquee_is_logged_in', 'false');
    if (clearAllUserData) {
      clearGlobalProfile();
    }
    clearSessionTranslationCache();
    clearNotifications();
    notifyListeners();
  };

  return {
    isLoggedIn: state.isLoggedIn,
    isLoading: state.isLoading,
    user: state.user,
    login,
    loginWithWhatsAppOtp,
    register,
    sendWhatsAppOtp,
    verifyWhatsAppOtp,
    forgotPasswordSendOtp,
    forgotPasswordVerifyOtp,
    forgotPasswordReset,
    logout,
  };
};
