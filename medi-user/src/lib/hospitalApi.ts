import { API_BASE_URL } from './apiConfig';
import { maskPhoneNumber } from './phoneMask';

export interface HospitalRecord {
  id: string;
  name: string;
  businessType?: string;
  facilityType?: string;
  registrationNumber?: string;
  logoUrl?: string;
  contactPhone?: string;
  contactEmail?: string;
  website?: string;
  addressLine1?: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
  address?: string;
  contact?: string;
  services?: string[];
  departments: string[];
  departmentList?: Array<{
    id: string;
    name: string;
    code?: string;
    description?: string;
    specialtyId?: string;
    specialty?: { id: string; name: string };
    doctorCount?: number;
  }>;
  verified?: boolean;
  description?: string;
  doctorCount?: number;
  latitude?: number | null;
  longitude?: number | null;
  distance?: number | null;
  distanceText?: string | null;
}

export interface DoctorRecord {
  id: string;
  name: string;
  specialization: string;
  qualification: string;
  experience: string;
  designation: string;
  avatar?: string | null;
  hospitalId: string;
  hospitalName: string;
  hospitalAddress?: string;
  hospitalPhone?: string;
  hospitalCity?: string;
  departmentId?: string;
  department: string;
  consultInfo?: string;
  fees: string;
  rating?: number;
  reviewCount?: number;
  bio?: string;
  licenseNumber?: string;
  consultationFee?: number;
  latitude?: number | null;
  longitude?: number | null;
  distance?: number | null;
  distanceText?: string | null;
  hospital?: {
    id: string;
    name: string;
    address?: string;
    city?: string;
    latitude?: number | null;
    longitude?: number | null;
    distance?: number | null;
    distanceText?: string | null;
  };
  doctorSchedules?: Array<{
    dayOfWeek: string;
    isAvailable: boolean;
    startTime: string;
    endTime: string;
    videoStartTime?: string;
    videoEndTime?: string;
  }>;
}

export interface DepartmentRecord {
  id: string;
  name: string;
  code?: string | null;
  description?: string | null;
  specialtyId?: string | null;
  specialty?: { id: string; name: string; description?: string };
  hospitalId: string;
  hospitalName?: string;
  hospitalCity?: string;
  hospitalPhone?: string;
  icon?: string | null;
  isActive?: boolean;
  doctorCount?: number;
  diseaseCount?: number;
  latitude?: number | null;
  longitude?: number | null;
  distance?: number | null;
  distanceText?: string | null;
}

