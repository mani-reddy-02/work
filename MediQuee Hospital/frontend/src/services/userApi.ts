// ----------------------------------------------------------------------------
// USER ACCOUNT & PERSONAL PROFILE API SERVICE LAYER
// ----------------------------------------------------------------------------

import { API_BASE_URL } from './apiConfig';
import { getHospitalToken } from '../lib/tokenStorage';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  active?: boolean;
  designation?: string | null;
  avatar?: string | null;
  dob?: string | null;
  gender?: string | null;
  address?: string | null;
  licenseNumber?: string | null;
  qualification?: string | null;
  specialization?: string | null;
  experienceYears?: number | null;
  consultationFee?: number | null;
  bio?: string | null;
  digitalSignature?: string | null;
  prescriptionSettings?: any;
  presenceStatus?: string | null;
  hospitalId?: string | null;
  departmentId?: string | null;
  createdAt?: string;
  updatedAt?: string;
  dateOfBirth?: string | null;
  registrationNumber?: string | null;
  education?: string | null;
  experience?: number | null;
  opFee?: number | null;
  hospitalName?: string | null;
  departmentName?: string | null;
  hospitalPhone?: string | null;
  hospitalEmail?: string | null;
  hospitalAddress?: string | null;
  hospitalFacilityAddress?: {
    type: string;
    street: string;
    city: string;
    state: string;
    pincode: string;
  } | null;
  hospital?: {
    id: string;
    name: string;
    businessType?: string;
    facilityType?: string;
    registrationNumber?: string;
    contactPhone?: string;
    contactEmail?: string;
    addressLine1?: string;
    area?: string;
    city?: string;
    state?: string;
    pincode?: string;
  } | null;
  department?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
}

export interface UpdateUserDto {
  name?: string;
  email?: string;
  phone?: string;
  otp?: string;
  dob?: string | null;
  gender?: string | null;
  avatar?: string | null;
  designation?: string | null;
  address?: string | null;
  licenseNumber?: string | null;
  qualification?: string | null;
  specialization?: string | null;
  experienceYears?: number | null;
  consultationFee?: number | null;
  bio?: string | null;
  digitalSignature?: string | null;
  prescriptionSettings?: any;
}

export interface UserResponse {
  success: boolean;
  data: UserProfile;
  message?: string;
}


function getAuthHeaders(): Record<string, string> {
  const token = getHospitalToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export const userApi = {
  /**
   * GET /api/v1/users/me
   * Fetches the current authenticated user profile from PostgreSQL.
   */
  async getMe(): Promise<UserProfile> {
    const res = await fetch(`${API_BASE_URL}/users/me`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });

    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(error.error?.message || 'Failed to fetch user profile');
    }

    const json = await res.json();
    return json.data;
  },

  /**
   * PUT /api/v1/users/me
   * Updates the current authenticated user's name and contact number.
   */
  async updateMe(data: UpdateUserDto): Promise<UserProfile> {
    const res = await fetch(`${API_BASE_URL}/users/me`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(error.error?.message || 'Failed to update user profile');
    }

    const json = await res.json();
    return json.data;
  },
};
