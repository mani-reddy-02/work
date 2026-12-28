import assert from 'node:assert';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { authenticate } from '../middleware/auth';
import laboratoriesRouter from '../modules/laboratories/laboratories.routes';
import labBookingsRouter from '../modules/laboratories/lab-bookings.routes';
import appointmentsRouter from '../modules/appointments/appointments.routes';
import { PaymentsService } from '../modules/payments/payments.service';
import { updateMe } from '../modules/users/users.controller';

async function run() {
  console.log('🛡️ Running Phase 1 Security Remediation Tests...');

  const secret = env.JWT_SECRET;
  const patientToken = jwt.sign({ userId: 'pat-1' }, secret);
  const doctorToken = jwt.sign({ userId: 'doc-1' }, secret);
  const hospAAdminToken = jwt.sign({ userId: 'admin-a' }, secret);
  const pendingAdminToken = jwt.sign({ userId: 'pending-admin' }, secret);

  // Stubs (restored in finally)
  const origUserFind = prisma.user.findUnique;
  const origTxFind = prisma.paymentTransaction.findUnique;
  const origTxUpdateMany = prisma.paymentTransaction.updateMany;
  const origOpFind = prisma.oPBooking.findUnique;
  const origLabBookingFind = prisma.labBooking.findUnique;
  const origFetch = global.fetch;

  let txState: any = null;
  (prisma.user as any).findUnique = async ({ where }: any) => {
    const map: Record<string, any> = {
      'pat-1': { id: 'pat-1', role: 'PATIENT', active: true, hospitalId: null, hospital: null, phone: '9000000001', licenseDocumentUrl: null },
      'doc-1': { id: 'doc-1', role: 'DOCTOR', active: true, hospitalId: 'hosp-a', hospital: { verificationStatus: 'APPROVED' } },
      'admin-a': { id: 'admin-a', role: 'HOSPITAL_ADMIN', active: true, hospitalId: 'hosp-a', hospital: { verificationStatus: 'APPROVED' } },
      'pending-admin': { id: 'pending-admin', role: 'HOSPITAL_ADMIN', active: true, hospitalId: 'hosp-p', hospital: { verificationStatus: 'PENDING' } },
    };
    return map[where.id] || null;
  };
  (prisma.paymentTransaction as any).findUnique = async () => txState;
  (prisma.paymentTransaction as any).updateMany = async () => ({ count: 1 });
  (prisma.oPBooking as any).findUnique = async () => ({
    id: 'op-1',
    patientId: 'pat-1',
    hospitalId: 'hosp-a',
    paymentMethod: 'RAZORPAY_CHECKOUT',
    status: 'CONFIRMED',
    paymentStatus: 'PENDING',
  });
  (prisma.labBooking as any).findUnique = async () => ({
    id: 'lab-b1',
    patientId: 'pat-1',
    hospitalId: 'hosp-a',
    reportUrl: '/uploads/reports/own.pdf',
    status: 'REQUESTED',
  });

  const app = express();
  app.use(express.json());
  app.use('/api/v1/laboratories', laboratoriesRouter);
  app.use('/api/v1/lab-bookings', labBookingsRouter);
  app.use('/api/v1/appointments', appointmentsRouter);
  app.get('/api/v1/appointments/my-check', authenticate, (_req, res) => res.json({ ok: true }));
  app.put('/api/v1/users/me', authenticate, updateMe);

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => server.once('listening', () => r()));
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. CRIT-01: Payment replay / cross-booking binding
    txState = {
      orderId: 'order_1',
      paymentId: 'pay_1',
      bookingId: 'op-other',
      serviceType: 'OP_BOOKING',
      userId: 'pat-1',
      status: 'CREATED',
      amount: 100,
    };
    await assert.rejects(
      () => PaymentsService.verifyPayment({
        orderId: 'order_1',
        paymentId: 'pay_1',
        signature: 'dummy',
        serviceType: 'OP_BOOKING',
        bookingId: 'op-1',
        userId: 'pat-1',
        userRole: 'PATIENT',
      }),
      /does not match the specified booking/i
    );

    // Already PAID with different paymentId -> 409
    txState = { ...txState, bookingId: 'op-1', status: 'PAID', paymentId: 'pay_original' };
    await assert.rejects(
      () => PaymentsService.verifyPayment({
        orderId: 'order_1',
        paymentId: 'pay_replay',
        signature: 'dummy',
        serviceType: 'OP_BOOKING',
        bookingId: 'op-1',
        userId: 'pat-1',
        userRole: 'PATIENT',
      }),
      /different payment reference/i
    );

    // 2. CRIT-02: /laboratories requireRole enforcement
    const patUpload = await fetch(`${base}/api/v1/laboratories/upload-license`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patientToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.strictEqual(patUpload.status, 403, 'PATIENT must be blocked from uploading licenses');

    const docCreateLab = await fetch(`${base}/api/v1/laboratories`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${doctorToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.strictEqual(docCreateLab.status, 403, 'DOCTOR must be blocked from creating laboratories');

    const docEditProfile = await fetch(`${base}/api/v1/laboratories/me/profile`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${doctorToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ labName: 'Hijacked' }),
    });
    assert.strictEqual(docEditProfile.status, 403, 'DOCTOR must be blocked from updating hospital/lab profile');

    // 3. CRIT-04: Foreign private licenseDocumentUrl rejected on updateMe
    const oracleRes = await fetch(`${base}/api/v1/users/me`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${hospAAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ licenseDocumentUrl: '/uploads/licenses/victim-doc.pdf' }),
    });
    assert.strictEqual(oracleRes.status, 400, 'Foreign private document path must be rejected');

    // 4. CRIT-05: sync-passwords-file.ts disabled & contains no hardcoded weak password list
    const syncSrc = fs.readFileSync(path.resolve(__dirname, '../../scripts/sync-passwords-file.ts'), 'utf8');
    assert.ok(syncSrc.includes('process.exit(1)'), 'sync-passwords-file.ts must fail closed');
    assert.ok(!syncSrc.includes('Admin@123456') && !syncSrc.includes("hash('123456'"), 'Must not contain hardcoded weak passwords');

    // 5. HIGH-02: createLabBooking rejects cross-hospital staff override
    const crossLabBooking = await fetch(`${base}/api/v1/lab-bookings`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${hospAAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ hospitalId: 'hosp-b', items: ['t1'] }),
    });
    assert.strictEqual(crossLabBooking.status, 403, 'Staff must not create lab booking for another hospital');

    // 6. HIGH-04: PayU webhook without hash fails closed on failed status when S2S verify fails
    global.fetch = (async () => new Response(JSON.stringify({ status: 0, msg: 'not found' }), { status: 200 })) as any;
    await assert.rejects(
      () => PaymentsService.processPayuWebhook({ txnid: 'tx_1', status: 'failed' }),
      /verification failed|not configured|mismatch|Transaction not found/i
    );
    global.fetch = origFetch;

    // 7. HIGH-05: Pending-hospital restriction NOT bypassed by ?_=/users/me
    const bypassRes = await fetch(`${base}/api/v1/appointments/my-check?_=/users/me`, {
      headers: { Authorization: `Bearer ${pendingAdminToken}` },
    });
    assert.strictEqual(bypassRes.status, 403, 'Query string ?_=/users/me must NOT bypass pending hospital gate');

    // 8. HIGH-06: RBAC on /lab-bookings/hospital, /appointments/:id/vitals, and markPayAtHospitalCollected
    const docDash = await fetch(`${base}/api/v1/lab-bookings/hospital`, {
      headers: { Authorization: `Bearer ${doctorToken}` },
    });
    assert.strictEqual(docDash.status, 403, 'DOCTOR must be blocked from /lab-bookings/hospital');

    const patVitals = await fetch(`${base}/api/v1/appointments/op-1/vitals`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${patientToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ systolicBp: 120 }),
    });
    assert.strictEqual(patVitals.status, 403, 'PATIENT must be blocked from updating vitals');

    await assert.rejects(
      () => PaymentsService.markPayAtHospitalCollected({
        serviceType: 'OP_BOOKING',
        bookingId: 'op-1',
        actor: { id: 'admin-a', role: 'HOSPITAL_ADMIN', hospitalId: 'hosp-a' },
      }),
      /Pay at Hospital/i
    );

    // 9. HIGH-01: Verify forgotPasswordSendOtp source no longer exposes unmasked phone
    const authSrc = fs.readFileSync(path.resolve(__dirname, '../modules/auth/auth.service.ts'), 'utf8');
    assert.ok(!authSrc.includes('phone: cleanTargetPhone'), 'forgotPasswordSendOtp must not return unmasked phone');

    // 10. CRIT-07: Verify apply-supabase-rls.ts covers all 3 missing tables and removes USING (true) clinical reads
    const rlsSrc = fs.readFileSync(path.resolve(__dirname, '../scripts/apply-supabase-rls.ts'), 'utf8');
    assert.ok(rlsSrc.includes("'payment_transactions'") && rlsSrc.includes("'payment_webhook_logs'") && rlsSrc.includes("'call_logs'"));
    assert.ok(!rlsSrc.includes('public_read_practitioners'), 'Must not expose anon SELECT on User');
    assert.ok(!rlsSrc.includes('authenticated_read_prescriptions'), 'Must not grant USING (true) on prescriptions');

    // Suppress unused import warning on crypto
    assert.ok(typeof crypto.randomUUID === 'function');

    console.log('✅ All 10 Phase 1 Security Remediation Tests Passed!');
  } finally {
    server.close();
    (prisma.user as any).findUnique = origUserFind;
    (prisma.paymentTransaction as any).findUnique = origTxFind;
    (prisma.paymentTransaction as any).updateMany = origTxUpdateMany;
    (prisma.oPBooking as any).findUnique = origOpFind;
    (prisma.labBooking as any).findUnique = origLabBookingFind;
    global.fetch = origFetch;
  }
}

run().catch((err) => {
  console.error('❌ Phase 1 security remediation test failed:', err);
  process.exit(1);
});
