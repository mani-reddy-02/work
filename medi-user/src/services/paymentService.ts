import { API_BASE_URL } from '../lib/apiConfig';

export type PaymentGatewayType = 'payu' | 'razorpay';

export type ServiceType =
  | 'OP_BOOKING'
  | 'VIDEO_CONSULTATION'
  | 'LAB_BOOKING'
  | 'HOME_SAMPLE'
  | 'HOME_NURSING';

export interface PayuOrderPayload {
  actionUrl: string;
  fields: Record<string, string>;
}

export interface PaymentOrderResponse {
  gateway?: PaymentGatewayType;
  orderId: string;
  amount: number;
  amountInINR: number;
  currency: string;
  keyId: string;
  serviceType: ServiceType;
  bookingId: string;
  description: string;
  receipt: string;
  payu?: PayuOrderPayload;
}

export interface VerifyPaymentPayload {
  orderId: string;
  paymentId: string;
  signature: string;
  serviceType: ServiceType;
  bookingId: string;
}

export interface PaymentStatusResponse {
  orderId: string;
  paymentId?: string | null;
  serviceType: ServiceType;
  bookingId: string;
  amount: number;
  currency: string;
  status: string;
  method?: string | null;
  failureReason?: string | null;
  metadata?: Record<string, any> | null;
}

export interface InitiatePaymentOptions {
  serviceType: ServiceType;
  bookingId: string;
  patientName: string;
  patientPhone: string;
  patientEmail?: string;
  serviceName?: string;
  gateway?: PaymentGatewayType;
  onSuccess: (verificationResult: any) => void;
  onFailure: (errorMessage: string) => void;
}

export const PENDING_PAYU_STORAGE_KEY = 'mediquee_pending_payu';

