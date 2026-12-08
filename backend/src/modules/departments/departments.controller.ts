import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { Role, Prisma } from '@prisma/client';
import path from 'path';
import fs from 'fs';
import { calculateHaversineDistanceKm, formatDistanceText, parseGeoParams, getEffectiveCoordinates } from '../../utils/geo';
import { enforceHospitalAccess } from '../../utils/tenantAuth';

const UPLOADS_DIR = path.join(__dirname, '../../../../uploads/icons');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function processIcon(iconData: string | undefined): string | undefined {
  if (!iconData) return undefined;
  if (iconData.startsWith('/icons/')) return iconData; // existing optimized icon
  if (iconData.startsWith('data:image')) {
    const matches = iconData.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) return undefined;
    const fileBuffer = Buffer.from(matches[2], 'base64');
    const safeFileName = `${Date.now()}-icon.png`;
    const filePath = path.join(UPLOADS_DIR, safeFileName);
    fs.writeFileSync(filePath, fileBuffer);
    return `/uploads/icons/${safeFileName}`;
  }
  return iconData;
}

export const getDepartments = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hospitalIdQuery = typeof req.query.hospitalId === 'string' ? req.query.hospitalId.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const hasDoctors = req.query.hasDoctors === 'true';
    const consultationType = typeof req.query.consultationType === 'string'
      ? req.query.consultationType.trim().toLowerCase()
      : (typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '');
    const isVideo = consultationType === 'video' || consultationType === 'video_consultation' || consultationType === 'video-consult' || consultationType === 'doctor';
    const isOp = consultationType === 'op' || consultationType === 'hospital-op' || consultationType === 'normal';

    const hospitalId = hospitalIdQuery || req.user?.hospitalId;
    const isPublicDiscovery = !req.user?.hospitalId;

    const now = new Date();
    const doctorCondition: any = {
      role: Role.DOCTOR,
      active: true,
      OR: [
        { inactiveUntil: null },
        { inactiveUntil: { lte: now } }
      ]
    };
    if (isVideo) {
      doctorCondition.doctorSchedules = {
        some: {
          isAvailable: true,
          videoStartTime: { not: null }
        }
      };
    }

    const whereClause: any = {
      isActive: true
    };
    if (hospitalId) whereClause.hospitalId = hospitalId;
    if (search) {
      whereClause.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } }
      ];
    }

    // For public browsing/discovery or when hasDoctors is explicitly requested:
    // Only return active departments from approved hospitals that have active doctors
    if (isPublicDiscovery || hasDoctors) {
      whereClause.isActive = true;
      whereClause.hospital = {
        ...(whereClause.hospital || {}),
        verificationStatus: 'APPROVED',
        cancelledAt: null
      };

      if (isVideo) {
        whereClause.hospital.OR = [
          { services: { has: 'video_consultation' } },
          { services: { isEmpty: true } },
          { businessType: 'HOSPITAL' }
        ];
      } else if (isOp) {
        whereClause.hospital.OR = [
          { services: { has: 'op_consultation' } },
          { services: { isEmpty: true } },
          { businessType: 'HOSPITAL' }
        ];
      }

      whereClause.users = {
        some: doctorCondition
      };
    }

    const geo = parseGeoParams(req.query);

    let departments = await prisma.department.findMany({
      where: whereClause,
      include: {
        hospital: {
          select: {
            id: true,
            name: true,
            city: true,
            contactPhone: true,
            addressLine1: true,
            latitude: true,
            longitude: true,
            verificationStatus: true,
            cancelledAt: true,
            services: true
          }
        },
        _count: {
          select: {
            users: {
              where: doctorCondition
            },
            diseases: {
              where: { isActive: true }
            }
          }
        }
      },
      orderBy: { name: 'asc' }
    });

    // If coordinates are provided and nearbyOnly is active, filter by distance range
    if (geo.hasCoords && geo.nearbyOnly) {
      departments = departments.filter(d => {
        if (!d.hospital) return false;
        const coords = getEffectiveCoordinates(d.hospital);
        if (!coords || coords.latitude == null || coords.longitude == null) return false;
        const dist = calculateHaversineDistanceKm(geo.lat!, geo.lng!, coords.latitude, coords.longitude);
        return dist <= geo.radius;
      });
    }

    let formatted = departments.map(d => {
      const coords = getEffectiveCoordinates(d.hospital);
      let distance: number | null = null;
      let distanceText: string | null = null;

      if (geo.hasCoords && coords && coords.latitude != null && coords.longitude != null) {
        distance = calculateHaversineDistanceKm(geo.lat!, geo.lng!, coords.latitude, coords.longitude);
        distanceText = formatDistanceText(distance);
      }

      return {
        id: d.id,
        name: d.name,
        description: d.description,
        icon: d.icon,
        isActive: d.isActive,
        hospitalId: d.hospitalId,
        hospitalName: d.hospital?.name,
        hospitalCity: d.hospital?.city,
        hospitalPhone: d.hospital?.contactPhone,
        latitude: coords?.latitude ?? d.hospital?.latitude ?? null,
        longitude: coords?.longitude ?? d.hospital?.longitude ?? null,
        distance,
        distanceText,
        doctorCount: d._count.users,
        diseaseCount: d._count.diseases,
        hospital: d.hospital ? {
          ...d.hospital,
          latitude: coords?.latitude ?? d.hospital?.latitude ?? null,
          longitude: coords?.longitude ?? d.hospital?.longitude ?? null,
          distance,
          distanceText
        } : undefined
      };
    });

    // Sort by distance if coordinates provided
    if (geo.hasCoords) {
      formatted.sort((a, b) => {
        if (a.distance !== null && b.distance !== null) return a.distance - b.distance;
        if (a.distance !== null) return -1;
        if (b.distance !== null) return 1;
        return a.name.localeCompare(b.name);
      });
    }

    res.json({
      success: true,
      data: formatted
    });
  } catch (error) { next(error); }
};

