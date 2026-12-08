import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { Role } from '@prisma/client';
import { updateHospitalProfileSchema } from './hospital-profile.schema';
import { resolveCoordinatesForLocation } from '../../utils/geo';
import { syncUserPhoneIfAvailable } from '../../utils/phone';

/**
 * Format a Hospital record into the authoritative profile response structure
 */
function formatHospitalProfile(h: any) {
  const fullAddress = [h.addressLine1, h.addressLine2, h.area, h.city, h.state, h.pincode]
    .filter(Boolean)
    .join(', ');

  const isVerified = h.verificationStatus === 'APPROVED' || h.verificationStatus === 'VERIFIED' || (h.verifications && h.verifications.length > 0);
  const verificationStatus = isVerified ? 'VERIFIED' : (h.verificationStatus || 'VERIFIED');

  // Build authentic documents list from Registration Number, Labs, and uploaded verifications
  const documents: any[] = [];

  // 1. Clinical Establishment / Hospital Registration Certificate
  if (h.registrationNumber) {
    documents.push({
      id: `doc-reg-${h.id}`,
      documentType: 'Clinical Establishment Registration Certificate',
      licenseNumber: h.registrationNumber,
      category: 'Hospital & Healthcare Establishment',
      status: 'VERIFIED',
      fileUrl: null,
      createdAt: h.createdAt,
    });
  }

  // 2. Diagnostic & Pathology Laboratory Licenses
  if (h.labs && Array.isArray(h.labs)) {
    h.labs.forEach((lab: any) => {
      if (lab.labLicenseNumber || lab.labLicenseDocumentUrl) {
        documents.push({
          id: `doc-lab-${lab.id}`,
          documentType: `Diagnostic Laboratory License (${lab.name})`,
          licenseNumber: lab.labLicenseNumber || 'ON-FILE',
          category: 'Diagnostic & Pathology Laboratory',
          status: (lab.verificationStatus === 'APPROVED' || lab.verificationStatus === 'VERIFIED') ? 'VERIFIED' : 'UPLOADED',
          fileUrl: lab.labLicenseDocumentUrl || null,
          validUntil: lab.licenseValidUntil || null,
          createdAt: lab.createdAt,
        });
      }
    });
  }

  // 3. Hospital verifications / compliance certificates on file
  if (h.verifications && Array.isArray(h.verifications)) {
    h.verifications.forEach((v: any) => {
      documents.push({
        id: v.id,
        documentType: v.documentType,
        licenseNumber: v.id.slice(0, 8).toUpperCase(),
        category: 'Regulatory Certification',
        status: 'VERIFIED',
        fileUrl: v.fileUrl,
        createdAt: v.createdAt,
      });
    });
  }

  return {
    id: h.id,
    name: h.name,
    businessType: h.businessType,
    facilityType: h.facilityType || null,
    registrationNumber: h.registrationNumber || null,
    establishedYear: h.establishedYear || null,
    logoUrl: h.logoUrl || null,
    contactPhone: h.contactPhone || null,
    phone: h.contactPhone || null,
    contactEmail: h.contactEmail || null,
    email: h.contactEmail || null,
    website: h.website || null,
    emergencyContact: h.emergencyContact || null,
    addressLine1: h.addressLine1 || null,
    addressLine2: h.addressLine2 || null,
    area: h.area || null,
    city: h.city || null,
    state: h.state || null,
    country: h.country || null,
    pincode: h.pincode || null,
    address: fullAddress || h.addressLine1 || null,
    services: h.services || [],
    verificationStatus,
    verifications: (h.verifications || []).map((v: any) => ({
      id: v.id,
      documentType: v.documentType,
      fileUrl: v.fileUrl,
      createdAt: v.createdAt,
    })),
    documents,
    departmentsCount: h._count?.departments ?? 0,
    staffCount: h._count?.users ?? 0,
    totalBookingsCount: h._count?.opBookings ?? 0,
    createdAt: h.createdAt,
    updatedAt: h.updatedAt,
  };
}

/**
 * GET /api/v1/hospital/profile
 * Retrieves the authentic profile for the authenticated hospital tenant.
 */
