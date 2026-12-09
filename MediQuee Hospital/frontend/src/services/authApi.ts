// ----------------------------------------------------------------------------
// AUTHENTICATION API SERVICE LAYER
// Note: These functions define the expected contracts with the backend.
// ----------------------------------------------------------------------------

import type { Role } from "@/context/AuthContext";

export type Session = {
  token: string;
  role: Role;
};

import { API_BASE_URL } from './apiConfig';
import { isHospitalPortalRole } from '../lib/tokenStorage';

export function normalizeRole(backendRole: string): Role {
  const role = (backendRole || '').toUpperCase();
  if (role === 'HOSPITAL_ADMIN' || role === 'SUPER_ADMIN') return 'admin';
  if (role === 'LAB_ADMIN') return 'lab';
  if (role === 'DOCTOR') return 'doctor';
  if (role === 'NURSE') return 'nurse';
  if (role === 'RECEPTIONIST') return 'receptionist';
  return role.toLowerCase() as Role;
}

async function serializeVerificationPayload(payload: any): Promise<any> {
  if (!payload || typeof payload !== 'object') return payload;
  const clone = { ...payload };

  const convertFile = (file: any): Promise<{ fileName: string; fileData: string; mimeType: string } | any> => {
    if (typeof window !== 'undefined' && file instanceof File) {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
          resolve({
            fileName: file.name,
            fileData: reader.result as string,
            mimeType: file.type || 'application/octet-stream',
          });
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
    }
    return Promise.resolve(file);
  };

  if (clone.hospitalVerification && typeof clone.hospitalVerification === 'object') {
    const serializedHosp: Record<string, any> = {};
    for (const [key, val] of Object.entries(clone.hospitalVerification)) {
      if (val) {
        serializedHosp[key] = await convertFile(val);
      }
    }
    clone.hospitalVerification = serializedHosp;
  }

  if (clone.labVerification && typeof clone.labVerification === 'object') {
    const serializedLab: Record<string, any> = {};
    for (const [key, val] of Object.entries(clone.labVerification)) {
      if (val) {
        serializedLab[key] = await convertFile(val);
      }
    }
    clone.labVerification = serializedLab;
  }

  return clone;
}