export const createDepartment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hospitalId = req.user!.hospitalId;
    if (!hospitalId) return res.status(403).json({ success: false, error: { message: 'Forbidden' } });

    let { name, description, icon, isActive, specialtyId, code, status } = req.body;

    // If name is not explicitly passed, derive it from platformSpecialty
    if ((!name || !name.trim()) && specialtyId) {
      const specialty = await prisma.platformSpecialty.findUnique({
        where: { id: String(specialtyId) }
      });
      if (specialty) {
        name = specialty.name;
        if (!icon && specialty.icon) {
          icon = specialty.icon;
        }
      }
    }

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, error: { message: 'Department name is required' } });
    }

    const trimmedName = name.trim();

    if (!specialtyId && trimmedName) {
      const matchingSpec = await prisma.platformSpecialty.findFirst({
        where: { name: { equals: trimmedName, mode: 'insensitive' } }
      });
      if (matchingSpec) {
        specialtyId = matchingSpec.id;
        if (!icon && matchingSpec.icon) {
          icon = matchingSpec.icon;
        }
      }
    }

    const existing = await prisma.department.findFirst({
      where: {
        hospitalId,
        OR: [
          { name: { equals: trimmedName, mode: 'insensitive' } },
          ...(specialtyId ? [{ specialtyId: String(specialtyId) }] : [])
        ]
      }
    });
    if (existing) {
      return res.status(409).json({ success: false, error: { message: `'${trimmedName}' department already exists for your hospital` } });
    }

    const iconUrl = processIcon(icon);
    const activeFlag = isActive !== undefined ? isActive : (status ? status === 'active' : true);

    const department = await prisma.department.create({
      data: {
        name: trimmedName,
        code: code || trimmedName.slice(0, 4).toUpperCase(),
        description: description || null,
        icon: iconUrl || null,
        specialtyId: specialtyId ? String(specialtyId) : null,
        isActive: activeFlag,
        hospitalId
      }
    });
    res.status(201).json({ success: true, data: department });
  } catch (error) { next(error); }
};

