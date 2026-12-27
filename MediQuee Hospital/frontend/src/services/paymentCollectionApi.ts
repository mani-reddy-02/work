import { API_BASE_URL } from './apiConfig';
import { getHospitalToken } from '../lib/tokenStorage';

export type PaymentCollectionServiceType =
  | 'OP_BOOKING'
  | 'VIDEO_CONSULTATION'
  | 'LAB_BOOKING'
  | 'HOME_SAMPLE'
  | 'HOME_NURSING';

const PAY_AT_HOSPITAL_METHODS = new Set([
  'PAY_AT_HOSPITAL',
  'PAY_AT_LAB',
  'PAY_ON_LAB',
  'PAY_ON_COLLECTION',
  'PAY_AT_COUNTER',
  'PAY_LATER',
  'CASH',
  'COD',
  'OFFLINE',
]);

export function isPayAtHospitalMethod(method?: string | null): boolean {
  if (!method) return false;
  return PAY_AT_HOSPITAL_METHODS.has(String(method).trim().toUpperCase());
}

export function getHospitalPaymentInfo(params: {
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  amount?: number | null;
  status?: string | null;
}) {
  const { paymentMethod, paymentStatus, amount, status } = params;
  const pStatus = String(paymentStatus || '').toUpperCase().trim();
  const bStatus = String(status || '').toUpperCase().trim();
  const payAtHosp = isPayAtHospitalMethod(paymentMethod);
  const numericAmount = Number(amount ?? 0);

  if (payAtHosp) {
    const isPaid = pStatus === 'PAID';
    return {
      isPayAtHospital: true,
      isPaid,
      needsCollection: !isPaid && bStatus !== 'CANCELLED' && numericAmount > 0,
      label: isPaid ? 'Paid at Hospital' : 'Pay at Hospital (Collect)',
      shortLabel: isPaid ? 'Paid at Hospital' : 'Pay at Hospital',
      badgeClass: isPaid
        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
        : 'bg-amber-50 text-amber-800 border border-amber-300',
    };
  }

  if (numericAmount <= 0 || String(paymentMethod || '').toUpperCase() === 'FREE') {
    return {
      isPayAtHospital: false,
      isPaid: true,
      needsCollection: false,
      label: 'Free',
      shortLabel: 'Free',
      badgeClass: 'bg-slate-50 text-slate-600 border border-slate-200',
    };
  }

  const isPaid = pStatus === 'PAID' || (!pStatus && bStatus !== 'PENDING' && bStatus !== 'PAYMENT_PENDING');
  return {
    isPayAtHospital: false,
    isPaid,
    needsCollection: false,
    label: isPaid ? 'Paid Online' : 'Payment Pending',
    shortLabel: isPaid ? 'Paid Online' : 'Pending',
    badgeClass: isPaid
      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
      : 'bg-amber-50 text-amber-700 border border-amber-200',
  };
}

export async function collectAtHospitalPayment(
  serviceType: PaymentCollectionServiceType,
  bookingId: string
): Promise<{ success: boolean; data?: any; error?: string }> {
  const token = getHospitalToken();
  const res = await fetch(`${API_BASE_URL}/payments/collect`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ serviceType, bookingId }),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) {
    throw new Error(json.error?.message || json.message || 'Failed to mark payment as collected');
  }
  return json;
}
