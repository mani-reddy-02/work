import { API_BASE_URL } from './apiConfig';
import { maskPhoneNumber } from './phoneMask';

export interface NurseRecord {
  id: string;
  name: string;
  designation?: string;
  avatar?: string | null;
}

export interface NursingProviderRecord {
  id: string;
  offeringId?: string;
  name?: string;
  hospitalName: string;
  location: string;
  address: string;
  contactPhone?: string;
  logoUrl?: string | null;
  rating?: number;
  reviewCount?: number;
  registered?: boolean;
  price: string;
  numericPrice: number;
  duration: string;
  serviceArea?: string;
  nurses?: NurseRecord[];
}

export interface NursingServiceRecord {
  id: string;
  name: string;
  code?: string;
  category: string;
  description: string;
  duration: string;
  basePrice: number;
  price: string;
  numericPrice: number;
  requirements?: string | null;
  iconUrl?: string | null;
  availableProvidersCount?: number;
  providers?: NursingProviderRecord[];
}

export interface NursingSlot {
  slot: string;
  available: boolean;
}

export interface NursingAvailability {
  date: string;
  availableDates: { label: string; date: string }[];
  slots: NursingSlot[];
  duration: string;
}

export interface CreateNursingBookingPayload {
  serviceId: string;
  hospitalId: string;
  nurseId?: string;
  patientName: string;
  patientPhone: string;
  patientEmail?: string;
  patientAge?: number | string;
  patientGender?: string;
  serviceDate: string;
  timeSlot: string;
  address: string;
  city?: string;
  pincode?: string;
  notes?: string;
  paymentMethod?: string;
}

export interface HomeNursingBookingRecord {
  id: string;
  bookingNumber: string;
  serviceId: string;
  serviceName: string;
  serviceCategory?: string;
  serviceDescription?: string;
  requirements?: string | null;
  hospitalId: string;
  hospitalName: string;
  hospitalLocation?: string;
  hospitalAddress?: string;
  hospitalLatitude?: number | null;
  hospitalLongitude?: number | null;
  hospitalPhone?: string;
  nurseName?: string;
  nurseDesignation?: string;
  patientName: string;
  patientPhone: string;
  patientEmail?: string;
  patientAge?: number;
  patientGender?: string;
  date: string;
  timeSlot: string;
  duration?: string;
  address: string;
  city?: string;
  pincode?: string;
  notes?: string;
  status: string;
  paymentStatus: string;
  paymentMethod?: string;
  totalAmount: number;
  amount: string;
  createdAt: string;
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

export const homeNursingApi = {
  /**
   * Fetch active home nursing services with optional search and category filter.
   */
  async getServices(params?: {
    search?: string;
    category?: string;
    hospitalId?: string;
    lat?: number;
    lng?: number;
    radius?: number;
    nearbyOnly?: boolean;
  }): Promise<{ success: boolean; data?: NursingServiceRecord[]; error?: string }> {
    try {
      const q = new URLSearchParams();
      if (params?.search) q.append('search', params.search);
      if (params?.category && params.category !== 'All Services' && params.category !== 'All') {
        q.append('category', params.category);
      }
      if (params?.hospitalId) q.append('hospitalId', params.hospitalId);
      if (params?.lat !== undefined && params?.lng !== undefined) {
        q.append('lat', String(params.lat));
        q.append('lng', String(params.lng));
      }
      if (params?.radius) q.append('radius', String(params.radius));
      if (params?.nearbyOnly !== undefined) q.append('nearbyOnly', String(params.nearbyOnly));

      const qs = q.toString() ? `?${q.toString()}` : '';
      const res = await fetch(`${API_BASE_URL}/home-nursing/services${qs}`, {
        headers: getAuthHeaders(),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch nursing services' };
      }

      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error fetching nursing services' };
    }
  },

  /**
   * Fetch distinct categories of nursing services.
   */
  async getCategories(): Promise<{ success: boolean; data?: string[]; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/home-nursing/services/categories`, {
        headers: getAuthHeaders(),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch categories' };
      }

      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error fetching categories' };
    }
  },

  /**
   * Fetch single service details with offerings.
   */
  async getServiceById(id: string): Promise<{ success: boolean; data?: NursingServiceRecord; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/home-nursing/services/${id}`, {
        headers: getAuthHeaders(),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch service details' };
      }

      const serviceData = json.data
        ? {
            ...json.data,
            providers: Array.isArray(json.data.providers)
              ? json.data.providers.map((p: any) => ({
                  ...p,
                  contactPhone: p.contactPhone ? maskPhoneNumber(p.contactPhone) : p.contactPhone,
                }))
              : json.data.providers,
          }
        : json.data;

      return { success: true, data: serviceData };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error fetching service details' };
    }
  },

  /**
   * Fetch hospital providers offering this service.
   */
  async getServiceProviders(
    serviceId: string,
    params?: {
      search?: string;
      lat?: number;
      lng?: number;
      radius?: number;
      nearbyOnly?: boolean;
    } | string
  ): Promise<{ success: boolean; data?: NursingProviderRecord[]; error?: string }> {
    try {
      const q = new URLSearchParams();
      if (typeof params === 'string') {
        if (params) q.append('search', params);
      } else if (params) {
        if (params.search) q.append('search', params.search);
        if (params.lat !== undefined && params.lng !== undefined) {
          q.append('lat', String(params.lat));
          q.append('lng', String(params.lng));
        }
        if (params.radius) q.append('radius', String(params.radius));
        if (params.nearbyOnly !== undefined) q.append('nearbyOnly', String(params.nearbyOnly));
      }

      const qs = q.toString() ? `?${q.toString()}` : '';
      const res = await fetch(`${API_BASE_URL}/home-nursing/services/${serviceId}/providers${qs}`, {
        headers: getAuthHeaders(),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch service providers' };
      }

      const providers = Array.isArray(json.data)
        ? json.data.map((p: any) => ({
            ...p,
            contactPhone: p.contactPhone ? maskPhoneNumber(p.contactPhone) : p.contactPhone,
          }))
        : json.data;

      return { success: true, data: providers };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error fetching service providers' };
    }
  },

  /**
   * Fetch active nurses for a hospital.
   */
  async getHospitalNurses(hospitalId: string): Promise<{ success: boolean; data?: NurseRecord[]; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/home-nursing/hospitals/${hospitalId}/nurses`, {
        headers: getAuthHeaders(),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch hospital nurses' };
      }

      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error fetching hospital nurses' };
    }
  },

  /**
   * Fetch availability for a service, hospital, and optional date/nurse.
   */
  async getAvailability(
    serviceId: string,
    hospitalId: string,
    date?: string,
    nurseId?: string
  ): Promise<{ success: boolean; data?: NursingAvailability; error?: string }> {
    try {
      const q = new URLSearchParams({ hospitalId });
      if (date) q.append('date', date);
      if (nurseId) q.append('nurseId', nurseId);

      const res = await fetch(`${API_BASE_URL}/home-nursing/services/${serviceId}/availability?${q.toString()}`, {
        headers: getAuthHeaders(),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch availability' };
      }

      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error fetching availability' };
    }
  },

  /**
   * Create a home nursing booking (JWT authenticated).
   */
  async createBooking(
    payload: CreateNursingBookingPayload
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/home-nursing/bookings`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return {
          success: false,
          error: json.error?.message || 'Failed to create home nursing booking',
        };
      }

      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error creating booking' };
    }
  },