export const updateDepartment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hospitalId = req.user!.hospitalId;
    const { id } = req.params;
    const { name, description, icon, isActive, status } = req.body;

    const department = await prisma.department.findUnique({ where: { id: String(id) } });
    if (!department) return res.status(404).json({ success: false, error: { message: 'Not found' } });
    if (!enforceHospitalAccess(req, res, department.hospitalId, { resource: 'Department', resourceId: String(id), label: 'Department' })) {
      return;
    }

    const iconUrl = processIcon(icon);
    const activeFlag = isActive !== undefined ? isActive : (status ? status === 'active' : undefined);

    const updated = await prisma.department.update({
      where: { id: String(id) },
      data: {
        name: name ? name.trim() : undefined,
        description: description !== undefined ? description : undefined,
        icon: iconUrl || undefined,
        isActive: activeFlag !== undefined ? activeFlag : undefined
      }
    });
    res.json({ success: true, data: updated });
  } catch (error) { next(error); }
};

export const deleteDepartment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hospitalId = req.user!.hospitalId;
    const { id } = req.params;
    const department = await prisma.department.findUnique({ where: { id: String(id) } });
    if (!department) {
      return res.status(404).json({ success: false, error: { message: 'Department not found' } });
    }
    if (!enforceHospitalAccess(req, res, department.hospitalId, { resource: 'Department', resourceId: String(id), label: 'Department' })) {
      return;
    }
    await prisma.department.delete({ where: { id: String(id) } });
    res.json({ success: true, message: 'Deleted' });
  } catch (error) { next(error); }
};

export const getDepartmentById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const department = await prisma.department.findUnique({
      where: { id: String(req.params.id) },
      include: {
        diseases: true,
        _count: { select: { users: true, diseases: true } }
      }
    });
    if (!department) return res.status(404).json({ success: false, error: { message: 'Not found' } });
    res.json({ success: true, data: department });
  } catch (error) { next(error); }
};

