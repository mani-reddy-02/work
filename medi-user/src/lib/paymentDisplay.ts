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

export type CheckoutPaymentMethod = 'ONLINE' | 'PAY_AT_HOSPITAL';

export function isPayAtHospital(method?: string | null): boolean {
  if (!method) return false;
  return PAY_AT_HOSPITAL_METHODS.has(String(method).trim().toUpperCase());
}

export function getPaymentDisplayInfo(params: {
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  amount?: number | null;
  status?: string | null;
}) {
  const method = params.paymentMethod;
  const pStatus = String(params.paymentStatus || '').toUpperCase().trim();
  const bStatus = String(params.status || '').toUpperCase().trim();
  const amount = Number(params.amount ?? 0);

  if (bStatus === 'CANCELLED' && pStatus === 'REFUNDED') {
    return {
      isPayAtHospital: false,
      isPaid: false,
      shortLabel: 'Refunded',
      detailLabel: 'Refund Initiated / Completed',
      amountLabel: 'Total Amount Paid',
      badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
    };
  }

  if (bStatus === 'CANCELLED' && (isPayAtHospital(method) || pStatus === 'CANCELLED')) {
    return {
      isPayAtHospital: isPayAtHospital(method),
      isPaid: false,
      shortLabel: isPayAtHospital(method) ? 'Pay at Hospital (Cancelled)' : 'Cancelled',
      detailLabel: 'Booking Cancelled',
      amountLabel: 'Fee Amount',
      badgeClass: 'bg-rose-50 text-rose-700 border border-rose-200',
    };
  }

  if (isPayAtHospital(method)) {
    const isPaid = pStatus === 'PAID';
    return {
      isPayAtHospital: true,
      isPaid,
      shortLabel: isPaid ? 'Paid at Hospital ✓' : 'Pay at Hospital',
      detailLabel: isPaid ? 'Paid at Hospital' : 'Pay at Hospital (Cash / UPI)',
      amountLabel: isPaid ? 'Total Amount Paid' : 'Payable at Hospital',
      badgeClass: isPaid
        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
        : 'bg-amber-50 text-amber-800 border border-amber-200',
    };
  }

  if (amount <= 0 || String(method || '').toUpperCase() === 'FREE') {
    return {
      isPayAtHospital: false,
      isPaid: true,
      shortLabel: 'Free / No Charge ✓',
      detailLabel: 'Free Consultation',
      amountLabel: 'Total Payable',
      badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    };
  }

  const isPaid = pStatus === 'PAID' || (!pStatus && bStatus !== 'PENDING' && bStatus !== 'PAYMENT_PENDING');
  return {
    isPayAtHospital: false,
    isPaid,
    shortLabel: isPaid ? 'Paid Online ✓' : 'Payment Pending',
    detailLabel: isPaid ? 'Paid Online' : 'Online Payment Pending',
    amountLabel: isPaid ? 'Total Amount Paid' : 'Total Payable',
    badgeClass: isPaid
      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
      : 'bg-amber-50 text-amber-700 border border-amber-200',
  };
}
