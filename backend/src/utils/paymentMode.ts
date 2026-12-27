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

export function normalizePaymentMethod(raw?: string | null, fallback = 'ONLINE'): string {
  const normalized = String(raw || '').trim().toUpperCase();
  if (!normalized) return fallback;
  if (PAY_AT_HOSPITAL_METHODS.has(normalized)) {
    return 'PAY_AT_HOSPITAL';
  }
  return normalized;
}

export function isPayAtHospitalMethod(raw?: string | null): boolean {
  if (!raw) return false;
  return PAY_AT_HOSPITAL_METHODS.has(String(raw).trim().toUpperCase());
}

export function formatPaymentMethodLabel(method?: string | null, paymentStatus?: string | null): string {
  if (isPayAtHospitalMethod(method)) {
    return String(paymentStatus || '').toUpperCase() === 'PAID'
      ? 'Paid at Hospital'
      : 'Pay at Hospital';
  }
  if (!method) return 'Online Payment';
  const upper = String(method).trim().toUpperCase();
  if (upper === 'FREE') return 'Free';
  if (upper === 'PAYU') return 'PayU Online';
  if (upper === 'RAZORPAY' || upper === 'RAZORPAY_CHECKOUT') return 'Razorpay Online';
  return method;
}

export function buildInitialBookingFinancials(params: {
  grossAmount: number;
  hospitalSharePct: number;
  rawPaymentMethod?: string | null;
}) {
  const { grossAmount, hospitalSharePct, rawPaymentMethod } = params;
  const payAtHospital = isPayAtHospitalMethod(rawPaymentMethod);
  const paymentMethod = payAtHospital
    ? 'PAY_AT_HOSPITAL'
    : normalizePaymentMethod(rawPaymentMethod, 'ONLINE');

  if (grossAmount <= 0) {
    return {
      isPayAtHospital: payAtHospital,
      isImmediateConfirm: true,
      paymentMethod: payAtHospital ? 'PAY_AT_HOSPITAL' : 'FREE',
      paymentStatus: 'PAID',
      payoutEligible: false,
      hospitalSharePercentage: hospitalSharePct,
      mediqueeCommissionPercentage: 100.0 - hospitalSharePct,
      hospitalAmount: 0,
      mediqueeAmount: 0,
    };
  }

  if (payAtHospital) {
    return {
      isPayAtHospital: true,
      isImmediateConfirm: true,
      paymentMethod: 'PAY_AT_HOSPITAL',
      paymentStatus: 'PENDING',
      payoutEligible: false,
      hospitalSharePercentage: 100.0,
      mediqueeCommissionPercentage: 0.0,
      hospitalAmount: 0.0,
      mediqueeAmount: 0.0,
    };
  }

  const mediqueeCommissionPct = 100.0 - hospitalSharePct;
  return {
    isPayAtHospital: false,
    isImmediateConfirm: false,
    paymentMethod,
    paymentStatus: 'PENDING',
    payoutEligible: true,
    hospitalSharePercentage: hospitalSharePct,
    mediqueeCommissionPercentage: mediqueeCommissionPct,
    hospitalAmount: grossAmount * (hospitalSharePct / 100),
    mediqueeAmount: grossAmount * (mediqueeCommissionPct / 100),
  };
}
