import { API_BASE_URL } from './apiConfig';
import { maskPhoneNumber } from './phoneMask';

const maskLabBookingPhone = (b: any) =>
  b
    ? {
        ...b,
        laboratoryPhone: b.laboratoryPhone ? maskPhoneNumber(b.laboratoryPhone) : b.laboratoryPhone,
        hospital: b.hospital
          ? {
              ...b.hospital,
              contactPhone: b.hospital.contactPhone
                ? maskPhoneNumber(b.hospital.contactPhone)
                : b.hospital.contactPhone,
            }
          : b.hospital,
      }
    : b;

export interface LabTestRecord {
  id: string;
  name: string;
  code?: string;
  category: string;
  sampleType: string;
  sample: string;
  price: string;
  numericPrice: number;
  time: string;
  tat: string;
  parameters: number;
  parametersCount: number;
  desc: string;
  description: string;
  prep: string;
  preparation: string;
  concern: string;
  healthConcern: string;
  availableLabCount?: number;
  provider?: string;
  homeCollectionAvailable?: boolean;
  homeCollectionFee?: number;
}

export interface LaboratoryRecord {
  id: string;
  name: string;
  businessType?: string;
  facilityType?: string;
  logoUrl?: string;
  contactPhone?: string;
  contactEmail?: string;
  location: string;
  address: string;
  rating?: number;
  reviewCount?: number;
  time: string;
  price: string;
  numericPrice: number;
  homeCollectionAvailable?: boolean;
  homeCollectionFee?: number;
  latitude?: number | null;
  longitude?: number | null;
  distance?: number | null;
  distanceText?: string | null;
}

export interface LabSlot {
  slot: string;
  available: boolean;
}

export interface LaboratoryAvailability {
  laboratoryId: string;
  laboratoryName: string;
  availableDates: { label: string; date: string }[];
  selectedDate: string;
  slots: LabSlot[];
}

export interface CreateLabBookingPayload {
  testId: string;
  laboratoryId: string;
  hospitalId?: string;
  bookingDate: string;
  timeSlot: string;
  collectionType: 'LAB_VISIT' | 'HOME_COLLECTION';
  patientName: string;
  patientAge?: number | string;
  patientGender?: string;
  patientPhone: string;
  patientEmail?: string;
  collectionAddress?: string;
  notes?: string;
  paymentMethod?: string;
}

