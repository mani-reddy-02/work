import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, XCircle, Loader2, CalendarCheck, Home, RotateCcw, Receipt } from 'lucide-react';
import { paymentApi, PENDING_PAYU_STORAGE_KEY, type PaymentStatusResponse, type ServiceType } from '../services/paymentService';

interface PendingPayuCache {
  txnid?: string;
  serviceType?: ServiceType;
  bookingId?: string;
  serviceName?: string;
  amountInINR?: number;
  patientName?: string;
}

const SERVICE_RETRY_ROUTES: Record<string, string> = {
  OP_BOOKING: '/specialties',
  VIDEO_CONSULTATION: '/specialties?type=video',
  LAB_BOOKING: '/services/lab-tests',
  HOME_SAMPLE: '/services/home-sample',
  HOME_NURSING: '/services/home-nursing',
};

const SERVICE_LABELS: Record<string, string> = {
  OP_BOOKING: 'OP Appointment',
  VIDEO_CONSULTATION: 'Video Consultation',
  LAB_BOOKING: 'Diagnostic Lab Visit',
  HOME_SAMPLE: 'Home Sample Collection',
  HOME_NURSING: 'Home Nursing Service',
};

export default function PaymentStatus() {
  const [searchParams] = useSearchParams();
  const queryStatus = (searchParams.get('status') || '').toLowerCase();
  const txnid = searchParams.get('txnid') || '';
  const queryServiceType = (searchParams.get('serviceType') || '') as ServiceType | '';
  const queryBookingId = searchParams.get('bookingId') || '';
  const queryPaymentId = searchParams.get('paymentId') || '';
  const queryReason = searchParams.get('reason') || '';

  const [cached] = useState<PendingPayuCache>(() => {
    try {
      const raw = sessionStorage.getItem(PENDING_PAYU_STORAGE_KEY);
      if (raw) {
        sessionStorage.removeItem(PENDING_PAYU_STORAGE_KEY);
        return JSON.parse(raw);
      }
    } catch {
      // Ignore storage errors
    }
    return {};
  });

  const [loading, setLoading] = useState(Boolean(txnid));
  const [txData, setTxData] = useState<PaymentStatusResponse | null>(null);

  useEffect(() => {
    let active = true;
    if (!txnid) {
      setLoading(false);
      return;
    }

    paymentApi
      .getPaymentStatus(txnid)
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          setTxData(res.data);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [txnid]);

  const effectiveServiceType = (txData?.serviceType || queryServiceType || cached.serviceType || '') as string;
  const effectiveBookingId = txData?.bookingId || queryBookingId || cached.bookingId || '';
  const effectivePaymentId = txData?.paymentId || queryPaymentId || txnid;
  const effectiveAmount = txData?.amount ?? cached.amountInINR;
  const isSuccess = txData ? txData.status === 'PAID' : queryStatus === 'success';
  const failureMessage =
    txData?.failureReason ||
    queryReason ||
    'The payment was cancelled or could not be completed. No confirmation charge was finalized.';

  const retryHref = SERVICE_RETRY_ROUTES[effectiveServiceType] || '/services';
  const serviceLabel =
    cached.serviceName ||
    (txData?.metadata?.description as string | undefined) ||
    SERVICE_LABELS[effectiveServiceType] ||
    'Healthcare Service';

  return (
    <div className="min-h-[72vh] flex items-center justify-center px-4 py-10 bg-[#F5F8FD]">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8">
        {loading ? (
          <div className="flex flex-col items-center text-center py-8">
            <Loader2 className="w-10 h-10 text-[#1769E0] animate-spin mb-4" />
            <h1 className="text-lg font-bold text-slate-900">Verifying Payment Status...</h1>
            <p className="text-sm text-slate-500 mt-1">
              Confirming transaction details with MediQuee servers.
            </p>
          </div>
        ) : isSuccess ? (
          <div>
            <div className="flex flex-col items-center text-center">
              <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Payment Successful
              </span>
              <h1 className="text-2xl font-bold text-slate-900 mt-3">Booking Confirmed</h1>
              <p className="text-sm text-slate-600 mt-1.5">
                Thank you{cached.patientName ? `, ${cached.patientName}` : ''}. Your payment has been verified and your booking is now confirmed.
              </p>
            </div>

            <div className="mt-6 rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500">Service</span>
                <span className="font-semibold text-slate-900 text-right">{serviceLabel}</span>
              </div>
              {effectiveAmount !== undefined && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500">Amount Paid</span>
                  <span className="font-bold text-[#1769E0]">₹{Number(effectiveAmount).toFixed(2)}</span>
                </div>
              )}
              {effectiveBookingId && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500">Booking ID</span>
                  <span className="font-mono text-xs text-slate-800">{effectiveBookingId}</span>
                </div>
              )}
              {effectivePaymentId && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500">Transaction Ref</span>
                  <span className="font-mono text-xs text-slate-800">{effectivePaymentId}</span>
                </div>
              )}
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link
                to="/bookings"
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#1769E0] text-white font-semibold text-sm hover:bg-blue-700 transition-colors"
              >
                <CalendarCheck className="w-4 h-4" />
                View My Bookings
              </Link>
              <Link
                to="/"
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-100 text-slate-800 font-semibold text-sm hover:bg-slate-200 transition-colors"
              >
                <Home className="w-4 h-4" />
                Back to Home
              </Link>
            </div>
          </div>
        ) : (
          <div>
            <div className="flex flex-col items-center text-center">
              <div className="w-14 h-14 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
                <XCircle className="w-8 h-8" />
              </div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                Payment Not Completed
              </span>
              <h1 className="text-2xl font-bold text-slate-900 mt-3">Payment Failed or Cancelled</h1>
              <p className="text-sm text-slate-600 mt-1.5">{failureMessage}</p>
            </div>

            {(txnid || effectiveBookingId) && (
              <div className="mt-6 rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2 font-semibold text-slate-800">
                  <Receipt className="w-4 h-4 text-slate-500" />
                  Reference Details
                </div>
                {txnid && (
                  <div className="flex justify-between gap-4">
                    <span>Transaction Ref</span>
                    <span className="font-mono text-slate-800">{txnid}</span>
                  </div>
                )}
                <p className="text-slate-500 pt-1">
                  Any unpaid pending slot has been released automatically so you can book again anytime.
                </p>
              </div>
            )}

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link
                to={retryHref}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#1769E0] text-white font-semibold text-sm hover:bg-blue-700 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                Try Booking Again
              </Link>
              <Link
                to="/"
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-100 text-slate-800 font-semibold text-sm hover:bg-slate-200 transition-colors"
              >
                <Home className="w-4 h-4" />
                Back to Home
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
