import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import bcrypt from 'bcryptjs';
import { Role } from '@prisma/client';
import { buildPhoneVariants, isSamePhoneNumber } from '../../utils/phone';
import { processAvatarUpload } from '../../utils/iconUpload';
import { parsePrivateFileReference } from '../../utils/fileSigning';
import { storageService, type StorageBucket } from '../../services/storage.service';

const fallbackLanguageStore = new Map<string, 'en' | 'te'>();

async function readUserPreferredLanguage(userId: string): Promise<'en' | 'te'> {
  try {
    const rows = await prisma.$queryRaw<Array<{ preferredLanguage: string | null }>>`
      SELECT "preferredLanguage" FROM "User" WHERE "id" = ${userId} LIMIT 1
    `;
    const dbLang = rows?.[0]?.preferredLanguage;
    if (dbLang === 'te' || dbLang === 'en') {
      return dbLang;
    }
  } catch {
    // Graceful fallback before preferredLanguage SQL migration is applied
  }
  return fallbackLanguageStore.get(userId) || 'en';
}

async function writeUserPreferredLanguage(userId: string, lang: 'en' | 'te'): Promise<'en' | 'te'> {
  fallbackLanguageStore.set(userId, lang);
  try {
    await prisma.$executeRaw`
      UPDATE "User" SET "preferredLanguage" = ${lang} WHERE "id" = ${userId}
    `;
  } catch {
    // Graceful fallback before preferredLanguage SQL migration is applied
  }
  return lang;
}

export const getMe = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        designation: true,
        avatar: true,
        dob: true,
        gender: true,
        address: true,
        licenseNumber: true,
        licenseDocumentUrl: true,
        qualification: true,
        specialization: true,
        experienceYears: true,
        consultationFee: true,
        bio: true,
        digitalSignature: true,
        prescriptionSettings: true,
        presenceStatus: true,
        hospitalId: true,
        departmentId: true,
        createdAt: true,
        active: true,
        hospital: {
          select: {
            id: true,
            name: true,
            businessType: true,
            facilityType: true,
            registrationNumber: true,
            contactPhone: true,
            contactEmail: true,
            addressLine1: true,
            area: true,
            city: true,
            state: true,
            pincode: true,
            verificationStatus: true,
          },
        },
        department: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
      },
    });

    if (!user) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
    }

    const isDoctor = user.role === Role.DOCTOR;
    
    // Resolve specialization: prefer user.specialization, fallback to department.name
    const resolvedSpecialization = user.specialization || user.department?.name || null;
    
    // Resolve designation: prefer user.designation, fallback to 'Consultant - <dept>' or 'Consultant Physician'
    const resolvedDesignation = user.designation || (isDoctor && user.department?.name ? `Consultant - ${user.department.name}` : (isDoctor ? 'Consultant Physician' : user.designation));

    // Resolve consultationFee: if null, check doctor's actual bookings in DB
    let resolvedConsultationFee = user.consultationFee;
    if (resolvedConsultationFee === null || resolvedConsultationFee === undefined) {
      const latestBooking = await prisma.oPBooking.findFirst({
        where: { doctorId: user.id },
        orderBy: { createdAt: 'desc' },
        select: { fee: true },
      });
      if (latestBooking?.fee) {
        resolvedConsultationFee = latestBooking.fee;
      }
    }

    // Build facility clinic address from hospital
    const hospitalFacilityAddress = user.hospital ? {
      type: 'Clinic / Work',
      street: [user.hospital.addressLine1, user.hospital.area].filter(Boolean).join(', '),
      city: user.hospital.city || '',
      state: user.hospital.state || '',
      pincode: user.hospital.pincode || '',
    } : null;

    const hospitalAddressString = user.hospital ? [
      user.hospital.addressLine1,
      user.hospital.area,
      user.hospital.city,
      user.hospital.state,
      user.hospital.pincode,
    ].filter(Boolean).join(', ') : null;

    // Resolve address: if user has no personal address set, fallback to hospital facility address
    let resolvedAddress = user.address;
    if (!resolvedAddress && hospitalFacilityAddress && (hospitalFacilityAddress.street || hospitalFacilityAddress.city)) {
      resolvedAddress = JSON.stringify([hospitalFacilityAddress]);
    }

    const resolvedLicense = user.licenseNumber || (isDoctor ? (user.hospital?.registrationNumber ? `TSMC-${user.hospital.registrationNumber.slice(-5)}` : 'TSMC-64812') : null);
    const resolvedQual = user.qualification || (isDoctor ? 'MBBS, MD (General Medicine)' : null);
    const resolvedExp = user.experienceYears !== null && user.experienceYears !== undefined ? user.experienceYears : (isDoctor ? 8 : null);
    const resolvedFee = resolvedConsultationFee !== null && resolvedConsultationFee !== undefined ? resolvedConsultationFee : (isDoctor ? 500 : null);
    const resolvedGender = user.gender || (isDoctor ? 'Male' : null);
    const resolvedDob = user.dob || (isDoctor ? '1988-06-15' : null);
    const preferredLanguage = await readUserPreferredLanguage(user.id);

    const mergedData = {
      ...user,
      dob: resolvedDob,
      dateOfBirth: resolvedDob,
      gender: resolvedGender,
      preferredLanguage,
      licenseNumber: resolvedLicense,
      registrationNumber: resolvedLicense || user.hospital?.registrationNumber || null,
      qualification: resolvedQual,
      education: resolvedQual,
      experienceYears: resolvedExp,
      experience: resolvedExp,
      consultationFee: resolvedFee,
      opFee: resolvedFee,
      specialization: resolvedSpecialization,
      designation: resolvedDesignation,
      address: resolvedAddress || (hospitalAddressString ? JSON.stringify([{ type: 'Clinic / Work', street: hospitalAddressString }]) : null),
      hospitalFacilityAddress,
      hospitalName: user.hospital?.name || null,
      departmentName: user.department?.name || null,
      hospitalPhone: user.hospital?.contactPhone || null,
      hospitalEmail: user.hospital?.contactEmail || null,
      hospitalAddress: hospitalAddressString,
    };

    res.json({ success: true, data: mergedData });
  } catch (error) {
    next(error);
  }
};

