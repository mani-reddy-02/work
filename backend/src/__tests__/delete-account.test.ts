import assert from 'node:assert';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import app from '../app';
import { prisma } from '../config/prisma';
import { env } from '../config/env';

async function runTests() {
  console.log('Running DELETE /api/v1/users/me account erasure tests...');
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  const suffix = Date.now();
  const testPhone = `9999${String(suffix).slice(-6)}`;
  const passwordHash = await bcrypt.hash('TestPass123!', 10);

  let patientId = '';
  let adminId = '';

  try {
    // 1. Unauthenticated request is rejected with 401
    const unauthRes = await fetch(`${baseUrl}/api/v1/users/me`, { method: 'DELETE' });
    assert.strictEqual(unauthRes.status, 401);

    // 2. Non-patient staff role is blocked from self-deletion with 403
    const staffUser = await prisma.user.create({
      data: {
        name: 'Staff Delete Guard',
        email: `staff-del-guard-${suffix}@mediquee.test`,
        passwordHash,
        role: Role.HOSPITAL_ADMIN,
        active: true,
      },
    });
    adminId = staffUser.id;
    const staffToken = jwt.sign({ userId: adminId }, env.JWT_SECRET, { expiresIn: '5m' });

    const staffDeleteRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    assert.strictEqual(staffDeleteRes.status, 403);

    // 3. Create disposable PATIENT + linked records and delete completely
    const patient = await prisma.user.create({
      data: {
        name: 'Disposable Test Patient',
        email: `del-patient-${suffix}@mediquee.test`,
        phone: testPhone,
        passwordHash,
        role: Role.PATIENT,
        active: true,
        address: JSON.stringify([{ id: 'addr-1', type: 'Home', street: 'Test St', city: 'Kurnool' }]),
      },
    });
    patientId = patient.id;
    const patientToken = jwt.sign({ userId: patientId }, env.JWT_SECRET, { expiresIn: '5m' });

    // Seed linked notification, report, OTP, WhatsApp log, payment transaction (+ OPBooking & vitals if doctor fixture available)
    await prisma.notification.create({
      data: { userId: patientId, title: 'Test Notif', message: 'Cleanup check', type: 'INFO' },
    });
    await prisma.patientReport.create({
      data: {
        userId: patientId,
        title: 'Lab Check',
        hospital: 'Test Hospital',
        date: '2026-12-12',
        fileUrl: 'https://example.test/r.pdf',
      },
    });
    const sampleDoctor = await prisma.user.findFirst({
      where: { role: Role.DOCTOR, hospitalId: { not: null }, departmentId: { not: null } },
      select: { id: true, hospitalId: true, departmentId: true },
    });
    if (sampleDoctor?.hospitalId && sampleDoctor?.departmentId) {
      const op = await prisma.oPBooking.create({
        data: {
          hospitalId: sampleDoctor.hospitalId,
          departmentId: sampleDoctor.departmentId,
          doctorId: sampleDoctor.id,
          patientId,
          patientName: patient.name,
          patientPhone: testPhone,
          appointmentDate: new Date(),
          timeSlot: '10:00 AM',
        },
      });
      await prisma.patientVitals.create({
        data: { bookingId: op.id, patientId, systolicBp: 120, diastolicBp: 80 },
      });
    }
    await prisma.whatsAppOtp.create({
      data: { phone: `91${testPhone}`, codeHash: 'hash', expiresAt: new Date(Date.now() + 60000) },
    });
    await prisma.whatsAppMessageLog.create({
      data: { messageType: 'OTP', recipient: `91${testPhone}`, deliveryStatus: 'SENT' },
    });
    await prisma.paymentTransaction.create({
      data: {
        orderId: `ord_del_${suffix}`,
        serviceType: 'OP_BOOKING',
        bookingId: `bk_del_${suffix}`,
        userId: patientId,
        amount: 100,
        amountInPaise: 10000,
      },
    });

    const delRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    assert.strictEqual(delRes.status, 200);
    const delJson = (await delRes.json()) as any;
    assert.strictEqual(delJson.success, true);

    // Assert zero remaining user records across tables
    assert.strictEqual(await prisma.user.findUnique({ where: { id: patientId } }), null);
    assert.strictEqual(await prisma.oPBooking.count({ where: { patientId } }), 0);
    assert.strictEqual(await prisma.notification.count({ where: { userId: patientId } }), 0);
    assert.strictEqual(await prisma.patientVitals.count({ where: { patientId } }), 0);
    assert.strictEqual(await prisma.patientReport.count({ where: { userId: patientId } }), 0);
    assert.strictEqual(await prisma.paymentTransaction.count({ where: { userId: patientId } }), 0);
    assert.strictEqual(await prisma.whatsAppOtp.count({ where: { phone: `91${testPhone}` } }), 0);
    assert.strictEqual(await prisma.whatsAppMessageLog.count({ where: { recipient: `91${testPhone}` } }), 0);

    // Token is also immediately unusable for subsequent /me calls
    const afterRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    assert.strictEqual(afterRes.status, 401);

    console.log('All DELETE /api/v1/users/me account erasure tests passed.');
  } finally {
    if (adminId) {
      await prisma.user.deleteMany({ where: { id: adminId } }).catch(() => {});
    }
    if (patientId) {
      await prisma.user.deleteMany({ where: { id: patientId } }).catch(() => {});
    }
    server.close();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('delete-account test failed:', err);
  process.exit(1);
});