const getAuthHeaders = (): Record<string, string> => {
  const token = localStorage.getItem('mediquee_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

export const paymentApi = {
  /**
   * 1. Fetches active server payment gateway configuration
   */
  async getConfig(): Promise<{
    success: boolean;
    data?: {
      gateway?: PaymentGatewayType | 'none';
      keyId: string;
      isConfigured: boolean;
      payu?: { isConfigured: boolean; env: 'test' | 'live'; merchantKey?: string };
      razorpay?: { isConfigured: boolean };
    };
    error?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE_URL}/payments/config`, {
        headers: getAuthHeaders(),
      });
      return await res.json();
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to fetch payment configuration' };
    }
  },

  /**
   * 2. Requests an authoritative order creation from backend (PayU Hosted or Razorpay)
   */
  async createPaymentOrder(
    serviceType: ServiceType,
    bookingId: string,
    notes?: Record<string, string>,
    extra?: {
      gateway?: PaymentGatewayType;
      frontendOrigin?: string;
      customer?: { name?: string; phone?: string; email?: string };
    }
  ): Promise<{ success: boolean; data?: PaymentOrderResponse; error?: string | { message: string } }> {
    try {
      const res = await fetch(`${API_BASE_URL}/payments/create-order`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          serviceType,
          bookingId,
          notes,
          ...(extra?.gateway ? { gateway: extra.gateway } : {}),
          ...(extra?.frontendOrigin ? { frontendOrigin: extra.frontendOrigin } : {}),
          ...(extra?.customer ? { customer: extra.customer } : {}),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return {
          success: false,
          error: json.error?.message || json.error || 'Failed to initiate payment order',
        };
      }

      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while connecting to payment gateway' };
    }
  },

  /**
   * 3. Fetches authoritative transaction status by orderId/txnid
   */
  async getPaymentStatus(
    orderId: string
  ): Promise<{ success: boolean; data?: PaymentStatusResponse; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/payments/status/${encodeURIComponent(orderId)}`, {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        return {
          success: false,
          error: json.error?.message || json.error || 'Unable to verify payment status',
        };
      }
      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error while checking payment status' };
    }
  },

  /**
   * 4. Sends Razorpay payment signature for cryptographic verification
   */
  async verifyPayment(
    payload: VerifyPaymentPayload
  ): Promise<{ success: boolean; data?: any; error?: string | { message: string } }> {
    try {
      const res = await fetch(`${API_BASE_URL}/payments/verify`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return {
          success: false,
          error: json.error?.message || json.error || 'Payment verification failed',
        };
      }

      return { success: true, data: json.data };
    } catch (err: any) {
      return { success: false, error: err.message || 'Network error during payment verification' };
    }
  },

  /**
   * 4b. Cleans up unpaid PENDING booking draft when payment is cancelled or fails to start
   */
  async cancelPendingBooking(serviceType: ServiceType, bookingId: string): Promise<void> {
    try {
      await fetch(`${API_BASE_URL}/payments/cancel-pending`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ serviceType, bookingId }),
      });
    } catch {
      // Non-blocking cleanup
    }
  },

  /**
   * 4c. Releases an abandoned PayU Hosted checkout draft if the user hit Browser Back
   * or returned to a booking screen without passing through /payment/status.
   */
  async cleanupAbandonedPayuCheckout(): Promise<boolean> {
    try {
      const raw = sessionStorage.getItem(PENDING_PAYU_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      sessionStorage.removeItem(PENDING_PAYU_STORAGE_KEY);
      if (parsed?.serviceType && parsed?.bookingId) {
        await this.cancelPendingBooking(parsed.serviceType, parsed.bookingId);
        return true;
      }
    } catch {
      // Non-blocking cleanup
    }
    return false;
  },

  /**
   * 5. Helper to submit a signed PayU Hosted POST checkout form
   */
  submitPayuHostedForm(actionUrl: string, fields: Record<string, string>): void {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = actionUrl;
    form.style.display = 'none';

    for (const [name, value] of Object.entries(fields)) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = value ?? '';
      form.appendChild(input);
    }

    document.body.appendChild(form);
    form.submit();
  },

  /**
   * 6. Helper to ensure Razorpay SDK script is loaded
   */
  async loadRazorpayScript(): Promise<boolean> {
    if ((window as any).Razorpay) return true;

    return new Promise((resolve) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  },

  /**
   * 7. Unified End-to-End Checkout Trigger (supports PayU Hosted & Razorpay)
   */
  async initiatePayment(options: InitiatePaymentOptions) {
    const {
      serviceType,
      bookingId,
      patientName,
      patientPhone,
      patientEmail,
      serviceName,
      gateway,
      onSuccess,
      onFailure,
    } = options;

    // 1. Create authoritative order on backend (amount calculated server-side from Prisma)
    const orderRes = await this.createPaymentOrder(serviceType, bookingId, undefined, {
      gateway,
      frontendOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
      customer: {
        name: patientName,
        phone: patientPhone,
        email: patientEmail,
      },
    });

    if (!orderRes.success || !orderRes.data) {
      await this.cancelPendingBooking(serviceType, bookingId);
      const errMsg =
        typeof orderRes.error === 'object'
          ? orderRes.error.message
          : orderRes.error || 'Failed to initialize payment.';
      onFailure(errMsg);
      return;
    }

    const orderData = orderRes.data;

    // 2A. PayU Hosted Checkout POST redirect flow
    if (orderData.gateway === 'payu' && orderData.payu?.actionUrl && orderData.payu?.fields) {
      try {
        sessionStorage.setItem(
          PENDING_PAYU_STORAGE_KEY,
          JSON.stringify({
            txnid: orderData.orderId,
            serviceType,
            bookingId,
            serviceName: serviceName || orderData.description,
            amountInINR: orderData.amountInINR,
            patientName,
            createdAt: Date.now(),
          })
        );
      } catch {
        // Ignore sessionStorage restrictions
      }

      this.submitPayuHostedForm(orderData.payu.actionUrl, orderData.payu.fields);
      return;
    }

    // 2B. Standard Razorpay Popup Checkout flow
    const isLoaded = await this.loadRazorpayScript();
    if (!isLoaded || !(window as any).Razorpay) {
      await this.cancelPendingBooking(serviceType, bookingId);
      onFailure('Unable to load Razorpay payment gateway. Please check your internet connection.');
      return;
    }

    let paymentCompleted = false;

    const razorpayOptions = {
      key: orderData.keyId,
      amount: orderData.amount,
      currency: orderData.currency || 'INR',
      name: 'MediQuee Healthcare',
      description: orderData.description || serviceName || 'Healthcare Service Payment',
      image: '/favicon.png',
      order_id: orderData.orderId,
      prefill: {
        name: patientName || '',
        contact: patientPhone || '',
        email: patientEmail || '',
      },
      theme: {
        color: '#1769E0',
      },
      config: {
        display: {
          blocks: {
            upi_block: {
              name: 'UPI / QR (Google Pay, PhonePe, Paytm)',
              instruments: [{ method: 'upi' }],
            },
            other_methods: {
              name: 'Cards & Netbanking',
              instruments: [
                { method: 'card' },
                { method: 'netbanking' },
                { method: 'wallet' },
              ],
            },
          },
          sequence: ['block.upi_block', 'block.other_methods'],
          preferences: { show_default_blocks: true },
        },
      },
      modal: {
        ondismiss: async () => {
          if (!paymentCompleted) {
            await paymentApi.cancelPendingBooking(serviceType, bookingId);
            onFailure('Payment cancelled by user.');
          }
        },
      },
      handler: async (response: {
        razorpay_payment_id: string;
        razorpay_order_id: string;
        razorpay_signature: string;
      }) => {
        paymentCompleted = true;
        const verifyRes = await paymentApi.verifyPayment({
          orderId: response.razorpay_order_id,
          paymentId: response.razorpay_payment_id,
          signature: response.razorpay_signature,
          serviceType,
          bookingId,
        });

        if (verifyRes.success) {
          onSuccess(verifyRes.data);
        } else {
          const verifyErrMsg =
            typeof verifyRes.error === 'object'
              ? verifyRes.error.message
              : verifyRes.error || 'Payment verification failed on server.';
          onFailure(verifyErrMsg);
        }
      },
    };

    const rzpInstance = new (window as any).Razorpay(razorpayOptions);
    rzpInstance.on('payment.failed', (failRes: any) => {
      onFailure(failRes?.error?.description || 'Payment transaction failed.');
    });
    rzpInstance.open();
  },
};