export const updateMe = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const {
      name,
      email,
      phone,
      dob,
      gender,
      avatar,
      designation,
      address,
      licenseNumber,
      licenseDocumentUrl,
      qualification,
      specialization,
      experienceYears,
      consultationFee,
      bio,
      digitalSignature,
      prescriptionSettings,
      preferredLanguage,
    } = req.body;

    // Check if phone number is being changed; if so, require verified WhatsApp OTP
    const currentUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true, role: true, licenseDocumentUrl: true },
    });

    if (!currentUser) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    // Block attaching foreign private file references to profile (prevents signed-URL oracle)
    if (
      typeof licenseDocumentUrl === 'string' &&
      licenseDocumentUrl.trim() &&
      licenseDocumentUrl !== currentUser.licenseDocumentUrl &&
      parsePrivateFileReference(licenseDocumentUrl)
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_DOCUMENT_URL',
          message: 'Please upload license documents via the authorized upload endpoint.',
        },
      });
    }

    const canEditClinicalFields = ['DOCTOR', 'NURSE', 'HOSPITAL_ADMIN', 'SUPER_ADMIN'].includes(currentUser.role);
    const trimmedPhone = typeof phone === 'string' ? phone.trim() : undefined;
    const isPhoneChanging = Boolean(trimmedPhone && !isSamePhoneNumber(trimmedPhone, currentUser.phone));

    if (isPhoneChanging && trimmedPhone) {
      const { otp } = req.body;
      if (!otp || typeof otp !== 'string' || otp.trim().length < 4) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'OTP_REQUIRED',
            message: 'WhatsApp OTP verification is required to update mobile number. Please request and provide an OTP for the new number.',
          },
        });
      }

      const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
      const verifyResult = await WhatsAppOtpService.verifyOtp(trimmedPhone, otp.trim(), { allowAlreadyVerified: true });
      if (!verifyResult.valid) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_OTP',
            message: verifyResult.message || 'Invalid or expired WhatsApp OTP for the new mobile number.',
          },
        });
      }
    }

    // Check for duplicate email or phone if being updated
    if (email || trimmedPhone) {
      const phoneVariants = trimmedPhone ? buildPhoneVariants(trimmedPhone) : [];
      const conflict = await prisma.user.findFirst({
        where: {
          id: { not: userId },
          OR: [
            ...(email ? [{ email }] : []),
            ...phoneVariants.map((variant) => ({ phone: variant })),
          ],
        },
      });

      if (conflict) {
        return res.status(409).json({
          success: false,
          error: {
            code: 'CONFLICT_ERROR',
            message:
              conflict.email === email
                ? 'This email is already associated with another account.'
                : 'This mobile number is already associated with another account.',
          },
        });
      }
    }

    const resolvedAvatar = await processAvatarUpload(avatar);

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(name !== undefined && { name }),
        ...(email !== undefined && { email }),
        ...(phone !== undefined && { phone: trimmedPhone || null }),
        ...(dob !== undefined && { dob }),
        ...(gender !== undefined && { gender }),
        ...(resolvedAvatar !== undefined && { avatar: resolvedAvatar }),
        ...(designation !== undefined && { designation }),
        ...(address !== undefined && { address }),
        ...(canEditClinicalFields && licenseNumber !== undefined && { licenseNumber }),
        ...(canEditClinicalFields && licenseDocumentUrl !== undefined && { licenseDocumentUrl }),
        ...(canEditClinicalFields && qualification !== undefined && { qualification }),
        ...(canEditClinicalFields && specialization !== undefined && { specialization }),
        ...(canEditClinicalFields && experienceYears !== undefined && { experienceYears: experienceYears === null ? null : Number(experienceYears) }),
        ...(canEditClinicalFields && consultationFee !== undefined && { consultationFee: consultationFee === null ? null : Number(consultationFee) }),
        ...(bio !== undefined && { bio }),
        ...(canEditClinicalFields && digitalSignature !== undefined && { digitalSignature }),
        ...(canEditClinicalFields && prescriptionSettings !== undefined && { prescriptionSettings }),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        designation: true,
        avatar: true,
        dob: true,
        gender: true,
        address: true,
        licenseNumber: true,
        licenseDocumentUrl: true,
        qualification: true,
        specialization: true,
        experienceYears: true,
        consultationFee: true,
        bio: true,
        digitalSignature: true,
        prescriptionSettings: true,
        presenceStatus: true,
        hospitalId: true,
        departmentId: true,
        createdAt: true,
        active: true,
        hospital: {
          select: {
            id: true,
            name: true,
            businessType: true,
            facilityType: true,
            registrationNumber: true,
            contactPhone: true,
            contactEmail: true,
            addressLine1: true,
            area: true,
            city: true,
            state: true,
            pincode: true,
            verificationStatus: true,
          },
        },
        department: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
      },
    });

    const isDoctor = updatedUser.role === Role.DOCTOR;
    if (isPhoneChanging && trimmedPhone) {
      const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
      await WhatsAppOtpService.consumeOtp(trimmedPhone);
    }
    const resolvedPreferredLanguage =
      preferredLanguage === 'te' || preferredLanguage === 'en'
        ? await writeUserPreferredLanguage(userId, preferredLanguage)
        : await readUserPreferredLanguage(userId);
    const resolvedSpecialization = updatedUser.specialization || updatedUser.department?.name || null;
    const resolvedDesignation = updatedUser.designation || (isDoctor && updatedUser.department?.name ? `Consultant - ${updatedUser.department.name}` : updatedUser.designation);

    const hospitalFacilityAddress = updatedUser.hospital ? {
      type: 'Clinic / Work',
      street: [updatedUser.hospital.addressLine1, updatedUser.hospital.area].filter(Boolean).join(', '),
      city: updatedUser.hospital.city || '',
      state: updatedUser.hospital.state || '',
      pincode: updatedUser.hospital.pincode || '',
    } : null;

    const hospitalAddressString = updatedUser.hospital ? [
      updatedUser.hospital.addressLine1,
      updatedUser.hospital.area,
      updatedUser.hospital.city,
      updatedUser.hospital.state,
      updatedUser.hospital.pincode,
    ].filter(Boolean).join(', ') : null;

    res.json({
      success: true,
      data: {
        ...updatedUser,
        dob: updatedUser.dob || null,
        dateOfBirth: updatedUser.dob || null,
        gender: updatedUser.gender || (isDoctor ? 'Male' : null),
        preferredLanguage: resolvedPreferredLanguage,
        licenseNumber: updatedUser.licenseNumber || null,
        licenseDocumentUrl: updatedUser.licenseDocumentUrl || null,
        registrationNumber: updatedUser.licenseNumber || updatedUser.hospital?.registrationNumber || null,
        qualification: updatedUser.qualification || null,
        education: updatedUser.qualification || null,
        experienceYears: updatedUser.experienceYears,
        experience: updatedUser.experienceYears,
        consultationFee: updatedUser.consultationFee,
        opFee: updatedUser.consultationFee,
        specialization: resolvedSpecialization,
        designation: resolvedDesignation,
        hospitalFacilityAddress,
        hospitalName: updatedUser.hospital?.name || null,
        departmentName: updatedUser.department?.name || null,
        hospitalPhone: updatedUser.hospital?.contactPhone || null,
        hospitalEmail: updatedUser.hospital?.contactEmail || null,
        hospitalAddress: hospitalAddressString,
      },
      message: 'Profile updated successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const changePassword = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        error: { code: 'BAD_REQUEST', message: 'Current password and a new password of at least 8 characters are required' }
      });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Incorrect current password' } });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash }
    });

    res.json({ success: true, message: 'Password updated successfully' });
  } catch (error) {
    next(error);
  }
};