export interface LabBookingRecord {
  id: string;
  bookingId: string;
  bookingNumber: string;
  type: string;
  testId: string;
  testName: string;
  category: string;
  sampleType: string;
  laboratoryId: string;
  laboratoryName: string;
  laboratoryAddress: string;
  hospitalLatitude?: number | null;
  hospitalLongitude?: number | null;
  laboratoryPhone?: string;
  hospitalId?: string;
  patientName: string;
  patientPhone: string;
  paymentStatus?: string;
  paymentMethod?: string | null;
  payoutEligible?: boolean;
  patientAge?: number;
  patientGender?: string;
  patientEmail?: string;
  date: string;
  bookingDate: string;
  timeSlot: string;
  time: string;
  collectionType: string;
  collectionAddress?: string;
  status: string;
  paymentStatus: string;
  testPrice: number;
  collectionFee: number;
  totalAmount: number;
  amount: string;
  prep?: string;
  preparation?: string;
  turnaroundTime?: string;
  createdAt: string;
  reportUrl?: string;
  reportUploadedAt?: string;
  completedAt?: string;
  sampleCollectedAt?: string;
  phlebotomistName?: string;
  phlebotomistPhone?: string;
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

export const labTestApi = {
  async getLabTests(params?: {
    search?: string;
    category?: string;
    concern?: string;
    laboratoryId?: string;
    hospitalId?: string;
    lat?: number;
    lng?: number;
    radius?: number;
    nearbyOnly?: boolean;
  }): Promise<{ success: boolean; data?: LabTestRecord[]; error?: string }> {
    try {
      const q = new URLSearchParams();
      if (params?.search) q.append('search', params.search);
      if (params?.category && params.category !== 'All Tests') q.append('category', params.category);
      if (params?.concern) q.append('concern', params.concern);
      if (params?.laboratoryId) q.append('laboratoryId', params.laboratoryId);
      if (params?.hospitalId) q.append('hospitalId', params.hospitalId);
      if (params?.lat !== undefined && params?.lng !== undefined) {
        q.append('lat', String(params.lat));
        q.append('lng', String(params.lng));
      }
      if (params?.radius) q.append('radius', String(params.radius));
      if (params?.nearbyOnly !== undefined) q.append('nearbyOnly', String(params.nearbyOnly));

      const qs = q.toString() ? `?${q.toString()}` : '';
      const res = await fetch(`${API_BASE_URL}/lab-tests${qs}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to load lab tests' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Unable to connect to the server' };
    }
  },

  async getCategories(): Promise<{ success: boolean; data?: string[]; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/lab-tests/categories`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to load test categories' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Unable to connect to the server' };
    }
  },

  async getHealthConcerns(params?: { homeCollectionOnly?: boolean }): Promise<{ success: boolean; data?: string[]; error?: string }> {
    try {
      let qs = '';
      if (params?.homeCollectionOnly) qs = '?homeCollectionOnly=true';
      const res = await fetch(`${API_BASE_URL}/lab-tests/health-concerns${qs}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to load health concerns' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Unable to connect to the server' };
    }
  },

  async getLabTestById(id: string): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/lab-tests/${id}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to load test details' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Unable to connect to the server' };
    }
  },

  async getLaboratoriesForTest(
    testId: string,
    params?: {
      search?: string;
      lat?: number;
      lng?: number;
      radius?: number;
      nearbyOnly?: boolean;
    }
  ): Promise<{ success: boolean; data?: LaboratoryRecord[]; error?: string }> {
    try {
      const q = new URLSearchParams();
      if (params?.search) q.append('search', params.search);
      if (params?.lat !== undefined && params?.lng !== undefined) {
        q.append('lat', String(params.lat));
        q.append('lng', String(params.lng));
      }
      if (params?.radius) q.append('radius', String(params.radius));
      if (params?.nearbyOnly !== undefined) q.append('nearbyOnly', String(params.nearbyOnly));
      const qs = q.toString() ? `?${q.toString()}` : '';

      const res = await fetch(`${API_BASE_URL}/lab-tests/${testId}/laboratories${qs}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to load laboratories for test' };
      }
      const labs = Array.isArray(json.data)
        ? json.data.map((l: any) => ({
            ...l,
            contactPhone: l.contactPhone ? maskPhoneNumber(l.contactPhone) : l.contactPhone,
          }))
        : json.data;
      return { success: true, data: labs };
    } catch (err: any) {
      return { success: false, error: err.message || 'Unable to connect to the server' };
    }
  },

  async getLaboratoryAvailability(
    laboratoryId: string,
    date?: string
  ): Promise<{ success: boolean; data?: LaboratoryAvailability; error?: string }> {
    try {
      const qs = date ? `?date=${encodeURIComponent(date)}` : '';
      const res = await fetch(`${API_BASE_URL}/lab-tests/laboratories/${laboratoryId}/availability${qs}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to load laboratory availability' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Unable to connect to the server' };
    }
  },
};

export const labBookingApi = {
  async createLabBooking(
    payload: CreateLabBookingPayload
  ): Promise<{ success: boolean; data?: LabBookingRecord; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/lab-bookings`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return {
          success: false,
          error: json.error?.message || 'Failed to create lab booking',
        };
      }
      return { success: true, data: maskLabBookingPhone(json.data) };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error creating lab booking' };
    }
  },

  async getMyLabBookings(): Promise<{ success: boolean; data?: LabBookingRecord[]; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/lab-bookings/my`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch lab bookings' };
      }
      const bookings = Array.isArray(json.data) ? json.data.map(maskLabBookingPhone) : json.data;
      return { success: true, data: bookings };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error fetching lab bookings' };
    }
  },

  async getLabBookingById(id: string): Promise<{ success: boolean; data?: LabBookingRecord; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/lab-bookings/${id}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch lab booking details' };
      }
      return { success: true, data: maskLabBookingPhone(json.data) };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error fetching booking details' };
    }
  },

  async updateBookingStatus(
    id: string,
    status: string
  ): Promise<{ success: boolean; data?: LabBookingRecord; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/lab-bookings/${id}/status`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to update lab booking status' };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error updating booking status' };
    }
  },
};
