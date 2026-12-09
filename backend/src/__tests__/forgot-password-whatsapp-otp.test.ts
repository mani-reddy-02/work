import assert from 'node:assert';
import express from 'express';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import authRouter from '../modules/auth/auth.routes';
import { updateHospitalProfile } from '../modules/hospital-profile/hospital-profile.controller';
import { prisma } from '../config/prisma';
import { WhatsAppClient } from '../modules/whatsapp/whatsapp.client';
import { AuditLogger } from '../utils/auditLogger';

async function makeJsonRequest(
  baseUrl: string,
  path: string,
  body: Record<string, any>,
  method: 'POST' | 'PUT' = 'POST'
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const url = new URL(path, baseUrl);
    const req = http.request(
      url,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 500, body: data ? JSON.parse(data) : {} });
          } catch {
            resolve({ status: res.statusCode || 500, body: data });
          }
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('Running Forgot Password WhatsApp OTP & Hospital Phone Sync Tests...');

  const origUserFindFirst = prisma.user.findFirst;
  const origUserUpdate = prisma.user.update;
  const origHospFindFirst = prisma.hospital.findFirst;
  const origHospFindUnique = prisma.hospital.findUnique;
  const origHospUpdate = prisma.hospital.update;
  const origOtpFindFirst = prisma.whatsAppOtp.findFirst;
  const origOtpUpdateMany = prisma.whatsAppOtp.updateMany;
  const origOtpCreate = prisma.whatsAppOtp.create;
  const origOtpUpdate = prisma.whatsAppOtp.update;
  const origSendTemplate = WhatsAppClient.sendTemplateMessage;
  const origAuditLog = AuditLogger.log;

  const mockHospitals = [
    {
      id: 'hosp-sm-1',
      name: 'SM HOSPITAL',
      contactPhone: '8309188159',
      contactEmail: 'gorkalsreenu10@gmail.com',
      businessType: 'HOSPITAL',
      facilityType: 'General',
      registrationNumber: 'REG-SM-1',
      establishedYear: '2020',
      addressLine1: 'Plot 42',
      addressLine2: null,
      area: 'Health City',
      city: 'Tirupati',
      state: 'Andhra Pradesh',
      country: 'India',
      pincode: '517501',
      latitude: 13.6288,
      longitude: 79.4192,
      services: ['Emergency'],
      verificationStatus: 'APPROVED',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-12-08T10:00:00Z'),
      verifications: [],
      labs: [],
      _count: { departments: 12, users: 30, opBookings: 71 },
    },
  ];

  const mockUsers: any[] = [
    {
      id: 'user-doc-1',
      email: 'Dr.Ravi@Hospital.com',
      phone: '9876543210',
      role: 'DOCTOR',
      active: true,
      hospitalId: 'hosp-sm-1',
      passwordHash: await bcrypt.hash('OldPass123', 10),
      createdAt: new Date('2026-01-02T00:00:00Z'),
      updatedAt: new Date('2026-01-02T00:00:00Z'),
    },
    {
      id: 'user-patient-shared-1',
      email: 'gorkalsreenu1@gmail.com',
      phone: '8309188159', // Patient account sharing the hospital contact phone
      role: 'PATIENT',
      active: true,
      hospitalId: null,
      passwordHash: await bcrypt.hash('PatientOldPass123', 10),
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    },
    {
      id: 'user-sm-admin-1',
      email: 'gorkalsreenu10@gmail.com',
      phone: '7656765235', // Old number before Hospital Info phone change
      role: 'HOSPITAL_ADMIN',
      active: true,
      hospitalId: 'hosp-sm-1',
      passwordHash: await bcrypt.hash('AdminOldPass123', 10),
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    },
    {
      id: 'user-inactive-1',
      email: 'inactive@hospital.com',
      phone: '9123456789',
      role: 'HOSPITAL_ADMIN',
      active: false,
      hospitalId: null,
      passwordHash: await bcrypt.hash('OldPass123', 10),
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    },
    {
      id: 'user-nurse-1',
      email: 'nurse@hospital.com',
      phone: '9777700001',
      role: 'NURSE',
      active: true,
      hospitalId: 'hosp-sm-1',
      passwordHash: await bcrypt.hash('NurseOld123', 10),
      createdAt: new Date('2026-01-03T00:00:00Z'),
      updatedAt: new Date('2026-01-03T00:00:00Z'),
    },
    {
      id: 'user-recp-1',
      email: 'receptionist@hospital.com',
      phone: '9777700002',
      role: 'RECEPTIONIST',
      active: true,
      hospitalId: 'hosp-sm-1',
      passwordHash: await bcrypt.hash('RecpOld123', 10),
      createdAt: new Date('2026-01-03T00:00:00Z'),
      updatedAt: new Date('2026-01-03T00:00:00Z'),
    },
    {
      id: 'user-lab-1',
      email: 'lab@hospital.com',
      phone: '9777700003',
      role: 'LAB_ADMIN',
      active: true,
      hospitalId: 'hosp-sm-1',
      passwordHash: await bcrypt.hash('LabOld123', 10),
      createdAt: new Date('2026-01-03T00:00:00Z'),
      updatedAt: new Date('2026-01-03T00:00:00Z'),
    },
  ];

  const otpStore: any[] = [];
  const sentMessages: Array<{ recipientPhone: string; otpCode: string }> = [];
  const auditEvents: any[] = [];

  (AuditLogger as any).log = (event: any) => {
    auditEvents.push(event);
  };

  (WhatsAppClient as any).sendTemplateMessage = async (params: any) => {
    const bodyComp = params.components?.find((c: any) => c.type === 'body');
    const textJoined = (bodyComp?.parameters || []).map((p: any) => p.text || '').join(' ');
    const match = textJoined.match(/(\d{6})/);
    if (!match) {
      throw new Error(`Expected 6-digit OTP in WhatsApp template parameters, got: ${textJoined}`);
    }
    sentMessages.push({
      recipientPhone: params.recipientPhone,
      otpCode: match[1],
    });
    return { success: true, configured: true, providerMessageId: 'wamid.test.123' };
  };

  const attachHospital = (u: any) => {
    const h = mockHospitals.find((hosp) => hosp.id === u.hospitalId) || null;
    return { ...u, hospital: h };
  };

  (prisma.user as any).findFirst = async ({ where, include, orderBy }: any) => {
    const candidates = mockUsers.filter((u) => {
      if (where?.id?.not && u.id === where.id.not) return false;
      if (where?.hospitalId && u.hospitalId !== where.hospitalId) return false;
      if (where?.active !== undefined && u.active !== where.active) return false;
      if (where?.role) {
        if (typeof where.role === 'string' && u.role !== where.role) return false;
        if (where.role.in && !where.role.in.includes(u.role)) return false;
      }
      if (where?.OR) {
        return where.OR.some((c: any) => {
          if (c.email) {
            if (typeof c.email === 'string') return u.email === c.email;
            if (c.email.equals && c.email.mode === 'insensitive') {
              return u.email?.toLowerCase() === c.email.equals.toLowerCase();
            }
          }
          if (c.phone) return u.phone === c.phone;
          return false;
        });
      }
      return true;
    });
    if (orderBy?.createdAt === 'asc') {
      candidates.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    }
    const found = candidates[0] || null;
    if (!found) return null;
    return include?.hospital ? attachHospital(found) : found;
  };

  (prisma.user as any).update = async ({ where, data }: any) => {
    const user = mockUsers.find((u) => u.id === where.id);
    if (!user) throw new Error('User not found');
    Object.assign(user, data, { updatedAt: new Date() });
    return user;
  };

  (prisma.hospital as any).findFirst = async ({ where }: any) => {
    const conds: any[] = where?.OR || [];
    return (
      mockHospitals.find((h) =>
        conds.some((c) => {
          if (c.contactEmail?.equals && c.contactEmail?.mode === 'insensitive') {
            return h.contactEmail?.toLowerCase() === c.contactEmail.equals.toLowerCase();
          }
          if (c.contactPhone) return h.contactPhone === c.contactPhone;
          return false;
        })
      ) || null
    );
  };

  (prisma.hospital as any).findUnique = async ({ where }: any) => {
    return mockHospitals.find((h) => h.id === where.id) || null;
  };

  (prisma.hospital as any).update = async ({ where, data }: any) => {
    const hosp = mockHospitals.find((h) => h.id === where.id);
    if (!hosp) throw new Error('Hospital not found');
    Object.assign(hosp, data, { updatedAt: new Date() });
    return hosp;
  };

  (prisma.whatsAppOtp as any).findFirst = async ({ where, orderBy }: any) => {
    let matches = otpStore.filter((row) => {
      if (where.phone !== undefined && row.phone !== where.phone) return false;
      if (where.verified !== undefined && row.verified !== where.verified) return false;
      if (where.createdAt?.gt && !(row.createdAt > where.createdAt.gt)) return false;
      if (where.expiresAt?.not && row.expiresAt.getTime() === where.expiresAt.not.getTime()) return false;
      return true;
    });
    if (orderBy?.createdAt === 'desc') {
      matches = matches.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    return matches[0] || null;
  };

  (prisma.whatsAppOtp as any).updateMany = async ({ where, data }: any) => {
    let count = 0;
    for (const row of otpStore) {
      if (where.phone !== undefined && row.phone !== where.phone) continue;
      if (where.verified !== undefined && row.verified !== where.verified) continue;
      Object.assign(row, data);
      count++;
    }
    return { count };
  };

  (prisma.whatsAppOtp as any).create = async ({ data }: any) => {
    const row = {
      id: `otp-${otpStore.length + 1}`,
      createdAt: new Date(),
      ...data,
    };
    otpStore.push(row);
    return row;
  };

  (prisma.whatsAppOtp as any).update = async ({ where, data }: any) => {
    const row = otpStore.find((r) => r.id === where.id);
    if (!row) throw new Error('OTP row not found');
    if (data.attempts?.increment) {
      row.attempts = (row.attempts || 0) + data.attempts.increment;
    } else {
      Object.assign(row, data);
    }
    return row;
  };

  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', authRouter);
  app.put('/api/v1/hospital/profile', (req: any, res, next) => {
    req.user = { id: 'user-sm-admin-1', role: 'HOSPITAL_ADMIN', hospitalId: 'hosp-sm-1' };
    return updateHospitalProfile(req, res, next);
  });

  const server = app.listen(0);
  const { port } = server.address() as any;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Mismatched role returns 404 without leaking or dispatching OTP
    const wrongRoleRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/send-otp', {
      identifier: 'dr.ravi@hospital.com',
      role: 'admin',
    });
    assert.strictEqual(wrongRoleRes.status, 404, 'Role mismatch should return 404');
    assert.strictEqual(sentMessages.length, 0, 'Role mismatch must not dispatch WhatsApp OTP');

    // 2. Inactive user must be rejected without dispatching OTP
    const inactiveRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/send-otp', {
      identifier: '9123456789',
      role: 'admin',
    });
    assert.strictEqual(inactiveRes.status, 400, 'Inactive account should return 400');
    assert.strictEqual(sentMessages.length, 0, 'Inactive account must not dispatch WhatsApp OTP');

    // 3. Valid case-insensitive email + matching Doctor role dispatches WhatsApp OTP
    const sendRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/send-otp', {
      identifier: 'dr.ravi@hospital.com',
      role: 'doctor',
    });
    assert.strictEqual(sendRes.status, 200, `Expected 200, got ${sendRes.status}: ${JSON.stringify(sendRes.body)}`);
    assert.strictEqual(sendRes.body.data.maskedPhone, '+91 ******3210');
    assert.strictEqual(sentMessages[0].recipientPhone, '919876543210');

    const dispatchedOtp = sentMessages[0].otpCode;
    const phone = sendRes.body.data.phone;

    // 4. Wrong OTP fails verification, real OTP succeeds
    const badVerify = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/verify-otp', {
      phone,
      code: '000000',
    });
    assert.strictEqual(badVerify.status, 400);

    const goodVerify = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/verify-otp', {
      phone,
      code: dispatchedOtp,
    });
    assert.strictEqual(goodVerify.status, 200);
    assert.strictEqual(goodVerify.body.data.verified, true);

    // 5. Reset password updates hash, logs event, and consumes OTP
    const resetRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/reset', {
      phone,
      otp: dispatchedOtp,
      newPassword: 'NewSecurePassword99',
    });
    assert.strictEqual(resetRes.status, 200);
    assert.strictEqual(await bcrypt.compare('NewSecurePassword99', mockUsers[0].passwordHash), true);
    assert.ok(auditEvents.some((e) => e.action === 'AUTH_PASSWORD_RESET' && e.targetId === 'user-doc-1'));

    const reuseRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/reset', {
      phone,
      otp: dispatchedOtp,
      newPassword: 'AnotherPassword123',
    });
    assert.strictEqual(reuseRes.status, 400);

    // 6. SM Hospital scenario: hospital.contactPhone=8309188159 is ALSO owned by a PATIENT account
    const smEmailOtpRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/send-otp', {
      identifier: 'gorkalsreenu10@gmail.com',
      role: 'admin',
    });
    assert.strictEqual(smEmailOtpRes.status, 200, `SM Hospital email lookup failed: ${JSON.stringify(smEmailOtpRes.body)}`);
    assert.strictEqual(smEmailOtpRes.body.data.maskedPhone, '+91 ******8159', 'OTP must go to new hospital mobile 8309188159');
    assert.strictEqual(sentMessages[1].recipientPhone, '918309188159');

    // Cross-account OTP ownership guard: verified OTP on 8309188159 must NOT reset Doctor (9876543210)
    const smOtp = sentMessages[1].otpCode;
    const smVerify = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/verify-otp', {
      phone: smEmailOtpRes.body.data.phone,
      code: smOtp,
    });
    assert.strictEqual(smVerify.status, 200);

    const hijackAttempt = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/reset', {
      phone: smEmailOtpRes.body.data.phone,
      otp: smOtp,
      newPassword: 'HijackPassword123',
      identifier: 'dr.ravi@hospital.com',
      role: 'doctor',
    });
    assert.strictEqual(hijackAttempt.status, 400, 'Verified OTP phone must match target account');

    // Reset via OTP received on new hospital mobile 8309188159 must update HOSPITAL_ADMIN (not PATIENT)
    const smReset = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/reset', {
      phone: smEmailOtpRes.body.data.phone,
      otp: smOtp,
      newPassword: 'SmHospitalNewPass1',
      identifier: 'gorkalsreenu10@gmail.com',
      role: 'admin',
    });
    assert.strictEqual(smReset.status, 200, `SM Hospital reset failed: ${JSON.stringify(smReset.body)}`);
    const smAdmin = mockUsers.find((u) => u.id === 'user-sm-admin-1')!;
    const sharedPatient = mockUsers.find((u) => u.id === 'user-patient-shared-1')!;
    assert.strictEqual(await bcrypt.compare('SmHospitalNewPass1', smAdmin.passwordHash), true, 'HOSPITAL_ADMIN password must be updated');
    assert.strictEqual(await bcrypt.compare('PatientOldPass123', sharedPatient.passwordHash), true, 'PATIENT password sharing phone 8309188159 must NOT be overwritten');

    // 7. Entering hospital phone 8309188159 directly with role=admin resolves HOSPITAL_ADMIN (not PATIENT)
    // Bypass 60s resend cooldown in test store
    otpStore[otpStore.length - 1].lastResentAt = new Date(Date.now() - 61_000);
    const bySharedPhoneRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/send-otp', {
      identifier: '8309188159',
      role: 'admin',
    });
    assert.strictEqual(bySharedPhoneRes.status, 200, `Hospital lookup by shared phone failed: ${JSON.stringify(bySharedPhoneRes.body)}`);
    assert.strictEqual(bySharedPhoneRes.body.data.maskedPhone, '+91 ******8159');

    // 8. PUT /api/v1/hospital/profile updates non-conflicting phone & syncs HOSPITAL_ADMIN user.phone
    const profileUpdateRes = await makeJsonRequest(
      baseUrl,
      '/api/v1/hospital/profile',
      { contactPhone: '8888777766' },
      'PUT'
    );
    assert.strictEqual(profileUpdateRes.status, 200);
    assert.strictEqual(smAdmin.phone, '8888777766', 'PUT /api/v1/hospital/profile must sync facility admin User.phone');

    const byNewPhoneRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/send-otp', {
      identifier: '8888777766',
      role: 'admin',
    });
    assert.strictEqual(byNewPhoneRes.status, 200);
    assert.strictEqual(byNewPhoneRes.body.data.maskedPhone, '+91 ******7766');
    assert.strictEqual(sentMessages[3].recipientPhone, '918888777766');

    // 9. Verify Nurse, Receptionist, and Lab roles can change/reset password via WhatsApp OTP
    for (const [idx, caseRole, email, expectedRecip] of [
      [0, 'nurse', 'nurse@hospital.com', '919777700001'],
      [1, 'receptionist', 'receptionist@hospital.com', '919777700002'],
      [2, 'lab', 'lab@hospital.com', '919777700003'],
    ] as const) {
      const sRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/send-otp', {
        identifier: email,
        role: caseRole,
      });
      assert.strictEqual(sRes.status, 200, `${caseRole} send-otp failed: ${JSON.stringify(sRes.body)}`);
      const lastMsg = sentMessages[sentMessages.length - 1];
      assert.strictEqual(lastMsg.recipientPhone, expectedRecip);

      const vRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/verify-otp', {
        phone: sRes.body.data.phone,
        code: lastMsg.otpCode,
      });
      assert.strictEqual(vRes.status, 200);

      const nextPass = `RolePass_${idx}_2026`;
      const rRes = await makeJsonRequest(baseUrl, '/api/v1/auth/forgot-password/reset', {
        phone: sRes.body.data.phone,
        otp: lastMsg.otpCode,
        newPassword: nextPass,
        identifier: email,
        role: caseRole,
      });
      assert.strictEqual(rRes.status, 200, `${caseRole} reset failed: ${JSON.stringify(rRes.body)}`);
      const u = mockUsers.find((usr) => usr.email === email)!;
      assert.strictEqual(await bcrypt.compare(nextPass, u.passwordHash), true);
    }

    console.log('ALL FORGOT PASSWORD WHATSAPP OTP & HOSPITAL PHONE SYNC TESTS PASSED! ✔');
  } finally {
    server.close();
    (prisma.user as any).findFirst = origUserFindFirst;
    (prisma.user as any).update = origUserUpdate;
    (prisma.hospital as any).findFirst = origHospFindFirst;
    (prisma.hospital as any).findUnique = origHospFindUnique;
    (prisma.hospital as any).update = origHospUpdate;
    (prisma.whatsAppOtp as any).findFirst = origOtpFindFirst;
    (prisma.whatsAppOtp as any).updateMany = origOtpUpdateMany;
    (prisma.whatsAppOtp as any).create = origOtpCreate;
    (prisma.whatsAppOtp as any).update = origOtpUpdate;
    (WhatsAppClient as any).sendTemplateMessage = origSendTemplate;
    (AuditLogger as any).log = origAuditLog;
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
