import { prisma } from '../../config/prisma';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'path';
import { env } from '../../config/env';
import { BusinessType, Role } from '@prisma/client';
import { resolveCoordinatesForLocation } from '../../utils/geo';
import { storageService } from '../../services/storage.service';
import { AuditLogger } from '../../utils/auditLogger';
import { parsePrivateFileReference, validateUploadedDocument } from '../../utils/fileSigning';
import { buildPhoneVariants, syncUserPhoneIfAvailable } from '../../utils/phone';

const DOC_TITLES: Record<string, string> = {
  registrationCertificate: 'Hospital Registration Certificate',
  clinicalEstablishment: 'Clinical Establishment Registration',
  nabh: 'NABH Accreditation Certificate',
  nabl: 'NABL Accreditation Certificate',
  fireSafety: 'Fire Safety Certificate / NOC',
  bioWaste: 'Biomedical Waste Authorization',
  gst: 'GST Registration Certificate',
  pan: 'PAN / Business Tax Document',
  pharmacyLicense: 'Pharmacy License',
  iso: 'ISO Certification',
  otherCertifications: 'Other Certification',
};

// Maps the frontend UI role selector values to the authoritative database Role enum.
const UI_ROLE_TO_DB_ROLE: Record<string, Role> = {
  admin: Role.HOSPITAL_ADMIN,
  super_admin: Role.SUPER_ADMIN,
  doctor: Role.DOCTOR,
  nurse: Role.NURSE,
  receptionist: Role.RECEPTIONIST,
  lab: Role.LAB_ADMIN,
  patient: Role.PATIENT,
};

// Memory map for tracking failed login attempts per identifier to prevent brute force
const failedLoginAttempts = new Map<string, { count: number; lockedUntil?: number }>();