export const authApi = {
  /**
   * POST /api/v1/auth/login
   * Authenticates a user with credentials and returns the issued session.
   * The role MUST come from the backend — it is never chosen on the client.
   */
  async login(payload: { email: string; password: string; role?: string }): Promise<Session> {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const errData = await response.json().catch(() => null);
        throw new Error(errData?.error?.message || errData?.message || 'Login failed');
      }
      if (response.status === 502 || response.status === 503 || response.status === 504) {
        throw new Error(`Backend server is currently unavailable (${response.status} Bad Gateway). Please ensure the backend service is running.`);
      }
      throw new Error(`Server error (${response.status}). Please try again later.`);
    }

    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.error?.message || 'Login failed');
    }

    if (!isHospitalPortalRole(data.data?.role)) {
      throw new Error('This account cannot access the Hospital portal. Please sign in with a Hospital or Lab staff account.');
    }

    return {
      token: data.data.token,
      role: normalizeRole(data.data.role),
    };
  },

  /**
   * POST /api/v1/auth/register
   * Submits a facility registration.
   */
  async register(payload: unknown): Promise<Session & { id: string }> {
    const serializedPayload = await serializeVerificationPayload(payload);

    const response = await fetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(serializedPayload),
    });

    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.error?.message || 'Registration failed');
    }

    return { 
      id: data.data.hospitalId,
      token: data.data.token,
      role: normalizeRole(data.data.role)
    };
  },

  /**
   * POST /api/v1/auth/whatsapp/send-otp
   * Requests a 6-digit WhatsApp OTP to the specified mobile number.
   */
  async sendWhatsAppOtp(phone: string): Promise<{ success: boolean; message?: string; error?: string }> {
    try {
      const cleanPhone = phone.replace(/\D/g, '');
      const response = await fetch(`${API_BASE_URL}/auth/whatsapp/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        return {
          success: false,
          error: data?.error?.message || 'Failed to dispatch WhatsApp OTP. Please check your mobile number.',
        };
      }

      return {
        success: true,
        message: data.data?.message || 'OTP sent successfully to your WhatsApp number',
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Network error while requesting WhatsApp OTP',
      };
    }
  },

  /**
   * POST /api/v1/auth/whatsapp/verify-otp
   * Verifies the 6-digit WhatsApp OTP code for the mobile number.
   */
  async verifyWhatsAppOtp(phone: string, code: string): Promise<{ success: boolean; error?: string }> {
    try {
      const cleanPhone = phone.replace(/\D/g, '');
      const response = await fetch(`${API_BASE_URL}/auth/whatsapp/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone, code: code.trim() }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        return {
          success: false,
          error: data?.error?.message || 'Invalid or expired OTP code',
        };
      }

      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Network error while verifying OTP',
      };
    }
  },

  /**
   * POST /api/v1/auth/forgot-password/send-otp
   * Dispatches a WhatsApp OTP to the user's registered phone number for password reset.
   */
  async forgotPasswordSendOtp(
    identifier: string,
    role?: string
  ): Promise<{
    success: boolean;
    phone?: string;
    maskedPhone?: string;
    cooldownSeconds?: number;
    message?: string;
    error?: string;
  }> {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/forgot-password/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          ...(role ? { role } : {}),
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        return {
          success: false,
          error: data?.error?.message || 'Failed to dispatch WhatsApp OTP. Please check your details.',
        };
      }

      return {
        success: true,
        phone: data.data?.phone,
        maskedPhone: data.data?.maskedPhone,
        cooldownSeconds: data.data?.cooldownSeconds || 60,
        message: data.data?.message || 'OTP sent successfully to your WhatsApp number',
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Network error while requesting WhatsApp OTP',
      };
    }
  },

  /**
   * POST /api/v1/auth/forgot-password/verify-otp
   * Verifies the 6-digit WhatsApp OTP for password reset.
   */
  async forgotPasswordVerifyOtp(
    phone: string,
    code: string
  ): Promise<{ success: boolean; message?: string; error?: string }> {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/forgot-password/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phone.replace(/\D/g, ''),
          code: code.trim(),
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        return {
          success: false,
          error: data?.error?.message || 'Invalid or expired WhatsApp OTP code',
        };
      }

      return {
        success: true,
        message: data.data?.message || 'OTP verified successfully',
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Network error while verifying WhatsApp OTP',
      };
    }
  },

  /**
   * POST /api/v1/auth/forgot-password/reset
   * Resets password after WhatsApp OTP verification.
   */
  async forgotPasswordReset(payload: {
    phone: string;
    otp: string;
    newPassword: string;
    identifier?: string;
    role?: string;
  }): Promise<{ success: boolean; message?: string; error?: string }> {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/forgot-password/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: payload.phone.replace(/\D/g, ''),
          otp: payload.otp.trim(),
          newPassword: payload.newPassword,
          ...(payload.identifier ? { identifier: payload.identifier.trim() } : {}),
          ...(payload.role ? { role: payload.role } : {}),
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        return {
          success: false,
          error: data?.error?.message || 'Failed to reset password',
        };
      }

      return {
        success: true,
        message: data.data?.message || 'Password reset successfully',
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Network error while resetting password',
      };
    }
  },
  
  /**
   * GET /api/v1/users/me
   * Fetches the current user profile using the JWT.
   */
  async getMe(token: string) {
    const response = await fetch(`${API_BASE_URL}/users/me`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      }
    });

    const data = await response.json();
    if (!response.ok || !data.success) {
      throw new Error(data.error?.message || 'Failed to fetch user profile');
    }

    return data.data;
  }
};