export const getDepartmentDoctors = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const consultationType = typeof req.query.consultationType === 'string'
      ? req.query.consultationType.trim().toLowerCase()
      : (typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '');
    const isVideo = consultationType === 'video' || consultationType === 'video_consultation' || consultationType === 'video-consult' || consultationType === 'doctor';
    const departmentNameQuery = typeof req.query.departmentName === 'string' ? req.query.departmentName.trim() : '';
    const hospitalIdQuery = typeof req.query.hospitalId === 'string' ? req.query.hospitalId.trim() : '';

    // 1. Resolve department name and specialty to find doctors across all hospitals
    let targetName = departmentNameQuery;
    let targetSpecialtyId: string | null = null;

    // Check if `id` is a specific department
    const directDept = await prisma.department.findFirst({
      where: {
        OR: [
          { id: String(id) },
          { name: { equals: String(id), mode: 'insensitive' } }
        ]
      },
      select: { id: true, name: true, specialtyId: true }
    });

    if (directDept) {
      if (!targetName) targetName = directDept.name;
      targetSpecialtyId = directDept.specialtyId;
    } else {
      // Check if `id` matches a PlatformSpecialty
      const specialty = await prisma.platformSpecialty.findFirst({
        where: {
          OR: [
            { id: String(id) },
            { name: { equals: String(id), mode: 'insensitive' } }
          ]
        },
        select: { id: true, name: true }
      });
      if (specialty) {
        if (!targetName) targetName = specialty.name;
        targetSpecialtyId = specialty.id;
      } else if (!targetName) {
        targetName = String(id);
      }
    }

    // 2. Find ALL matching departments across accredited hospitals
    const matchingDepts = await prisma.department.findMany({
      where: {
        OR: [
          { id: String(id) },
          ...(targetName ? [{ name: { equals: targetName, mode: 'insensitive' as const } }] : []),
          ...(targetSpecialtyId ? [{ specialtyId: targetSpecialtyId }] : [])
        ]
      },
      select: { id: true }
    });

    const matchingDeptIds = Array.from(new Set(matchingDepts.map(d => d.id)));

    const now = new Date();
    const whereClause: any = {
      role: Role.DOCTOR,
      active: true,
      departmentId: { in: matchingDeptIds.length > 0 ? matchingDeptIds : [String(id)] },
      AND: [
        {
          OR: [
            { inactiveUntil: null },
            { inactiveUntil: { lte: now } }
          ]
        }
      ]
    };

    if (hospitalIdQuery) {
      whereClause.hospitalId = hospitalIdQuery;
    }

    if (isVideo) {
      whereClause.hospital = {
        ...(whereClause.hospital || {}),
        services: { has: 'video_consultation' },
        cancelledAt: null
      };
      whereClause.doctorSchedules = {
        some: {
          isAvailable: true,
          videoStartTime: { not: null }
        }
      };
    } else if (consultationType === 'op' || consultationType === 'hospital-op' || consultationType === 'normal') {
      whereClause.hospital = {
        ...(whereClause.hospital || {}),
        OR: [
          { services: { has: 'op_consultation' } },
          { services: { isEmpty: true } }
        ],
        cancelledAt: null
      };
    } else {
      whereClause.hospital = {
        ...(whereClause.hospital || {}),
        cancelledAt: null
      };
    }

    const geo = parseGeoParams(req.query);

    const doctors = await prisma.user.findMany({
      where: whereClause,
      select: {
        id: true,
        name: true,
        designation: true,
        specialization: true,
        qualification: true,
        experienceYears: true,
        consultationFee: true,
        avatar: true,
        dob: true,
        gender: true,
        bio: true,
        licenseNumber: true,
        licenseDocumentUrl: true,
        hospitalId: true,
        departmentId: true,
        hospital: {
          select: {
            id: true,
            name: true,
            city: true,
            addressLine1: true,
            contactPhone: true,
            latitude: true,
            longitude: true
          }
        },
        department: {
          select: {
            id: true,
            name: true
          }
        }
      },
      orderBy: { name: 'asc' }
    });

    let formatted = doctors.map(doc => {
      let distance: number | null = null;
      let distanceText: string | null = null;

      const effectiveCoords = getEffectiveCoordinates(doc.hospital);

      if (geo.hasCoords && effectiveCoords) {
        distance = calculateHaversineDistanceKm(geo.lat!, geo.lng!, effectiveCoords.latitude, effectiveCoords.longitude);
        distanceText = formatDistanceText(distance);
      }

      return {
        id: doc.id,
        name: doc.name,
        specialization: doc.department?.name || doc.specialization || doc.designation || 'Not specified',
        qualification: doc.qualification || 'Not specified',
        experience: doc.experienceYears ? `${doc.experienceYears}+ Years` : 'Not specified',
        designation: doc.designation || 'Not specified',
        avatar: doc.avatar,
        hospitalId: doc.hospitalId,
        hospitalName: doc.hospital?.name || 'Not assigned',
        hospitalAddress: doc.hospital?.addressLine1 || doc.hospital?.city || 'Not specified',
        hospitalPhone: doc.hospital?.contactPhone || undefined,
        hospitalCity: doc.hospital?.city || undefined,
        departmentId: doc.departmentId,
        department: doc.department?.name || 'Not assigned',
        bio: doc.bio || undefined,
        licenseNumber: doc.licenseNumber || undefined,
        licenseDocumentUrl: doc.licenseDocumentUrl || undefined,
        consultationFee: doc.consultationFee ?? undefined,
        consultInfo: doc.bio || `Specialist in ${doc.department?.name || 'their field'} with extensive clinical experience in patient diagnostics and treatment.`,
        fees: doc.consultationFee ? `₹${doc.consultationFee}` : 'Not specified',
        latitude: effectiveCoords?.latitude ?? doc.hospital?.latitude ?? null,
        longitude: effectiveCoords?.longitude ?? doc.hospital?.longitude ?? null,
        distance,
        distanceText,
        hospital: doc.hospital ? {
          ...doc.hospital,
          latitude: effectiveCoords?.latitude ?? doc.hospital?.latitude ?? null,
          longitude: effectiveCoords?.longitude ?? doc.hospital?.longitude ?? null,
          distance,
          distanceText
        } : undefined
      };
    });

    if (geo.hasCoords && geo.nearbyOnly) {
      formatted = formatted.filter(d => d.distance !== null && d.distance <= geo.radius);
    }

    if (geo.hasCoords) {
      formatted.sort((a, b) => {
        if (a.distance !== null && b.distance !== null) return a.distance - b.distance;
        if (a.distance !== null) return -1;
        if (b.distance !== null) return 1;
        return 0;
      });
    }

    res.json({
      success: true,
      data: formatted
    });
  } catch (error) { next(error); }
};