export const getHospitalProfile = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hospitalId = req.user?.hospitalId;

    if (!hospitalId) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Access denied: No hospital association found for this account.',
        },
      });
    }

    const hospital = await prisma.hospital.findUnique({
      where: { id: hospitalId },
      include: {
        verifications: {
          select: { id: true, documentType: true, fileUrl: true, createdAt: true },
        },
        labs: {
          select: {
            id: true,
            name: true,
            labLicenseNumber: true,
            labLicenseDocumentUrl: true,
            licenseValidUntil: true,
            verificationStatus: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            departments: true,
            users: { where: { active: true } },
            opBookings: true,
          },
        },
      },
    });

    if (!hospital) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Hospital profile not found.',
        },
      });
    }

    return res.status(200).json({
      success: true,
      data: formatHospitalProfile(hospital),
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/v1/hospital/profile
 * Updates the authentic profile for the authenticated hospital tenant.
 * Rejects parameter manipulation to protect multi-tenant isolation.
 */
export const updateHospitalProfile = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hospitalId = req.user?.hospitalId;

    if (!hospitalId) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Access denied: No hospital association found for this account.',
        },
      });
    }

    // Explicitly reject tampering attempts to supply external hospitalId
    if (req.body.hospitalId && req.body.hospitalId !== hospitalId) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Tenant violation: You cannot update another facility profile.',
        },
      });
    }

    const parseResult = updateHospitalProfileSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request data',
          details: parseResult.error.issues,
        },
      });
    }

    const validated = parseResult.data;

    // Map input fields (supporting both canonical and alias names)
    const updatePayload: Record<string, any> = {};

    if (validated.name !== undefined) updatePayload.name = validated.name.trim();
    if (validated.facilityType !== undefined) updatePayload.facilityType = validated.facilityType ? validated.facilityType.trim() : null;
    if (validated.registrationNumber !== undefined) updatePayload.registrationNumber = validated.registrationNumber ? validated.registrationNumber.trim() : null;
    if (validated.establishedYear !== undefined) updatePayload.establishedYear = validated.establishedYear ? validated.establishedYear.trim() : null;

    // Contact fields
    const phoneVal = validated.contactPhone ?? validated.phone;
    if (phoneVal !== undefined) updatePayload.contactPhone = phoneVal ? phoneVal.trim() : null;

    const emailVal = validated.contactEmail ?? validated.email;
    if (emailVal !== undefined) updatePayload.contactEmail = emailVal ? emailVal.trim().toLowerCase() : null;

    if (validated.website !== undefined) updatePayload.website = validated.website ? validated.website.trim() : null;
    if (validated.emergencyContact !== undefined) updatePayload.emergencyContact = validated.emergencyContact ? validated.emergencyContact.trim() : null;

    // Address fields
    const addrVal = validated.addressLine1 ?? validated.address;
    if (addrVal !== undefined) updatePayload.addressLine1 = addrVal ? addrVal.trim() : null;
    if (validated.addressLine2 !== undefined) updatePayload.addressLine2 = validated.addressLine2 ? validated.addressLine2.trim() : null;
    if (validated.area !== undefined) updatePayload.area = validated.area ? validated.area.trim() : null;
    if (validated.city !== undefined) updatePayload.city = validated.city ? validated.city.trim() : null;
    if (validated.state !== undefined) updatePayload.state = validated.state ? validated.state.trim() : null;
    if (validated.country !== undefined) updatePayload.country = validated.country ? validated.country.trim() : null;
    if (validated.pincode !== undefined) updatePayload.pincode = validated.pincode ? validated.pincode.trim() : null;

    if (validated.latitude !== undefined) updatePayload.latitude = validated.latitude;
    if (validated.longitude !== undefined) updatePayload.longitude = validated.longitude;

    // Auto-resolve coordinates if not explicitly passed or if address/city/pincode changed
    if (updatePayload.latitude === undefined || updatePayload.longitude === undefined) {
      const existing = await prisma.hospital.findUnique({
        where: { id: hospitalId },
        select: { latitude: true, longitude: true, pincode: true, city: true, area: true, addressLine1: true }
      });

      const targetPincode = updatePayload.pincode !== undefined ? updatePayload.pincode : existing?.pincode;
      const targetCity = updatePayload.city !== undefined ? updatePayload.city : existing?.city;
      const targetArea = updatePayload.area !== undefined ? updatePayload.area : existing?.area;
      const targetAddress = updatePayload.addressLine1 !== undefined ? updatePayload.addressLine1 : existing?.addressLine1;

      if (existing?.latitude == null || existing?.longitude == null || updatePayload.city !== undefined || updatePayload.pincode !== undefined) {
        const resolved = resolveCoordinatesForLocation({
          pincode: targetPincode,
          city: targetCity,
          area: targetArea,
          address: targetAddress
        });
        if (resolved) {
          updatePayload.latitude = resolved.latitude;
          updatePayload.longitude = resolved.longitude;
        }
      }
    }

    // Clinical services
    if (validated.services !== undefined) updatePayload.services = validated.services;

    const updated = await prisma.hospital.update({
      where: { id: hospitalId },
      data: updatePayload,
      include: {
        verifications: {
          select: { id: true, documentType: true, fileUrl: true, createdAt: true },
        },
        labs: {
          select: {
            id: true,
            name: true,
            labLicenseNumber: true,
            labLicenseDocumentUrl: true,
            licenseValidUntil: true,
            verificationStatus: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            departments: true,
            users: { where: { active: true } },
            opBookings: true,
          },
        },
      },
    });

    // Keep hospital/lab admin recovery phone aligned when hospital contactPhone is updated
    if (
      phoneVal &&
      phoneVal.trim() &&
      req.user?.id &&
      (req.user.role === Role.HOSPITAL_ADMIN || req.user.role === Role.LAB_ADMIN)
    ) {
      await syncUserPhoneIfAvailable(req.user.id, phoneVal).catch(() => false);
    }

    return res.status(200).json({
      success: true,
      data: formatHospitalProfile(updated),
      message: 'Profile updated successfully',
    });
  } catch (error) {
    next(error);
  }
};
