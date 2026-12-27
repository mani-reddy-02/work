import assert from 'node:assert';
import { prisma } from '../config/prisma';
import { PaymentsService, ServiceType } from '../modules/payments/payments.service';
import {
  buildInitialBookingFinancials,
  formatPaymentMethodLabel,
  isPayAtHospitalMethod,
  normalizePaymentMethod,
} from '../utils/paymentMode';

async function runTests() {
  console.log('Running Pay at Hospital tests across all 5 service types...');

  // 1. Payment mode normalization & financial calculation checks
  assert.strictEqual(isPayAtHospitalMethod('PAY_AT_HOSPITAL'), true);
  assert.strictEqual(isPayAtHospitalMethod('cash'), true);
  assert.strictEqual(isPayAtHospitalMethod('PAY_AT_LAB'), true);
  assert.strictEqual(isPayAtHospitalMethod('ONLINE'), false);
  assert.strictEqual(normalizePaymentMethod('COD'), 'PAY_AT_HOSPITAL');
  assert.strictEqual(normalizePaymentMethod('payu'), 'PAYU');

  const payAtHospFinancials = buildInitialBookingFinancials({
    grossAmount: 500,
    hospitalSharePct: 80,
    rawPaymentMethod: 'PAY_AT_HOSPITAL',
  });
  assert.deepStrictEqual(payAtHospFinancials, {
    isPayAtHospital: true,
    isImmediateConfirm: true,
    paymentMethod: 'PAY_AT_HOSPITAL',
    paymentStatus: 'PENDING',
    payoutEligible: false,
    hospitalSharePercentage: 100,
    mediqueeCommissionPercentage: 0,
    hospitalAmount: 0,
    mediqueeAmount: 0,
  });

  const onlineFinancials = buildInitialBookingFinancials({
    grossAmount: 500,
    hospitalSharePct: 80,
    rawPaymentMethod: 'ONLINE',
  });
  assert.deepStrictEqual(onlineFinancials, {
    isPayAtHospital: false,
    isImmediateConfirm: false,
    paymentMethod: 'ONLINE',
    paymentStatus: 'PENDING',
    payoutEligible: true,
    hospitalSharePercentage: 80,
    mediqueeCommissionPercentage: 20,
    hospitalAmount: 400,
    mediqueeAmount: 100,
  });

  const freeFinancials = buildInitialBookingFinancials({
    grossAmount: 0,
    hospitalSharePct: 80,
    rawPaymentMethod: 'ONLINE',
  });
  assert.strictEqual(freeFinancials.isImmediateConfirm, true);
  assert.strictEqual(freeFinancials.paymentStatus, 'PAID');
  assert.strictEqual(freeFinancials.payoutEligible, false);

  assert.strictEqual(formatPaymentMethodLabel('PAY_AT_HOSPITAL', 'PENDING'), 'Pay at Hospital');
  assert.strictEqual(formatPaymentMethodLabel('PAY_AT_HOSPITAL', 'PAID'), 'Paid at Hospital');

  // 2. PaymentsService guards & collection workflow across all 5 service types
  const origOpFind = prisma.oPBooking.findUnique;
  const origOpUpdate = prisma.oPBooking.update;
  const origLabFind = prisma.labBooking.findUnique;
  const origLabUpdate = prisma.labBooking.update;
  const origNursingFind = prisma.homeNursingBooking.findUnique;
  const origNursingUpdate = prisma.homeNursingBooking.update;

  try {
    // Mock Pay at Hospital OP booking -> online checkout must be blocked
    (prisma.oPBooking as any).findUnique = async () => ({
      id: 'op-1',
      hospitalId: 'hosp-1',
      patientId: 'user-1',
      status: 'WAITING',
      paymentStatus: 'PENDING',
      paymentMethod: 'PAY_AT_HOSPITAL',
    });

    await assert.rejects(
      () => PaymentsService.assertBookingPayableOnline('OP_BOOKING', 'op-1'),
      /Pay at Hospital/
    );

    // Patient must NOT be able to mark Pay at Hospital payment as collected
    await assert.rejects(
      () =>
        PaymentsService.markPayAtHospitalCollected({
          serviceType: 'OP_BOOKING',
          bookingId: 'op-1',
          actor: { id: 'user-1', role: 'PATIENT', hospitalId: null },
        }),
      /Forbidden/
    );

    // Different hospital staff must NOT be able to collect payment
    await assert.rejects(
      () =>
        PaymentsService.markPayAtHospitalCollected({
          serviceType: 'OP_BOOKING',
          bookingId: 'op-1',
          actor: { id: 'staff-2', role: 'RECEPTIONIST', hospitalId: 'hosp-OTHER' },
        }),
      /another hospital/
    );

    // Same hospital staff across all 5 service types marks payment PAID with payoutEligible=false
    const updatedPayloads: Array<{ serviceType: ServiceType; data: any }> = [];

    (prisma.oPBooking as any).update = async (args: any) => {
      updatedPayloads.push({ serviceType: 'OP_BOOKING', data: args.data });
      return { id: args.where.id, status: 'WAITING', ...args.data, fee: 500 };
    };
    (prisma.labBooking as any).findUnique = async (args: any) => ({
      id: args.where.id,
      hospitalId: 'hosp-1',
      patientId: 'user-1',
      status: 'REQUESTED',
      paymentStatus: 'PENDING',
      paymentMethod: 'PAY_AT_HOSPITAL',
    });
    (prisma.labBooking as any).update = async (args: any) => {
      updatedPayloads.push({ serviceType: 'LAB_BOOKING', data: args.data });
      return { id: args.where.id, status: 'REQUESTED', ...args.data, totalAmount: 650 };
    };
    (prisma.homeNursingBooking as any).findUnique = async (args: any) => ({
      id: args.where.id,
      hospitalId: 'hosp-1',
      userId: 'user-1',
      status: 'CONFIRMED',
      paymentStatus: 'PENDING',
      paymentMethod: 'PAY_AT_HOSPITAL',
    });
    (prisma.homeNursingBooking as any).update = async (args: any) => {
      updatedPayloads.push({ serviceType: 'HOME_NURSING', data: args.data });
      return { id: args.where.id, status: 'CONFIRMED', ...args.data, totalAmount: 900 };
    };

    const allServices: ServiceType[] = [
      'OP_BOOKING',
      'VIDEO_CONSULTATION',
      'LAB_BOOKING',
      'HOME_SAMPLE',
      'HOME_NURSING',
    ];

    for (const svc of allServices) {
      const res = await PaymentsService.markPayAtHospitalCollected({
        serviceType: svc,
        bookingId: `bk-${svc}`,
        actor: { id: 'staff-1', role: 'HOSPITAL_ADMIN', hospitalId: 'hosp-1' },
      });
      assert.strictEqual(res.paymentStatus, 'PAID');
      assert.strictEqual(res.paymentMethod, 'PAY_AT_HOSPITAL');
      assert.strictEqual(res.payoutEligible, false);
    }

    assert.strictEqual(updatedPayloads.length, 5);
    console.log('All Pay at Hospital tests passed across all 5 service types.');
  } finally {
    (prisma.oPBooking as any).findUnique = origOpFind;
    (prisma.oPBooking as any).update = origOpUpdate;
    (prisma.labBooking as any).findUnique = origLabFind;
    (prisma.labBooking as any).update = origLabUpdate;
    (prisma.homeNursingBooking as any).findUnique = origNursingFind;
    (prisma.homeNursingBooking as any).update = origNursingUpdate;
  }
}

runTests().catch((err) => {
  console.error('Pay at Hospital test failed:', err);
  process.exit(1);
});