export class AuthService {
  static async login(identifier: string, password: string, selectedRole?: string, otp?: string) {
    const normIdentifier = identifier.toLowerCase().trim();
    const attemptRecord = failedLoginAttempts.get(normIdentifier);
    if (attemptRecord?.lockedUntil && attemptRecord.lockedUntil > Date.now()) {
      const waitMinutes = Math.ceil((attemptRecord.lockedUntil - Date.now()) / 60000);
      throw new Error(`Too many failed login attempts. Account temporarily locked for ${waitMinutes} minute(s).`);
    }

    // Find user by email or phone (case-insensitive for email)
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: identifier, mode: 'insensitive' } },
          { phone: identifier },
        ],
      },
    });

    if (!user) {
      const record = failedLoginAttempts.get(normIdentifier) || { count: 0 };
      record.count += 1;
      if (record.count >= 5) {
        record.lockedUntil = Date.now() + 15 * 60 * 1000;
        AuditLogger.log({
          actorId: normIdentifier,
          action: 'AUTH_ACCOUNT_LOCKED',
          targetEntity: 'User',
          targetId: normIdentifier,
          details: { reason: 'unknown_identifier_threshold', attemptCount: record.count },
        });
      }
      failedLoginAttempts.set(normIdentifier, record);
      throw new Error('Invalid credentials');
    }

    if (!user.active) {
      AuditLogger.log({
        actorId: user.id,
        actorRole: user.role,
        action: 'AUTH_LOGIN_BLOCKED_INACTIVE',
        targetEntity: 'User',
        targetId: user.id,
      });
      throw new Error('Account is deactivated');
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);

    if (!isValid) {
      const record = failedLoginAttempts.get(normIdentifier) || { count: 0 };
      record.count += 1;
      if (record.count >= 5) {
        record.lockedUntil = Date.now() + 15 * 60 * 1000;
      }
      failedLoginAttempts.set(normIdentifier, record);
      AuditLogger.log({
        actorId: user.id,
        actorRole: user.role,
        action: record.count >= 5 ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED',
        targetEntity: 'User',
        targetId: user.id,
        details: { attemptCount: record.count },
      });
      throw new Error('Invalid credentials');
    }

    // Clear failed attempts counter on successful authentication
    failedLoginAttempts.delete(normIdentifier);

    // If a role was selected on the login UI, verify it matches the database role.
    if (selectedRole) {
      const expectedDbRole = UI_ROLE_TO_DB_ROLE[selectedRole.toLowerCase()];
      if (!expectedDbRole || expectedDbRole !== user.role) {
        throw new Error('Role mismatch');
      }
    }

    if (user.role === Role.SUPER_ADMIN && process.env.AUTH_SUPER_ADMIN_REQUIRE_OTP === 'true') {
      if (!user.phone) {
        throw new Error('SUPER_ADMIN_MFA_PHONE_MISSING');
      }
      const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
      if (!otp || !otp.trim()) {
        await WhatsAppOtpService.requestOtp(user.phone).catch(() => null);
        throw new Error('MFA_REQUIRED');
      }
      const otpCheck = await WhatsAppOtpService.verifyOtp(user.phone, otp.trim(), { allowAlreadyVerified: false });
      if (!otpCheck.valid) {
        throw new Error('INVALID_MFA_OTP');
      }
      await WhatsAppOtpService.consumeOtp(user.phone);
    }

    const expiresIn = user.role === Role.SUPER_ADMIN ? '2h' : (env.JWT_EXPIRES_IN as any);
    const token = jwt.sign({ userId: user.id }, env.JWT_SECRET as string, { expiresIn });

    return {
      token,
      role: user.role,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        hospitalId: user.hospitalId,
      },
    };
  }

  static async whatsappOtpLogin(phone: string, code: string) {
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (cleanPhone.length < 10) {
      throw new Error('Valid 10-digit mobile number is required');
    }

    const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
    const verifyResult = await WhatsAppOtpService.verifyOtp(phone, code.trim(), { allowAlreadyVerified: false });
    if (!verifyResult.valid) {
      throw new Error(verifyResult.message || 'Invalid or expired WhatsApp OTP');
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { phone: cleanPhone },
          { phone: `+91${cleanPhone}` },
          { phone: phone.trim() },
        ],
      },
    });

    if (!user) {
      return {
        exists: false as const,
        verified: true,
        phone: cleanPhone,
      };
    }

    if (!user.active) {
      throw new Error('Account is deactivated');
    }

    if (user.role !== Role.PATIENT) {
      throw new Error('PORTAL_ROLE_MISMATCH');
    }

    await WhatsAppOtpService.consumeOtp(phone);
    const token = jwt.sign({ userId: user.id }, env.JWT_SECRET as string, { expiresIn: env.JWT_EXPIRES_IN as any });

    return {
      exists: true as const,
      token,
      role: user.role,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        hospitalId: user.hospitalId,
      },
    };
  }

  static async registerPatient(payload: {
    name: string;
    phone: string;
    password: string;
    email?: string;
    whatsappConsent?: boolean;
    otp: string;
    age?: number | string;
    gender?: string;
    place?: string;
    address?: string;
    dob?: string;
    bloodGroup?: string;
    emergencyContact?: string;
  }) {
    // Enforce mandatory WhatsApp OTP verification before patient registration
    if (!payload.otp || typeof payload.otp !== 'string' || payload.otp.trim().length < 4) {
      throw new Error('Valid WhatsApp OTP code is required for registration');
    }

    const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
    const verifyResult = await WhatsAppOtpService.verifyOtp(payload.phone, payload.otp.trim(), { allowAlreadyVerified: true });
    if (!verifyResult.valid) {
      throw new Error(verifyResult.message || 'Invalid or expired WhatsApp OTP');
    }

    const searchConditions: any[] = [{ phone: payload.phone }];
    if (payload.email && payload.email.trim()) {
      searchConditions.push({ email: payload.email.trim() });
    }

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: searchConditions,
      },
    });

    if (existingUser) {
      if (existingUser.phone === payload.phone) {
        throw new Error('User with this mobile number already exists');
      }
      throw new Error('User with this email already exists');
    }

    const passwordHash = await bcrypt.hash(payload.password, 10);

    let calculatedDob = payload.dob;
    if (!calculatedDob && payload.age) {
      const parsedAge = parseInt(String(payload.age), 10);
      if (!isNaN(parsedAge) && parsedAge > 0 && parsedAge <= 125) {
        const birthYear = new Date().getFullYear() - parsedAge;
        calculatedDob = `${birthYear}-01-01`;
      }
    }

    const bioParts: string[] = [];
    if (payload.bloodGroup) bioParts.push(`Blood Group: ${payload.bloodGroup}`);
    if (payload.emergencyContact) bioParts.push(`Emergency: ${payload.emergencyContact}`);
    const bio = bioParts.length > 0 ? bioParts.join(' | ') : null;

    const user = await prisma.user.create({
      data: {
        name: payload.name.trim(),
        email: payload.email && payload.email.trim() ? payload.email.trim() : null,
        phone: payload.phone,
        passwordHash,
        role: Role.PATIENT,
        whatsappConsent: payload.whatsappConsent ?? true,
        dob: calculatedDob || null,
        gender: payload.gender || null,
        address: payload.place?.trim() || payload.address?.trim() || null,
        bio: bio || null,
      },
    });

    // Invalidate/consume the used OTP code
    await WhatsAppOtpService.consumeOtp(payload.phone);

    const token = jwt.sign({ userId: user.id }, env.JWT_SECRET as string, { expiresIn: env.JWT_EXPIRES_IN as any });

    return {
      token,
      role: user.role,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        dob: user.dob,
        gender: user.gender,
        address: user.address,
        bio: user.bio,
      },
    };
  }

  static async register(payload: any) {
    // If patient registration payload
    if (payload.name && payload.phone && !payload.businessType) {
      return this.registerPatient(payload);
    }

    // Check if hospital admin user already exists
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email: payload.account.email },
          { phone: payload.account.phone },
        ],
      },
    });

    if (existingUser) {
      throw new Error('User with this email or phone already exists');
    }

    // Enforce WhatsApp OTP verification for hospital/lab registration phone
    const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
    if (payload.account?.otp) {
      const verifyResult = await WhatsAppOtpService.verifyOtp(payload.account.phone, payload.account.otp.trim(), { allowAlreadyVerified: true });
      if (!verifyResult.valid) {
        throw new Error(verifyResult.message || 'Invalid or expired WhatsApp OTP');
      }
    } else {
      const cleanPhone = payload.account.phone.replace(/\D/g, '').slice(-10);
      const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
      const verifiedOtp = await prisma.whatsAppOtp.findFirst({
        where: {
          phone: cleanPhone,
          verified: true,
          createdAt: { gt: fifteenMinsAgo },
          expiresAt: { not: new Date(0) },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!verifiedOtp) {
        throw new Error('WhatsApp phone verification (OTP) is required before completing registration');
      }
    }

    const passwordHash = await bcrypt.hash(payload.account.password, 10);
    
    const info = payload.hospitalInfo || payload.labInfo || {};
    const loc = payload.hospitalLocation || payload.labLocation || {};
    const services = payload.hospitalServices?.services || payload.labServices?.services || [];
    const depts = payload.hospitalDepartments?.departments || payload.labDepartments?.departments || [];
    const customDepts = payload.hospitalDepartments?.customDepartments || payload.labDepartments?.customDepartments || [];
    const admin = payload.hospitalAdmin || payload.labAdmin || payload.account;
    const verification = payload.hospitalVerification || payload.labVerification || {};
    const bType = payload.businessType.businessType === 'hospital' ? BusinessType.HOSPITAL : BusinessType.LABORATORY;

    const resolvedCoords = resolveCoordinatesForLocation({
      pincode: loc.pincode,
      city: loc.city,
      area: loc.area,
      address: loc.address1 || loc.address2,
    });

    let createdHospitalId: string | null = null;
    try {
      // 1. Create Hospital
      const hospital = await prisma.hospital.create({
        data: {
          name: info.hospitalName || info.labName || payload.account.name,
          businessType: bType,
          facilityType: info.hospitalType || info.labType,
          registrationNumber: info.registrationNumber,
          contactPhone: info.hospitalPhone || info.labPhone,
          contactEmail: info.hospitalEmail || info.labEmail,
          website: info.website,
          establishedYear: info.establishedYear,
          addressLine1: loc.address1,
          addressLine2: loc.address2,
          area: loc.area,
          city: loc.city,
          state: loc.state,
          country: loc.country,
          pincode: loc.pincode,
          latitude: loc.latitude != null ? Number(loc.latitude) : (resolvedCoords?.latitude ?? null),
          longitude: loc.longitude != null ? Number(loc.longitude) : (resolvedCoords?.longitude ?? null),
          emergencyContact: loc.emergencyContact,
          services: services,
        },
      });
      createdHospitalId = hospital.id;

      // 2. Fetch platform specialties for automatic specialtyId linking (only if departments provided)
      if (depts.length > 0 || customDepts.length > 0) {
        const platformSpecialties = await prisma.platformSpecialty.findMany({
          where: { isActive: true },
          select: { id: true, name: true },
        });
        const specialtyMap = new Map(
          platformSpecialties.map((s) => [s.name.trim().toLowerCase(), s.id])
        );

        // Create Departments with auto-linked specialtyId
        const deptData = depts.map((d: string) => {
          const trimmed = (d || '').trim();
          const matchedId = specialtyMap.get(trimmed.toLowerCase()) || null;
          return {
            hospitalId: hospital.id,
            name: trimmed,
            specialtyId: matchedId,
          };
        });

        const customDeptData = customDepts.map((d: any) => {
          const trimmed = (d.name || '').trim();
          const matchedId = specialtyMap.get(trimmed.toLowerCase()) || null;
          return {
            hospitalId: hospital.id,
            name: trimmed,
            code: d.code,
            description: d.description,
            specialtyId: matchedId,
          };
        });

        await prisma.department.createMany({
          data: [...deptData, ...customDeptData],
          skipDuplicates: true,
        });
      }

      // 3. Create Admin User (explicit select excludes passwordHash)
      const user = await prisma.user.create({
        data: {
          name: admin.adminName || payload.account.name,
          email: payload.account.email,
          phone: payload.account.phone,
          passwordHash,
          role: bType === BusinessType.LABORATORY ? Role.LAB_ADMIN : Role.HOSPITAL_ADMIN,
          designation: admin.adminRole || (bType === BusinessType.LABORATORY ? 'Lab Administrator' : 'Hospital Administrator'),
          hospitalId: hospital.id,
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          designation: true,
          hospitalId: true,
          active: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      // Consume WhatsApp OTP if verified
      if (payload.account?.otp) {
        try {
          const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
          await WhatsAppOtpService.consumeOtp(payload.account.phone);
        } catch (otpErr) {
          console.warn('[WhatsApp OTP Consumption Warning]:', otpErr);
        }
      }

      // 4. Process & Persist Verification Documents
      for (const [key, docValue] of Object.entries(verification)) {
        if (!docValue) continue;

        let fileBuffer: Buffer | null = null;
        let originalFileName = `${key}.pdf`;
        let mimeType = 'application/pdf';

        if (typeof docValue === 'string') {
          if (docValue.startsWith('data:')) {
            const matches = docValue.match(/^data:([^;]+);base64,(.+)$/);
            if (matches) {
              mimeType = matches[1];
              fileBuffer = Buffer.from(matches[2], 'base64');
            }
          } else if (docValue.startsWith('http://') || docValue.startsWith('https://') || docValue.startsWith('/uploads/')) {
            // Prevent unauthenticated registration from attaching foreign private bucket paths (signed-URL oracle)
            if (parsePrivateFileReference(docValue)) {
              throw new Error(`Invalid verification document (${key}): upload the file directly instead of referencing a private path.`);
            }
            if (!docValue.startsWith('https://')) {
              throw new Error(`Invalid verification document (${key}): external URLs must use HTTPS.`);
            }
            await prisma.hospitalVerification.create({
              data: {
                hospitalId: hospital.id,
                documentType: DOC_TITLES[key] || key,
                fileUrl: docValue,
              }
            });
            continue;
          }
        } else if (typeof docValue === 'object' && docValue !== null) {
          const docObj = docValue as any;
          if (docObj.fileData && typeof docObj.fileData === 'string') {
            const matches = docObj.fileData.match(/^data:([^;]+);base64,(.+)$/);
            if (matches) {
              mimeType = matches[1] || docObj.mimeType || 'application/pdf';
              fileBuffer = Buffer.from(matches[2], 'base64');
            }
          }
          if (docObj.fileName) {
            originalFileName = docObj.fileName;
          }
        }

        if (fileBuffer) {
          const validation = validateUploadedDocument(fileBuffer, { mimeType, fileName: originalFileName });
          if (!validation.ok) {
            throw new Error(`Invalid verification document (${key}): ${validation.message}`);
          }
          try {
            const cleanFileName = `hosp_verif_${hospital.id}_${key}_${Date.now()}${validation.ext}`;
            const uploadResult = await storageService.uploadFile('licenses', cleanFileName, fileBuffer, validation.mimeType);

            await prisma.hospitalVerification.create({
              data: {
                hospitalId: hospital.id,
                documentType: DOC_TITLES[key] || key,
                fileUrl: uploadResult.fileUrl,
              }
            });
          } catch (uploadErr) {
            console.error(`[Verification Upload Failed for ${key}]:`, uploadErr);
          }
        }
      }

      const token = jwt.sign({ userId: user.id }, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN as any });

      return { user, hospital, token };
    } catch (error) {
      if (createdHospitalId) {
        try {
          await prisma.hospitalVerification.deleteMany({ where: { hospitalId: createdHospitalId } });
          await prisma.department.deleteMany({ where: { hospitalId: createdHospitalId } });
          await prisma.hospital.delete({ where: { id: createdHospitalId } });
        } catch (cleanupErr) {
          console.error('[Registration Rollback Error]:', cleanupErr);
        }
      }
      throw error;
    }
  }

  private static async resolveForgotPasswordUser(identifier: string, selectedRole?: string) {
    const raw = (identifier || '').trim();
    if (!raw) return null;

    const isEmail = raw.includes('@');
    const expectedDbRole = selectedRole?.trim()
      ? UI_ROLE_TO_DB_ROLE[selectedRole.trim().toLowerCase()]
      : undefined;

    if (selectedRole && selectedRole.trim() && !expectedDbRole) {
      return null;
    }

    const searchConditions: any[] = isEmail
      ? [{ email: { equals: raw, mode: 'insensitive' } }]
      : buildPhoneVariants(raw).map((p) => ({ phone: p }));

    let user = await prisma.user.findFirst({
      where: {
        OR: searchConditions,
        ...(expectedDbRole ? { role: expectedDbRole } : {}),
      },
      include: {
        hospital: {
          select: {
            id: true,
            name: true,
            businessType: true,
            contactPhone: true,
            contactEmail: true,
            updatedAt: true,
          },
        },
      },
    });

    // Fallback: if hospital contactPhone/contactEmail was edited after registration (or another role owns that personal phone), resolve the facility admin
    if (!user && (!expectedDbRole || expectedDbRole === Role.HOSPITAL_ADMIN || expectedDbRole === Role.LAB_ADMIN)) {
      const hospitalSearchConditions: any[] = isEmail
        ? [{ contactEmail: { equals: raw, mode: 'insensitive' } }]
        : buildPhoneVariants(raw).map((p) => ({ contactPhone: p }));

      const hospital = await prisma.hospital.findFirst({
        where: { OR: hospitalSearchConditions },
        select: { id: true },
      });

      if (hospital) {
        user = await prisma.user.findFirst({
          where: {
            hospitalId: hospital.id,
            role: expectedDbRole || { in: [Role.HOSPITAL_ADMIN, Role.LAB_ADMIN] },
          },
          include: {
            hospital: {
              select: {
                id: true,
                name: true,
                businessType: true,
                contactPhone: true,
                contactEmail: true,
                updatedAt: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        });
      }
    }

    return user;
  }

  /**
   * Dispatches a WhatsApp OTP for password recovery if user exists
   */
  static async forgotPasswordSendOtp(identifier: string, selectedRole?: string) {
    const raw = (identifier || '').trim();
    if (!raw) {
      throw new Error('Please enter your registered mobile number or email');
    }

    const isEmail = raw.includes('@');
    const cleanDigits = raw.replace(/\D/g, '');
    const user = await this.resolveForgotPasswordUser(raw, selectedRole);

    if (!user) {
      throw new Error(
        selectedRole && selectedRole.trim()
          ? 'No active account found for the selected role with this mobile number or email.'
          : 'No user account found with this mobile number or email.'
      );
    }

    if (!user.active) {
      throw new Error('Account is deactivated. Please contact your administrator.');
    }

    // For primary Hospital/Standalone-Lab Admin accounts, honor updated facility contactPhone; sub-staff use their own phone first
    let targetOtpPhone = user.phone || '';
    const isPrimaryFacilityAdmin =
      user.role === Role.HOSPITAL_ADMIN ||
      (user.role === Role.LAB_ADMIN && user.hospital?.businessType === BusinessType.LABORATORY);
    const isFacilityAdminRole = user.role === Role.HOSPITAL_ADMIN || user.role === Role.LAB_ADMIN;
    const hospPhone = user.hospital?.contactPhone?.trim() || '';
    const hospDigits = hospPhone.replace(/\D/g, '');
    const userDigits = (user.phone || '').replace(/\D/g, '');

    if (isFacilityAdminRole && hospDigits.length >= 10) {
      const hospLast10 = hospDigits.slice(-10);
      const userLast10 = userDigits.length >= 10 ? userDigits.slice(-10) : userDigits;
      const matchedHospitalPhone = !isEmail && cleanDigits.length >= 10 && hospLast10 === cleanDigits.slice(-10);
      const hospUpdatedAfterUser =
        user.hospital?.updatedAt && user.updatedAt
          ? new Date(user.hospital.updatedAt).getTime() > new Date(user.updatedAt).getTime()
          : false;
      const isLikelyIndianMobile = /^[6-9]\d{9}$/.test(hospLast10);

      if (
        !targetOtpPhone ||
        matchedHospitalPhone ||
        (isPrimaryFacilityAdmin && hospLast10 !== userLast10 && (hospUpdatedAfterUser || isLikelyIndianMobile))
      ) {
        targetOtpPhone = hospPhone;
      }
    }

    if (!targetOtpPhone) {
      throw new Error('This account does not have a registered mobile number for WhatsApp recovery.');
    }

    const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
    const result = await WhatsAppOtpService.requestOtp(targetOtpPhone);

    if (!result.success) {
      throw new Error(result.message || 'Failed to dispatch WhatsApp OTP. Please try again.');
    }

    const cleanTargetPhone = targetOtpPhone.replace(/\D/g, '');
    const maskedPhone = cleanTargetPhone.length >= 10
      ? `+91 ******${cleanTargetPhone.slice(-4)}`
      : targetOtpPhone;

    return {
      message: result.message || 'OTP sent successfully to your WhatsApp number',
      maskedPhone,
      cooldownSeconds: result.cooldownSeconds || 60,
    };
  }

  /**
   * Verifies WhatsApp OTP for password recovery
   */
  static async forgotPasswordVerifyOtp(phone: string, code: string) {
    const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
    const result = await WhatsAppOtpService.verifyOtp(phone, code);
    if (!result.valid) {
      throw new Error(result.message || 'Invalid or expired WhatsApp OTP');
    }
    return { verified: true, message: result.message };
  }

  /**
   * Resets password after verifying WhatsApp OTP
   */
  static async forgotPasswordReset(payload: {
    phone: string;
    otp: string;
    newPassword: string;
    identifier?: string;
    role?: string;
  }) {
    const { phone, otp, newPassword, identifier, role } = payload;
    const cleanPhone = (phone || '').replace(/\D/g, '');

    if (!cleanPhone || cleanPhone.length < 10) {
      throw new Error('Valid mobile number is required');
    }

    if (!newPassword || newPassword.length < 6) {
      throw new Error('Password must be at least 6 characters long');
    }

    // Verify OTP (allowing already verified in step 2)
    const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
    const verifyResult = await WhatsAppOtpService.verifyOtp(cleanPhone, otp.trim(), { allowAlreadyVerified: true });
    if (!verifyResult.valid) {
      throw new Error(verifyResult.message || 'Invalid or expired WhatsApp OTP');
    }

    // Resolve the exact intended user (preserving email/role disambiguation when phone is shared with another account)
    const user = await this.resolveForgotPasswordUser(identifier?.trim() || cleanPhone, role);

    if (!user) {
      throw new Error('User account not found for this mobile number.');
    }

    if (!user.active) {
      throw new Error('Account is deactivated. Please contact your administrator.');
    }

    // Ensure the verified OTP phone actually belongs to this user or (for facility admins) their hospital contactPhone
    const last10 = cleanPhone.slice(-10);
    const ownsPersonalPhone = buildPhoneVariants(user.phone).some(
      (v) => v.replace(/\D/g, '').slice(-10) === last10
    );
    const isFacilityAdmin = user.role === Role.HOSPITAL_ADMIN || user.role === Role.LAB_ADMIN;
    const ownsFacilityPhone =
      isFacilityAdmin &&
      buildPhoneVariants(user.hospital?.contactPhone).some(
        (v) => v.replace(/\D/g, '').slice(-10) === last10
      );

    if (!ownsPersonalPhone && !ownsFacilityPhone) {
      throw new Error('Verified OTP number does not match the registered account.');
    }

    // Hash and update password
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    // If reset was verified against an updated hospital contactPhone, sync user.phone safely (when no conflict)
    const existingDigits = (user.phone || '').replace(/\D/g, '');
    if (!existingDigits || existingDigits.slice(-10) !== last10) {
      await syncUserPhoneIfAvailable(user.id, last10).catch(() => false);
    }

    // Invalidate/consume the OTP
    await WhatsAppOtpService.consumeOtp(cleanPhone);

    AuditLogger.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'AUTH_PASSWORD_RESET',
      targetEntity: 'User',
      targetId: user.id,
    });

    return {
      success: true,
      message: 'Password reset successfully. You can now log in with your new password.',
    };
  }
}