  /**
   * Fetch current authenticated user's home nursing bookings.
   */
  async getMyBookings(): Promise<{ success: boolean; data?: HomeNursingBookingRecord[]; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/home-nursing/bookings/my`, {
        headers: getAuthHeaders(),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch nursing bookings' };
      }

      const bookings = Array.isArray(json.data)
        ? json.data.map((b: any) => ({
            ...b,
            hospitalPhone: b.hospitalPhone ? maskPhoneNumber(b.hospitalPhone) : b.hospitalPhone,
          }))
        : json.data;

      return { success: true, data: bookings };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error fetching nursing bookings' };
    }
  },

  /**
   * Fetch details of a single nursing booking.
   */
  async getBookingById(id: string): Promise<{ success: boolean; data?: HomeNursingBookingRecord; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/home-nursing/bookings/${id}`, {
        headers: getAuthHeaders(),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to fetch booking details' };
      }

      const bookingData = json.data
        ? {
            ...json.data,
            hospitalPhone: json.data.hospitalPhone
              ? maskPhoneNumber(json.data.hospitalPhone)
              : json.data.hospitalPhone,
          }
        : json.data;

      return { success: true, data: bookingData };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error fetching booking details' };
    }
  },

  /**
   * Cancel a booking (if owned by user).
   */
  async cancelBooking(id: string): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/home-nursing/bookings/${id}/cancel`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to cancel booking' };
      }

      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error cancelling booking' };
    }
  },

  /**
   * Update home nursing booking status (e.g. mark COMPLETED by patient or nurse).
   */
  async updateBookingStatus(
    id: string,
    status: 'COMPLETED' | 'IN_PROGRESS' | 'ASSIGNED',
    notes?: string
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/home-nursing/bookings/${id}/status`, {
        method: 'PATCH',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status, notes }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, error: json.error?.message || 'Failed to update booking status' };
      }

      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error updating booking status' };
    }
  },
};
