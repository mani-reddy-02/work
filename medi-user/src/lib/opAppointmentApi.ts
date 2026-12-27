import { hospitalApi, doctorApi, departmentApi, laboratoryApi } from './hospitalApi';

import { API_BASE_URL } from './apiConfig';
import { maskPhoneNumber } from './phoneMask';

export interface DiseaseCondition {
  id: string;
  name: string;
  description?: string | null;
  specialtyId: string;
  specialtyName?: string;
  image?: string;
  icon?: any;
  bg?: string;
}

export interface CategoricalSpecialty {
  id: string;
  name: string;
  description?: string | null;
  conditions: DiseaseCondition[];
  icon?: any;
  bg?: string;
}

export interface HospitalRecord {
  id: string;
  name: string;
  businessType?: string;
  facilityType?: string;
  addressLine1?: string;
  area?: string;
  city?: string;
  state?: string;
  pincode?: string;
  address?: string;
  contact?: string;
  contactPhone?: string;
  services?: string[];
  departments: string[];
  departmentList?: Array<{ id: string; name: string; code?: string; specialtyId?: string }>;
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
  hospitalFullAddress?: string;
  hospitalLatitude?: number | null;
  hospitalLongitude?: number | null;
  hospitalPhone?: string;
  hospitalCity?: string;
  departmentId?: string;
  department: string;
  consultInfo?: string;
  fees: string;
  rating?: number;
  reviewCount?: number;
  hospitalRating?: number | null;
  hospitalReviewCount?: number | null;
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

export interface CreateAppointmentPayload {
  hospitalId: string;
  doctorId: string;
  departmentId?: string | null;
  diseaseId?: string | null;
  conditionId?: string | null;
  date: string;
  timeSlot: string;
  patientName?: string;
  patientPhone?: string;
  patientAge?: number;
  patientGender?: string;
  reason?: string;
  opType?: string;
  fee?: number;
  paymentMethod?: string;
}

export interface PrescriptionItem {
  id?: string;
  medicineName: string;
  dosageForm: string;
  strength?: string | null;
  frequency: string;
  durationDays: number;
  timing?: string;
  instructions?: string | null;
}

export interface PrescriptionRecord {
  id?: string;
  diagnosis: string;
  clinicalNotes?: string | null;
  generalAdvice?: string | null;
  followUpDate?: string | null;
  suggestPhysicalFollowUp?: boolean | null;
  physicalFollowUpReason?: string | null;
  createdAt?: string;
  items?: PrescriptionItem[];
}

export interface OpBookingRecord {
  id: string;
  appointmentId: string;
  hospitalId: string;
  hospitalName: string;
  hospitalAddress?: string;
  hospitalFullAddress?: string;
  hospitalLatitude?: number | null;
  hospitalLongitude?: number | null;
  doctorId: string;
  doctorName: string;
  doctorDesignation?: string;
  doctorAvatar?: string | null;
  departmentId?: string;
  departmentName: string;
  conditionId?: string | null;
  diseaseName?: string | null;
  date: string;
  timeSlot: string;
  status: 'WAITING' | 'PENDING' | 'IN_CONSULTATION' | 'COMPLETED' | 'CANCELLED' | string;
  opType: string;
  fee: number;
  paymentStatus?: string;
  paymentMethod?: string | null;
  payoutEligible?: boolean;
  reason?: string | null;
  createdAt: string;
  patientId?: string;
  patientName?: string;
  patientPhone?: string;
  patientAge?: number;
  patientGender?: string;
  hospitalPhone?: string;
  prescription?: PrescriptionRecord | null;
  vitals?: any | null;
  queuePosition?: number;
  totalWaitingInQueue?: number;
  activeInConsultation?: { id: string; token: string; patientName: string } | null;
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

export const opAppointmentApi = {
  async fetchDiseases(
    search?: string,
    consultationType?: string,
    params?: {
      lat?: number;
      lng?: number;
      radius?: number;
      nearbyOnly?: boolean;
    }
  ): Promise<{
    success: boolean;
    data?: {
      total: number;
      conditions: DiseaseCondition[];
      general: DiseaseCondition[];
      advanced: DiseaseCondition[];
      sexual?: DiseaseCondition[];
      categorical: CategoricalSpecialty[];
    };
    error?: string;
  }> {
    try {
      const url = new URL(`${API_BASE_URL}/diseases`, window.location.origin);
      if (search) {
        url.searchParams.set('search', search);
      }
      if (consultationType) {
        url.searchParams.set('consultationType', consultationType);
      }
      if (params?.lat !== undefined && params?.lng !== undefined) {
        url.searchParams.set('lat', String(params.lat));
        url.searchParams.set('lng', String(params.lng));
      }
      if (params?.radius !== undefined) {
        url.searchParams.set('radius', String(params.radius));
      }
      if (params?.nearbyOnly !== undefined) {
        url.searchParams.set('nearbyOnly', String(params.nearbyOnly));
      }
      const res = await fetch(url.toString(), {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch diseases' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async fetchDoctors(params?: {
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
    return doctorApi.getDoctors(params);
  },

  async fetchHospitals(
    search?: string,
    conditionId?: string,
    geoParams?: {
      lat?: number;
      lng?: number;
      radius?: number;
      nearbyOnly?: boolean;
      service?: string;
      businessType?: string;
    }
  ): Promise<{
    success: boolean;
    data?: HospitalRecord[];
    error?: string;
  }> {
    try {
      const url = new URL(`${API_BASE_URL}/hospitals`, window.location.origin);
      if (search) url.searchParams.set('search', search);
      if (conditionId) url.searchParams.set('conditionId', conditionId);
      if (geoParams?.lat !== undefined && geoParams?.lng !== undefined) {
        url.searchParams.set('lat', String(geoParams.lat));
        url.searchParams.set('lng', String(geoParams.lng));
      }
      if (geoParams?.radius) url.searchParams.set('radius', String(geoParams.radius));
      if (geoParams?.nearbyOnly !== undefined) url.searchParams.set('nearbyOnly', String(geoParams.nearbyOnly));
      if (geoParams?.service) url.searchParams.set('service', geoParams.service);
      if (geoParams?.businessType) url.searchParams.set('businessType', geoParams.businessType);

      const res = await fetch(url.toString(), {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch hospitals' };
      }

      // Format address and contact for consistent display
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

  async fetchHospitalDoctors(hospitalId: string, departmentId?: string, conditionId?: string): Promise<{
    success: boolean;
    data?: DoctorRecord[];
    error?: string;
  }> {
    try {
      const url = new URL(`${API_BASE_URL}/hospitals/${hospitalId}/doctors`, window.location.origin);
      if (departmentId) url.searchParams.set('departmentId', departmentId);
      if (conditionId) url.searchParams.set('conditionId', conditionId);

      const res = await fetch(url.toString(), {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch doctors' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async fetchDoctorDetails(doctorId: string): Promise<{
    success: boolean;
    data?: DoctorRecord;
    error?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE_URL}/doctors/${doctorId}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch doctor profile' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async fetchDoctorAvailability(doctorId: string, date: string, type: string = 'OP'): Promise<{
    success: boolean;
    data?: {
      doctorId: string;
      doctorName: string;
      date: string;
      isAvailable?: boolean;
      allSlots: string[];
      availableSlots: string[];
      bookedSlots: string[];
      expiredSlots?: string[];
    };
    error?: string;
  }> {
    try {
      const url = new URL(`${API_BASE_URL}/doctors/${doctorId}/availability`, window.location.origin);
      if (date) url.searchParams.set('date', date);
      if (type) {
        url.searchParams.set('type', type);
        url.searchParams.set('opType', type);
      }

      const res = await fetch(url.toString(), {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch doctor availability' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async fetchHospitalDepartments(hospitalId: string) {
    return hospitalApi.getHospitalDepartments(hospitalId);
  },

  async fetchDepartmentDoctors(departmentId: string) {
    return departmentApi.getDepartmentDoctors(departmentId);
  },

  async fetchLaboratories(search?: string, hospitalId?: string) {
    return laboratoryApi.getLaboratories({ search, hospitalId });
  },

  async createOpAppointment(payload: CreateAppointmentPayload): Promise<{
    success: boolean;
    data?: any;
    error?: { code: string; message: string } | string;
    statusCode?: number;
  }> {
    try {
      const res = await fetch(`${API_BASE_URL}/appointments`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return {
          success: false,
          statusCode: res.status,
          error: json.error || { code: 'ERROR', message: 'Failed to create appointment' }
        };
      }
      return { success: true, data: json.data, statusCode: res.status };
    } catch (err: any) {
      return {
        success: false,
        statusCode: 500,
        error: { code: 'NETWORK_ERROR', message: err.message || 'Could not connect to server' }
      };
    }
  },

  async fetchAppointmentDetails(appointmentId: string): Promise<{
    success: boolean;
    data?: OpBookingRecord;
    error?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE_URL}/appointments/${appointmentId}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch appointment' };
      }
      const detailData = json.data
        ? {
            ...json.data,
            hospitalPhone: json.data.hospitalPhone
              ? maskPhoneNumber(json.data.hospitalPhone)
              : json.data.hospitalPhone,
          }
        : json.data;
      return { success: true, data: detailData };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  },

  async fetchMyAppointments(): Promise<{
    success: boolean;
    data?: OpBookingRecord[];
    error?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE_URL}/appointments/my`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch appointments' };
      }
      const listData = Array.isArray(json.data)
        ? json.data.map((b: any) => ({
            ...b,
            hospitalPhone: b.hospitalPhone ? maskPhoneNumber(b.hospitalPhone) : b.hospitalPhone,
          }))
        : json.data;
      return { success: true, data: listData };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error' };
    }
  }
};

export { hospitalApi, doctorApi, departmentApi, laboratoryApi } from './hospitalApi';