export interface LaboratoryRecord {
  id: string;
  name: string;
  businessType?: string;
  facilityType?: string;
  logoUrl?: string;
  contactPhone?: string;
  contactEmail?: string;
  addressLine1?: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
  location: string;
  address: string;
  services?: string[];
  rating: number;
  time: string;
  price: string;
  latitude?: number | null;
  longitude?: number | null;
  distance?: number | null;
  distanceText?: string | null;
  isHomeCollectionAvailable?: boolean;
}

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('mediquee_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export const hospitalApi = {
  async getHospitals(params?: {
    search?: string;
    conditionId?: string;
    specialtyId?: string;
    departmentId?: string;
    city?: string;
    businessType?: string;
    service?: string;
    lat?: number;
    lng?: number;
    radius?: number;
    nearbyOnly?: boolean;
  }): Promise<{ success: boolean; data?: HospitalRecord[]; error?: string }> {
    try {
      const url = new URL(`${API_BASE_URL}/hospitals`, window.location.origin);
      if (params?.search) url.searchParams.set('search', params.search);
      if (params?.conditionId) url.searchParams.set('conditionId', params.conditionId);
      if (params?.specialtyId) url.searchParams.set('specialtyId', params.specialtyId);
      if (params?.departmentId) url.searchParams.set('departmentId', params.departmentId);
      if (params?.city) url.searchParams.set('city', params.city);
      if (params?.businessType) url.searchParams.set('businessType', params.businessType);
      if (params?.service) url.searchParams.set('service', params.service);
      if (params?.lat !== undefined && params?.lng !== undefined) {
        url.searchParams.set('lat', String(params.lat));
        url.searchParams.set('lng', String(params.lng));
      }
      if (params?.radius) url.searchParams.set('radius', String(params.radius));
      if (params?.nearbyOnly !== undefined) url.searchParams.set('nearbyOnly', String(params.nearbyOnly));

      const res = await fetch(url.toString(), { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch hospitals' };
      }

      const hospitals: HospitalRecord[] = (json.data || []).map((h: any) => ({
        ...h,
        contactPhone: h.contactPhone ? maskPhoneNumber(h.contactPhone) : undefined,
        address: [h.addressLine1, h.area, h.city].filter(Boolean).join(', ') || h.city || 'India',
        contact: h.contactPhone ? maskPhoneNumber(h.contactPhone) : 'Masked',
        verified: true,
        description: h.description || `${h.name} is a premier healthcare facility offering advanced clinical care and specialized treatments.`
      }));

      return { success: true, data: hospitals };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async getHospital(id: string): Promise<{ success: boolean; data?: HospitalRecord; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/hospitals/${id}`, { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch hospital details' };
      }

      const h = json.data;
      const hospital: HospitalRecord = {
        ...h,
        contactPhone: h.contactPhone ? maskPhoneNumber(h.contactPhone) : undefined,
        address: [h.addressLine1, h.area, h.city].filter(Boolean).join(', ') || h.city || 'India',
        contact: h.contactPhone ? maskPhoneNumber(h.contactPhone) : 'Masked',
        verified: true,
        description: h.description || `${h.name} is a premier healthcare facility offering advanced clinical care and specialized treatments.`
      };

      return { success: true, data: hospital };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async getHospitalDepartments(hospitalId: string): Promise<{ success: boolean; data?: DepartmentRecord[]; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/hospitals/${hospitalId}/departments`, { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch hospital departments' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async getHospitalDoctors(hospitalId: string, departmentId?: string, conditionId?: string): Promise<{ success: boolean; data?: DoctorRecord[]; error?: string }> {
    try {
      const url = new URL(`${API_BASE_URL}/hospitals/${hospitalId}/doctors`, window.location.origin);
      if (departmentId) url.searchParams.set('departmentId', departmentId);
      if (conditionId) url.searchParams.set('conditionId', conditionId);

      const res = await fetch(url.toString(), { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch doctors' };
      }
      const doctors = Array.isArray(json.data)
        ? json.data.map((d: any) => ({
            ...d,
            hospitalPhone: d.hospitalPhone ? maskPhoneNumber(d.hospitalPhone) : d.hospitalPhone,
          }))
        : json.data;
      return { success: true, data: doctors };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  }
};

export const doctorApi = {
  async getDoctors(params?: {
    search?: string;
    departmentId?: string;
    hospitalId?: string;
    specialtyId?: string;
    conditionId?: string;
    consultationType?: string;
    type?: string;
    lat?: number;
    lng?: number;
    radius?: number;
    nearbyOnly?: boolean;
  }): Promise<{ success: boolean; data?: DoctorRecord[]; error?: string }> {
    try {
      const url = new URL(`${API_BASE_URL}/doctors`, window.location.origin);
      if (params?.search) url.searchParams.set('search', params.search);
      if (params?.departmentId) url.searchParams.set('departmentId', params.departmentId);
      if (params?.hospitalId) url.searchParams.set('hospitalId', params.hospitalId);
      if (params?.specialtyId) url.searchParams.set('specialtyId', params.specialtyId);
      if (params?.conditionId) url.searchParams.set('conditionId', params.conditionId);
      if (params?.consultationType) url.searchParams.set('consultationType', params.consultationType);
      if (params?.type) url.searchParams.set('type', params.type);
      if (params?.lat !== undefined && params?.lng !== undefined) {
        url.searchParams.set('lat', String(params.lat));
        url.searchParams.set('lng', String(params.lng));
      }
      if (params?.radius) url.searchParams.set('radius', String(params.radius));
      if (params?.nearbyOnly !== undefined) url.searchParams.set('nearbyOnly', String(params.nearbyOnly));

      const res = await fetch(url.toString(), { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch doctors' };
      }
      const doctors = Array.isArray(json.data)
        ? json.data.map((d: any) => ({
            ...d,
            hospitalPhone: d.hospitalPhone ? maskPhoneNumber(d.hospitalPhone) : d.hospitalPhone,
          }))
        : json.data;
      return { success: true, data: doctors };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async getDoctor(id: string): Promise<{ success: boolean; data?: DoctorRecord; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/doctors/${id}`, { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch doctor profile' };
      }
      const doc = json.data
        ? {
            ...json.data,
            hospitalPhone: json.data.hospitalPhone ? maskPhoneNumber(json.data.hospitalPhone) : json.data.hospitalPhone,
          }
        : json.data;
      return { success: true, data: doc };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async getAvailability(id: string, date?: string): Promise<{
    success: boolean;
    data?: {
      doctorId: string;
      doctorName: string;
      date: string;
      allSlots: string[];
      availableSlots: string[];
      bookedSlots: string[];
    };
    error?: string;
  }> {
    try {
      const url = new URL(`${API_BASE_URL}/doctors/${id}/availability`, window.location.origin);
      if (date) url.searchParams.set('date', date);

      const res = await fetch(url.toString(), { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch doctor availability' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  }
};

export const departmentApi = {
  async getDepartments(params?: {
    hospitalId?: string;
    search?: string;
    specialtyId?: string;
    hasDoctors?: boolean;
    lat?: number;
    lng?: number;
    radius?: number;
    nearbyOnly?: boolean;
    consultationType?: string;
  }): Promise<{ success: boolean; data?: DepartmentRecord[]; error?: string }> {
    try {
      const url = new URL(`${API_BASE_URL}/departments`, window.location.origin);
      if (params?.hospitalId) url.searchParams.set('hospitalId', params.hospitalId);
      if (params?.search) url.searchParams.set('search', params.search);
      if (params?.specialtyId) url.searchParams.set('specialtyId', params.specialtyId);
      if (params?.hasDoctors) url.searchParams.set('hasDoctors', 'true');
      if (params?.lat != null) url.searchParams.set('lat', String(params.lat));
      if (params?.lng != null) url.searchParams.set('lng', String(params.lng));
      if (params?.radius != null) url.searchParams.set('radius', String(params.radius));
      if (params?.nearbyOnly !== undefined) url.searchParams.set('nearbyOnly', String(params.nearbyOnly));
      if (params?.consultationType) url.searchParams.set('consultationType', params.consultationType);

      const res = await fetch(url.toString(), { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch departments' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async getDepartment(id: string): Promise<{ success: boolean; data?: DepartmentRecord; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/departments/${id}`, { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch department' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async getDepartmentDoctors(
    id: string,
    params?: {
      consultationType?: string;
      type?: string;
      lat?: number;
      lng?: number;
      radius?: number;
      nearbyOnly?: boolean;
      departmentName?: string;
    }
  ): Promise<{ success: boolean; data?: DoctorRecord[]; error?: string }> {
    try {
      const url = new URL(`${API_BASE_URL}/departments/${id}/doctors`, window.location.origin);
      if (params?.consultationType) url.searchParams.set('consultationType', params.consultationType);
      if (params?.type) url.searchParams.set('type', params.type);
      if (params?.departmentName) url.searchParams.set('departmentName', params.departmentName);
      if (params?.lat !== undefined && params?.lng !== undefined) {
        url.searchParams.set('lat', String(params.lat));
        url.searchParams.set('lng', String(params.lng));
      }
      if (params?.radius) url.searchParams.set('radius', String(params.radius));
      if (params?.nearbyOnly !== undefined) url.searchParams.set('nearbyOnly', String(params.nearbyOnly));

      const res = await fetch(url.toString(), { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch department doctors' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  }
};

export const laboratoryApi = {
  async getLaboratories(params?: {
    search?: string;
    hospitalId?: string;
    location?: string;
    lat?: number;
    lng?: number;
    radius?: number;
    nearbyOnly?: boolean;
  }): Promise<{ success: boolean; data?: LaboratoryRecord[]; error?: string }> {
    try {
      const url = new URL(`${API_BASE_URL}/laboratories`, window.location.origin);
      if (params?.search) url.searchParams.set('search', params.search);
      if (params?.hospitalId) url.searchParams.set('hospitalId', params.hospitalId);
      if (params?.location) url.searchParams.set('location', params.location);
      if (params?.lat !== undefined && params?.lng !== undefined) {
        url.searchParams.set('lat', String(params.lat));
        url.searchParams.set('lng', String(params.lng));
      }
      if (params?.radius) url.searchParams.set('radius', String(params.radius));
      if (params?.nearbyOnly !== undefined) url.searchParams.set('nearbyOnly', String(params.nearbyOnly));

      const res = await fetch(url.toString(), { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch laboratories' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async getLaboratory(id: string): Promise<{ success: boolean; data?: LaboratoryRecord; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/laboratories/${id}`, { headers: getAuthHeaders() });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch laboratory' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  }
};