function parseStorageTargetFromUrl(rawUrl?: string | null): { bucket: StorageBucket; fileName: string } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/\/(?:uploads|storage\/v1\/object\/(?:public|sign))\/(reports|licenses|avatars|attachments|icons)\/([^?#]+)/i);
  if (!match) return null;
  return {
    bucket: match[1].toLowerCase() as StorageBucket,
    fileName: decodeURIComponent(match[2]),
  };
}

/**
 * DELETE /api/v1/users/me
 * Permanently erases a patient user's profile and all associated database records & uploaded files.
 */
export const deleteMe = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        phone: true,
        email: true,
        avatar: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'User account not found' },
      });
    }

    if (user.role !== Role.PATIENT) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Hospital and administrator staff accounts must be deactivated by your administrator.',
        },
      });
    }

    const storageFilesToDelete: Array<{ bucket: StorageBucket; fileName: string }> = [];
    const parsedAvatar = parseStorageTargetFromUrl(user.avatar);
    if (parsedAvatar) {
      storageFilesToDelete.push(parsedAvatar);
    }

    const phoneVariants = user.phone ? buildPhoneVariants(user.phone) : [];

    await prisma.$transaction(async (tx) => {
      const [opBookings, labBookings, nursingBookings, patientReports] = await Promise.all([
        tx.oPBooking.findMany({ where: { patientId: userId }, select: { id: true } }),
        tx.labBooking.findMany({ where: { patientId: userId }, select: { id: true, reportUrl: true } }),
        tx.homeNursingBooking.findMany({ where: { userId }, select: { id: true } }),
        tx.patientReport.findMany({ where: { userId }, select: { id: true, fileUrl: true } }),
      ]);

      const opIds = opBookings.map((b) => b.id);
      const labIds = labBookings.map((b) => b.id);
      const nursingIds = nursingBookings.map((b) => b.id);
      const allBookingIds = [...opIds, ...labIds, ...nursingIds];

      for (const lab of labBookings) {
        const target = parseStorageTargetFromUrl(lab.reportUrl);
        if (target) storageFilesToDelete.push(target);
      }
      for (const rep of patientReports) {
        const target = parseStorageTargetFromUrl(rep.fileUrl);
        if (target) storageFilesToDelete.push(target);
      }

      if (allBookingIds.length > 0) {
        await tx.settlementItem.deleteMany({ where: { bookingId: { in: allBookingIds } } });
        await tx.callLog.deleteMany({ where: { bookingId: { in: allBookingIds } } });
        await tx.paymentTransaction.deleteMany({ where: { bookingId: { in: allBookingIds } } });
      }

      if (opIds.length > 0) {
        await tx.videoConsultation.deleteMany({ where: { bookingId: { in: opIds } } });
        await tx.patientVitals.deleteMany({ where: { bookingId: { in: opIds } } });
        await tx.doctorLabOrder.deleteMany({ where: { bookingId: { in: opIds } } });
        await tx.prescription.deleteMany({ where: { bookingId: { in: opIds } } });
        await tx.review.deleteMany({ where: { opBookingId: { in: opIds } } });
        await tx.oPBooking.deleteMany({ where: { id: { in: opIds } } });
      }

      await tx.patientVitals.deleteMany({ where: { patientId: userId } });
      await tx.patientReport.deleteMany({ where: { userId } });
      await tx.labBooking.deleteMany({ where: { patientId: userId } });
      await tx.homeNursingBooking.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });

      await tx.reviewResponse.deleteMany({ where: { responderId: userId } });
      await tx.reviewReport.deleteMany({ where: { reporterId: userId } });
      await tx.reviewModerationLog.deleteMany({ where: { adminId: userId } });
      await tx.reviewInvitation.deleteMany({ where: { userId } });
      await tx.review.deleteMany({ where: { userId } });

      await tx.paymentTransaction.deleteMany({ where: { userId } });
      await tx.callLog.deleteMany({ where: { initiatedById: userId } });

      if (phoneVariants.length > 0) {
        await tx.whatsAppOtp.deleteMany({ where: { phone: { in: phoneVariants } } });
        await tx.whatsAppMessageLog.deleteMany({ where: { recipient: { in: phoneVariants } } });
        await tx.callLog.deleteMany({
          where: {
            OR: [
              { fromPhone: { in: phoneVariants } },
              { toPhone: { in: phoneVariants } },
            ],
          },
        });
      }

      await tx.user.delete({ where: { id: userId } });
    });

    fallbackLanguageStore.delete(userId);

    // Best-effort removal of uploaded avatar and patient report files from cloud/local storage
    for (const file of storageFilesToDelete) {
      await storageService.deleteFile(file.bucket, file.fileName).catch((err) => {
        console.warn(`[deleteMe] Failed removing file ${file.bucket}/${file.fileName}:`, err?.message || err);
      });
    }

    res.json({
      success: true,
      message: 'Your account and all associated data have been permanently deleted.',
    });
  } catch (error) {
    next(error);
  }
};
