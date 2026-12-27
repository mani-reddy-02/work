import React from 'react';
import { Building2, CreditCard, CheckCircle2 } from 'lucide-react';
import type { CheckoutPaymentMethod } from '../lib/paymentDisplay';

interface PaymentMethodSelectorProps {
  value: CheckoutPaymentMethod;
  onChange: (method: CheckoutPaymentMethod) => void;
  amount?: number;
  disabled?: boolean;
  payAtHospitalLabel?: string;
  payAtHospitalDescription?: string;
}

export const PaymentMethodSelector: React.FC<PaymentMethodSelectorProps> = ({
  value,
  onChange,
  amount = 0,
  disabled = false,
  payAtHospitalLabel = 'Pay at Hospital',
  payAtHospitalDescription = 'Pay directly via Cash or UPI at the hospital counter or during your visit.',
}) => {
  if (amount <= 0) return null;

  return (
    <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Choose Payment Method
        </h3>
        <span className="text-[11px] font-extrabold text-slate-800">
          ₹{Math.round(amount).toLocaleString('en-IN')}
        </span>
      </div>

      <div role="radiogroup" aria-label="Payment method" className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          role="radio"
          aria-checked={value === 'ONLINE'}
          disabled={disabled}
          onClick={() => onChange('ONLINE')}
          className={`text-left p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 cursor-pointer disabled:opacity-60 ${
            value === 'ONLINE'
              ? 'border-blue-600 bg-blue-50/70 shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              value === 'ONLINE' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <CreditCard className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900">Pay Online</span>
              {value === 'ONLINE' && <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
              UPI, Credit/Debit Card, NetBanking &amp; Wallets
            </p>
          </div>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={value === 'PAY_AT_HOSPITAL'}
          disabled={disabled}
          onClick={() => onChange('PAY_AT_HOSPITAL')}
          className={`text-left p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 cursor-pointer disabled:opacity-60 ${
            value === 'PAY_AT_HOSPITAL'
              ? 'border-emerald-600 bg-emerald-50/70 shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              value === 'PAY_AT_HOSPITAL' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Building2 className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900">{payAtHospitalLabel}</span>
              {value === 'PAY_AT_HOSPITAL' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
              {payAtHospitalDescription}
            </p>
          </div>
        </button>
      </div>
    </div>
  );
};

export default PaymentMethodSelector;
