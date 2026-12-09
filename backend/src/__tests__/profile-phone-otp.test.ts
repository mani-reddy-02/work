import assert from 'assert';
import crypto from 'crypto';
import { isSamePhoneNumber } from '../utils/phone';
import { updateMe } from '../modules/users/users.controller';
import { prisma } from '../config/prisma';
import { WhatsAppOtpService } from '../modules/whatsapp/whatsapp-otp.service';

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

async function runTests() {
  // 1. Phone normalization equivalence checks
  assert.strictEqual(isSamePhoneNumber('9100647296', '+91 9100647296'), true);
  assert.strictEqual(isSamePhoneNumber('919100647296', '9100647296'), true);
  assert.strictEqual(isSamePhoneNumber('9100647296', '9999988888'), false);
  assert.strictEqual(isSamePhoneNumber('9100647296', null), false);

  // Stub prisma.user & prisma.whatsAppOtp in memory
  let storedUserPhone: string | null = '8000011111';
  const otpRows: any[] = [];
  let otpCounter = 1;

  (prisma as any).user = {
    async findUnique() {
      return { phone: storedUserPhone, role: 'NURSE' };
    },
    async findFirst() {
      return null;
    },
    async update({ data }: any) {
      if (data.phone !== undefined) {
        storedUserPhone = data.phone;
      }
      return {
        id: 'user-1',
        name: data.name || 'Nurse6',
        email: 'nurse6@gmail.com',
        phone: storedUserPhone,
        role: 'NURSE',
        designation: null,
        avatar: null,
        dob: null,
        gender: 'Female',
        address: null,
        licenseNumber: null,
        licenseDocumentUrl: null,
        qualification: null,
        specialization: null,
        experienceYears: null,
        consultationFee: null,
        bio: null,
        digitalSignature: null,
        prescriptionSettings: null,
        presenceStatus: 'ONLINE',
        hospitalId: 'hosp-1',
        departmentId: null,
        createdAt: new Date(),
        active: true,
        hospital: null,
        department: null,
      };
    },
  };

  (prisma as any).whatsAppOtp = {
    async findFirst({ where }: any) {
      const matches = otpRows
        .filter((row) => {
          if (where.phone && row.phone !== where.phone) return false;
          if (where.verified !== undefined && row.verified !== where.verified) return false;
          if (where.expiresAt?.gt && !(row.expiresAt > where.expiresAt.gt)) return false;
          if (where.expiresAt?.not && row.expiresAt.getTime() === where.expiresAt.not.getTime()) return false;
          if (where.createdAt?.gt && !(row.createdAt > where.createdAt.gt)) return false;
          return true;
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return matches[0] || null;
    },
    async update({ where, data }: any) {
      const target = otpRows.find((r) => r.id === where.id);
      if (target) Object.assign(target, data);
      return target;
    },
    async updateMany({ where, data }: any) {
      let count = 0;
      for (const r of otpRows) {
        if (where.phone && r.phone !== where.phone) continue;
        if (where.verified !== undefined && r.verified !== where.verified) continue;
        Object.assign(r, data);
        count++;
      }
      return { count };
    },
  };

  // 2. Unchanged formatted phone should succeed without OTP
  const reqSame: any = {
    user: { id: 'user-1' },
    body: { name: 'Nurse6', phone: '+91 8000011111' },
  };
  const resSame = createMockRes();
  await updateMe(reqSame, resSame, (err) => {
    throw err;
  });
  assert.strictEqual(resSame.statusCode, 200);
  assert.strictEqual(resSame.body.success, true);

  // 3. New phone without OTP must return 400 OTP_REQUIRED
  const reqNoOtp: any = {
    user: { id: 'user-1' },
    body: { name: 'Nurse6', phone: '9100647296' },
  };
  const resNoOtp = createMockRes();
  await updateMe(reqNoOtp, resNoOtp, (err) => {
    throw err;
  });
  assert.strictEqual(resNoOtp.statusCode, 400);
  assert.strictEqual(resNoOtp.body.error.code, 'OTP_REQUIRED');

  // 4. Pre-verified OTP (via Verify button) + updateMe should succeed and consume OTP
  const otpCode = '482913';
  const codeHash = crypto.createHash('sha256').update(otpCode).digest('hex');
  otpRows.push({
    id: `otp-${otpCounter++}`,
    phone: '919100647296',
    code: null,
    codeHash,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    verified: false,
    attempts: 0,
    createdAt: new Date(),
  });

  const preVerify = await WhatsAppOtpService.verifyOtp('9100647296', otpCode);
  assert.strictEqual(preVerify.valid, true);

  const reqWithVerifiedOtp: any = {
    user: { id: 'user-1' },
    body: { name: 'Nurse6', phone: '9100647296', otp: otpCode },
  };
  const resWithOtp = createMockRes();
  await updateMe(reqWithVerifiedOtp, resWithOtp, (err) => {
    throw err;
  });
  assert.strictEqual(resWithOtp.statusCode, 200);
  assert.strictEqual(resWithOtp.body.success, true);
  assert.strictEqual(resWithOtp.body.data.phone, '9100647296');

  // 5. Reusing consumed OTP must be rejected
  const replay = await WhatsAppOtpService.verifyOtp('9100647296', otpCode, {
    allowAlreadyVerified: true,
  });
  assert.strictEqual(replay.valid, false);

  console.log('ALL PROFILE PHONE OTP TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
