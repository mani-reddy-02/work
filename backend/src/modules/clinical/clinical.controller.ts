import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { Role, DosageTiming, DoctorPresenceStatus } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { storageService } from '../../services/storage.service';
import { maskPhoneNumber } from '../../utils/phoneCrypto';

/**
 * Escapes characters for safe HTML template interpolation to prevent XSS.
 */
function escapeHtml(value: any): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * POST /api/v1/clinical/consultations/:bookingId/record
 * Atomically records patient vitals, diagnosis, prescriptions, and lab orders.
 * Marks the appointment as COMPLETED while strictly preserving OPBooking.reason.
 */
export const recordConsultation = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const doctorId = req.user?.id;
    const hospitalId = req.user?.hospitalId;
    const userRole = req.user?.role;

    if (!doctorId || !hospitalId) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Doctor must be affiliated with a hospital' }
      });
    }

    const bookingId = req.params.bookingId as string;
    const {
      diagnosis,
      clinicalNotes,
      generalAdvice,
      followUpDate,
      suggestPhysicalFollowUp,
      physicalFollowUpReason,
      vitals,
      prescriptions = [],
      labTestIds = []
    } = req.body;

    // Verify booking exists and belongs to this hospital and doctor
    const whereClause: any = { id: bookingId, hospitalId };
    if (userRole === Role.DOCTOR) {
      whereClause.doctorId = doctorId;
    }

    const booking = await prisma.oPBooking.findFirst({
      where: whereClause
    });

    if (!booking) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Booking not found or not assigned to this doctor' }
      });
    }

    // Atomic transaction for complete consultation record
    const result = await prisma.$transaction(async (tx) => {
      // 1. Upsert Patient Vitals if provided
      let vitalsRecord = null;
      if (vitals && Object.keys(vitals).length > 0) {
        vitalsRecord = await tx.patientVitals.upsert({
          where: { bookingId },
          create: {
            bookingId,
            patientId: booking.patientId,
            systolicBp: vitals.systolicBp ?? null,
            diastolicBp: vitals.diastolicBp ?? null,
            pulseRate: vitals.pulseRate ?? null,
            bodyTemperature: vitals.bodyTemperature ?? null,
            respiratoryRate: vitals.respiratoryRate ?? null,
            spo2: vitals.spo2 ?? null,
            weightKg: vitals.weightKg ?? null,
            heightCm: vitals.heightCm ?? null,
          },
          update: {
            systolicBp: vitals.systolicBp ?? undefined,
            diastolicBp: vitals.diastolicBp ?? undefined,
            pulseRate: vitals.pulseRate ?? undefined,
            bodyTemperature: vitals.bodyTemperature ?? undefined,
            respiratoryRate: vitals.respiratoryRate ?? undefined,
            spo2: vitals.spo2 ?? undefined,
            weightKg: vitals.weightKg ?? undefined,
            heightCm: vitals.heightCm ?? undefined,
          }
        });
      }

      // 2. Create or Update Prescription & Prescription Items
      let prescriptionRecord: any = null;
      const existingPrescription = await tx.prescription.findUnique({
        where: { bookingId }
      });

      const parsedFollowUp = followUpDate ? new Date(followUpDate) : null;
      const isPhysicalFollowUp = Boolean(suggestPhysicalFollowUp);

      if (existingPrescription) {
        // Delete old items to cleanly replace
        await tx.prescriptionItem.deleteMany({
          where: { prescriptionId: existingPrescription.id }
        });

        prescriptionRecord = await tx.prescription.update({
          where: { id: existingPrescription.id },
          data: {
            diagnosis,
            clinicalNotes: clinicalNotes || null,
            generalAdvice: generalAdvice || null,
            followUpDate: parsedFollowUp && !isNaN(parsedFollowUp.getTime()) ? parsedFollowUp : null,
            suggestPhysicalFollowUp: isPhysicalFollowUp,
            physicalFollowUpReason: isPhysicalFollowUp ? (physicalFollowUpReason || null) : null,
            items: {
              create: prescriptions.map((p: any) => ({
                medicineName: p.medicineName,
                dosageForm: p.dosageForm,
                strength: p.strength || null,
                frequency: p.frequency,
                durationDays: Number(p.durationDays) || 1,
                timing: (p.timing as DosageTiming) || DosageTiming.AFTER_FOOD,
                instructions: p.instructions || null
              }))
            }
          },
          include: { items: true }
        });
      } else {
        prescriptionRecord = await tx.prescription.create({
          data: {
            bookingId,
            doctorId,
            hospitalId,
            diagnosis,
            clinicalNotes: clinicalNotes || null,
            generalAdvice: generalAdvice || null,
            followUpDate: parsedFollowUp && !isNaN(parsedFollowUp.getTime()) ? parsedFollowUp : null,
            suggestPhysicalFollowUp: isPhysicalFollowUp,
            physicalFollowUpReason: isPhysicalFollowUp ? (physicalFollowUpReason || null) : null,
            items: {
              create: prescriptions.map((p: any) => ({
                medicineName: p.medicineName,
                dosageForm: p.dosageForm,
                strength: p.strength || null,
                frequency: p.frequency,
                durationDays: Number(p.durationDays) || 1,
                timing: (p.timing as DosageTiming) || DosageTiming.AFTER_FOOD,
                instructions: p.instructions || null
              }))
            }
          },
          include: { items: true }
        });
      }

      // 3. Create Doctor Lab Orders if requested (verify every labTestId belongs to this hospital)
      if (labTestIds && Array.isArray(labTestIds) && labTestIds.length > 0) {
        const uniqueTestIds = Array.from(new Set(labTestIds.map((t: any) => String(t))));
        const validTests = await tx.labTest.findMany({
          where: { id: { in: uniqueTestIds }, hospitalId },
          select: { id: true },
        });
        if (validTests.length !== uniqueTestIds.length) {
          throw {
            status: 400,
            code: 'INVALID_LAB_TEST',
            message: 'One or more selected lab tests do not belong to this hospital.',
          };
        }

        await tx.doctorLabOrder.deleteMany({
          where: { bookingId }
        });

        await tx.doctorLabOrder.createMany({
          data: uniqueTestIds.map((testId: string) => ({
            bookingId,
            testId,
            doctorId
          }))
        });
      }

      // 4. Update OPBooking status to COMPLETED — DO NOT OVERWRITE reason!
      const updatedBooking = await tx.oPBooking.update({
        where: { id: bookingId },
        data: {
          status: 'COMPLETED'
        }
      });

      return {
        bookingId: updatedBooking.id,
        prescriptionId: prescriptionRecord.id,
        vitalsRecorded: !!vitalsRecord,
        prescriptionItemsCount: prescriptionRecord.items?.length || 0,
        labOrdersCount: labTestIds.length,
        suggestPhysicalFollowUp: prescriptionRecord.suggestPhysicalFollowUp,
        physicalFollowUpReason: prescriptionRecord.physicalFollowUpReason,
        status: updatedBooking.status
      };
    });

    res.status(201).json({
      success: true,
      message: 'Consultation recorded successfully',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/clinical/patients/:patientId/history
 * GET /api/v1/clinical/patient-history?phone=...&patientId=...
 * Fetches comprehensive clinical history with vitals, prescriptions, medicines, and lab orders.
 */
export const getPatientHistory = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userRole = req.user?.role;
    const hospitalId = req.user?.hospitalId;

    if (userRole !== Role.SUPER_ADMIN && !hospitalId) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Hospital affiliation is required to access patient records' }
      });
    }

    const patientId = (req.params.patientId || req.query.patientId) as string | undefined;
    const phone = req.query.phone as string | undefined;

    if (!patientId && !phone) {
      return res.status(400).json({
        success: false,
        error: { code: 'BAD_REQUEST', message: 'patientId or phone query is required' }
      });
    }

    const whereConditions: Array<{ patientId?: string } | { patientPhone?: string }> = [];
    if (patientId) {
      whereConditions.push({ patientId });
    }
    if (phone) {
      whereConditions.push({ patientPhone: phone });
      const cleanPhone = phone.replace(/^(\+91|91)/, '').replace(/\D/g, '');
      if (cleanPhone && cleanPhone !== phone) {
        whereConditions.push({ patientPhone: cleanPhone });
        whereConditions.push({ patientPhone: `+91${cleanPhone}` });
      }
      const user = await prisma.user.findFirst({
        where: {
          OR: [
            { phone },
            ...(cleanPhone ? [{ phone: cleanPhone }, { phone: `+91${cleanPhone}` }] : [])
          ]
        },
        select: { id: true }
      });
      if (user && !whereConditions.some((w: any) => w.patientId === user.id)) {
        whereConditions.push({ patientId: user.id });
      }
    }

    const bookings = await prisma.oPBooking.findMany({
      where: {
        ...(hospitalId ? { hospitalId } : {}),
        OR: whereConditions
      },
      take: 200,
      include: {
        doctor: {
          select: { id: true, name: true, designation: true, avatar: true, specialization: true }
        },
        department: {
          select: { id: true, name: true }
        },
        condition: {
          select: { id: true, name: true }
        },
        vitals: true,
        prescription: {
          include: {
            items: true
          }
        },
        labOrders: {
          include: {
            test: {
              include: { platformTest: true }
            }
          }
        }
      },
      orderBy: {
        appointmentDate: 'desc'
      }
    });

    const history = bookings.map(b => ({
      bookingId: b.id,
      date: b.appointmentDate.toISOString().split('T')[0],
      time: b.slotTime || b.timeSlot,
      status: b.status,
      chiefComplaint: b.reason, // Original patient complaint preserved!
      opType: b.opType,
      fee: b.fee,
      doctor: b.doctor,
      department: b.department,
      condition: b.condition?.name,
      vitals: b.vitals,
      prescription: b.prescription ? {
        id: b.prescription.id,
        diagnosis: b.prescription.diagnosis,
        clinicalNotes: b.prescription.clinicalNotes,
        generalAdvice: b.prescription.generalAdvice,
        followUpDate: b.prescription.followUpDate,
        suggestPhysicalFollowUp: b.prescription.suggestPhysicalFollowUp,
        physicalFollowUpReason: b.prescription.physicalFollowUpReason,
        createdAt: b.prescription.createdAt,
        items: b.prescription.items
      } : null,
      labOrders: (b.labOrders || []).map((lo: any) => ({
        id: lo.id,
        testId: lo.testId,
        testName: lo.test?.platformTest?.name || 'Diagnostic Lab Test',
        category: lo.test?.platformTest?.specimenType || 'General Lab',
        sampleType: lo.test?.platformTest?.specimenType || 'Specimen',
        createdAt: lo.createdAt
      }))
    }));

    res.json({
      success: true,
      data: history
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/v1/clinical/presence
 * PATCH /api/v1/doctor/presence
 * Updates the doctor's active operational presence status.
 */
export const updateDoctorPresence = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const doctorId = req.user?.id;
    if (!doctorId) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' }
      });
    }

    const { presenceStatus } = req.body;
    if (!presenceStatus || !Object.values(DoctorPresenceStatus).includes(presenceStatus)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: `Invalid presence status. Allowed: ${Object.values(DoctorPresenceStatus).join(', ')}`
        }
      });
    }

    const updatedUser = await prisma.user.update({
      where: { id: doctorId },
      data: { presenceStatus },
      select: {
        id: true,
        name: true,
        role: true,
        presenceStatus: true
      }
    });

    res.json({
      success: true,
      message: `Doctor presence updated to ${presenceStatus}`,
      data: updatedUser
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/clinical/presence
 * Returns the doctor's current operational status.
 */
export const getDoctorPresence = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const doctorId = req.user?.id;
    if (!doctorId) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' }
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: doctorId },
      select: {
        id: true,
        name: true,
        role: true,
        presenceStatus: true
      }
    });

    res.json({
      success: true,
      data: user
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/clinical/consultations/:bookingId/send-prescription
 * Generates an official signed e-prescription report and sends it to the patient's reports vault.
 */
export const sendPrescriptionToPatient = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const bookingId = (req.params.bookingId || req.body.bookingId) as string;

    if (!bookingId) {
      return res.status(400).json({
        success: false,
        error: { code: 'BAD_REQUEST', message: 'Booking ID is required' }
      });
    }

    // 1. Fetch complete consultation booking details
    const booking = await prisma.oPBooking.findUnique({
      where: { id: bookingId },
      include: {
        doctor: {
          select: {
            id: true,
            name: true,
            qualification: true,
            specialization: true,
            licenseNumber: true,
            digitalSignature: true,
          }
        },
        hospital: {
          select: {
            id: true,
            name: true,
            addressLine1: true,
            city: true,
            contactPhone: true,
            registrationNumber: true,
          }
        },
        patient: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
          }
        },
        prescription: {
          include: {
            items: true
          }
        },
        vitals: true
      }
    });

    if (!booking) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Consultation booking record not found' }
      });
    }

    const userRole = req.user?.role;
    const userId = req.user?.id;
    const userHospitalId = req.user?.hospitalId;

    // Strict authorization: Only the assigned doctor for this booking and hospital (or super admin) can issue and send prescriptions
    const isAssignedDoctor = userRole === Role.DOCTOR && booking.doctorId === userId && Boolean(userHospitalId && booking.hospitalId === userHospitalId);
    const isSuperAdmin = userRole === Role.SUPER_ADMIN;

    if (!isAssignedDoctor && !isSuperAdmin) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Only the assigned doctor for this consultation can issue and send prescriptions' }
      });
    }

    // 2. Identify or link patient user
    let targetUserId = booking.patientId;
    if (!targetUserId && booking.patientPhone) {
      const existingUser = await prisma.user.findFirst({
        where: { phone: booking.patientPhone }
      });
      if (existingUser) {
        targetUserId = existingUser.id;
      } else {
        const cleanPhone = booking.patientPhone.replace(/\D/g, '') || Date.now().toString();
        const dummyEmail = `patient_${cleanPhone}@mediquee.in`;
        const randomPasswordHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
        const newPatient = await prisma.user.create({
          data: {
            phone: booking.patientPhone,
            name: booking.patientName || 'Patient',
            email: dummyEmail,
            passwordHash: randomPasswordHash,
            role: Role.PATIENT,
            active: true
          }
        });
        targetUserId = newPatient.id;
      }

      await prisma.oPBooking.update({
        where: { id: booking.id },
        data: { patientId: targetUserId }
      });
    }

    if (!targetUserId) {
      return res.status(400).json({
        success: false,
        error: { code: 'NO_PATIENT', message: 'Unable to resolve patient account to send prescription' }
      });
    }

    const doctor = booking.doctor;
    const hospital = booking.hospital;
    const prescription = booking.prescription;
    const vitals = booking.vitals;

    const doctorName = doctor?.name ? (doctor.name.startsWith('Dr.') ? doctor.name : `Dr. ${doctor.name}`) : 'Consulting Doctor';
    const hospitalName = hospital?.name || 'MediQuee Healthcare Hospital';
    const diagnosis = prescription?.diagnosis || booking.reason || 'Clinical Consultation';

    // 3. Format clinical summary
    const medLines = prescription?.items && prescription.items.length > 0
      ? prescription.items.map((item, idx) =>
          `${idx + 1}. ${item.medicineName} (${item.dosageForm}${item.strength ? ' ' + item.strength : ''}) - ${item.frequency} for ${item.durationDays} day(s) [${item.timing || 'AFTER_FOOD'}]${item.instructions ? ' • Instructions: ' + item.instructions : ''}`
        ).join('\n')
      : 'No oral medications prescribed during this consultation.';

    const vitalsParts: string[] = [];
    if (vitals) {
      if (vitals.systolicBp && vitals.diastolicBp) vitalsParts.push(`BP: ${vitals.systolicBp}/${vitals.diastolicBp} mmHg`);
      if (vitals.pulseRate) vitalsParts.push(`Pulse: ${vitals.pulseRate} bpm`);
      if (vitals.bodyTemperature) vitalsParts.push(`Temp: ${vitals.bodyTemperature}°F`);
      if (vitals.spo2) vitalsParts.push(`SpO2: ${vitals.spo2}%`);
      if (vitals.weightKg) vitalsParts.push(`Weight: ${vitals.weightKg} kg`);
      if (vitals.heightCm) vitalsParts.push(`Height: ${vitals.heightCm} cm`);
    }

    const advice = prescription?.generalAdvice || 'Follow prescribed medical regime and clinical guidance.';
    const followUp = prescription?.followUpDate
      ? `Follow-up Date: ${new Date(prescription.followUpDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`
      : null;
    const physicalFollowUp = prescription?.suggestPhysicalFollowUp
      ? `RECOMMENDED IN-PERSON PHYSICAL FOLLOW-UP AT HOSPITAL${prescription.physicalFollowUpReason ? ` (${prescription.physicalFollowUpReason})` : ''}`
      : null;

    const summary = [
      `CONSULTING PHYSICIAN: ${doctorName} (${doctor?.qualification || 'MBBS'}, Reg No: ${doctor?.licenseNumber || 'Verified'})`,
      `DIAGNOSIS & CLINICAL FINDINGS:\n${diagnosis}`,
      vitalsParts.length > 0 ? `RECORDED VITALS:\n${vitalsParts.join(' • ')}` : null,
      `PRESCRIBED MEDICATIONS:\n${medLines}`,
      `ADVICE & PRECAUTIONS:\n${advice}`,
      followUp,
      physicalFollowUp,
      `HOSPITAL: ${hospitalName}`
    ].filter(Boolean).join('\n\n');

    // 4. Generate standalone printable HTML file
    const uploadsDir = path.join(__dirname, '../../../../uploads/reports');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const safeFileName = `prescription-${booking.id}.html`;
    const filePath = path.join(uploadsDir, safeFileName);

    const consultDateStr = new Date(booking.appointmentDate || Date.now()).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });

    const safePatientName = escapeHtml(booking.patientName || 'Patient');
    const safePatientPhone = escapeHtml(booking.patientPhone || 'Not provided');
    const safePatientAge = escapeHtml(booking.patientAge || 'Recorded');
    const safePatientGender = escapeHtml(booking.patientGender || 'Unspecified');
    const safeHospitalName = escapeHtml(hospitalName);
    const safeHospitalAddress = escapeHtml(hospital?.addressLine1 || hospital?.city || 'Healthcare Facility');
    const safeHospitalPhone = escapeHtml(hospital?.contactPhone ? maskPhoneNumber(hospital.contactPhone) : 'Registered');
    const safeRxId = escapeHtml(booking.id.slice(0, 8).toUpperCase());
    const safeConsultDateStr = escapeHtml(consultDateStr);
    const safeDoctorName = escapeHtml(doctorName);
    const safeDoctorQualification = escapeHtml(doctor?.qualification || 'MBBS');
    const safeDoctorSpecialization = escapeHtml(doctor?.specialization || 'Consultant');
    const safeDoctorLicense = escapeHtml(doctor?.licenseNumber || 'Verified');
    const safeDiagnosis = escapeHtml(diagnosis);
    const safeAdvice = escapeHtml(advice);
    const safeFollowUp = followUp ? escapeHtml(followUp) : null;
    const safePhysicalFollowUpReason = prescription?.physicalFollowUpReason ? escapeHtml(prescription.physicalFollowUpReason) : null;
    const safeSignature = doctor?.digitalSignature && /^(\/|https?:\/\/|data:image\/)/.test(doctor.digitalSignature)
      ? escapeHtml(doctor.digitalSignature)
      : null;

    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Official E-Prescription - ${safePatientName}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 30px; color: #1e293b; background: #fff; line-height: 1.5; }
    .header { border-bottom: 3px solid #1B5DF1; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; }
    .hosp-title { font-size: 24px; font-weight: 800; color: #0f172a; margin: 0; }
    .hosp-sub { font-size: 13px; color: #64748b; margin: 4px 0 0 0; }
    .badge { display: inline-block; background: #eff6ff; color: #1B5DF1; font-weight: 700; font-size: 11px; padding: 4px 10px; border-radius: 6px; letter-spacing: 0.5px; }
    .grid { display: flex; gap: 20px; margin-bottom: 20px; }
    .card { flex: 1; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; }
    .card-title { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; margin-bottom: 6px; }
    .card-name { font-size: 15px; font-weight: 800; color: #0f172a; margin: 0 0 2px 0; }
    .card-meta { font-size: 12px; color: #475569; margin: 0; }
    .section-title { font-size: 13px; font-weight: 800; text-transform: uppercase; color: #1B5DF1; margin: 20px 0 8px 0; }
    .table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
    .table th { background: #f1f5f9; text-align: left; padding: 10px; font-weight: 700; color: #334155; border-bottom: 2px solid #cbd5e1; }
    .table td { padding: 10px; border-bottom: 1px solid #e2e8f0; }
    .sig-area { margin-top: 36px; padding-top: 16px; border-top: 2px dashed #cbd5e1; display: flex; justify-content: space-between; align-items: flex-end; }
    .sig-img { max-height: 60px; max-width: 200px; object-fit: contain; }
    .footer { margin-top: 30px; font-size: 10px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 12px; }
    @media print { body { padding: 0; } button { display: none; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="hosp-title">${safeHospitalName}</h1>
      <p class="hosp-sub">${safeHospitalAddress} • Phone: ${safeHospitalPhone}</p>
    </div>
    <div style="text-align: right;">
      <span class="badge">TELEMEDICINE CONSULTATION</span>
      <p style="font-size: 11px; color: #64748b; margin: 6px 0 0 0;">Rx ID: ${safeRxId}<br>Date: ${safeConsultDateStr}</p>
    </div>
  </div>

  <div class="grid">
    <div class="card">
      <div class="card-title">Consulting Physician</div>
      <p class="card-name">${safeDoctorName}</p>
      <p class="card-meta">${safeDoctorQualification} • ${safeDoctorSpecialization}</p>
      <p class="card-meta">Reg No: ${safeDoctorLicense}</p>
    </div>
    <div class="card">
      <div class="card-title">Patient Details</div>
      <p class="card-name">${safePatientName}</p>
      <p class="card-meta">Contact: ${safePatientPhone}</p>
      <p class="card-meta">Age: ${safePatientAge} • Gender: ${safePatientGender}</p>
    </div>
  </div>

  <div class="section-title">Clinical Findings & Diagnosis</div>
  <div style="background: #eff6ff; border: 1px solid #bfdbfe; padding: 12px; border-radius: 8px; font-weight: 600; color: #1e3a8a;">
    ${safeDiagnosis}
  </div>

  ${vitalsParts.length > 0 ? `
  <div class="section-title">Recorded Vitals</div>
  <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 10px; border-radius: 8px; font-size: 12px; color: #334155;">
    ${vitalsParts.map(vp => escapeHtml(vp)).join(' &nbsp;•&nbsp; ')}
  </div>` : ''}

  <div class="section-title">Prescribed Medications</div>
  <table class="table">
    <thead>
      <tr>
        <th>#</th>
        <th>Medicine & Dosage</th>
        <th>Frequency</th>
        <th>Duration</th>
        <th>Instructions</th>
      </tr>
    </thead>
    <tbody>
      ${prescription?.items && prescription.items.length > 0 ? prescription.items.map((item, i) => `
        <tr>
          <td>${i + 1}</td>
          <td><b>${escapeHtml(item.medicineName)}</b> <span style="color:#64748b; font-size:11px;">(${escapeHtml(item.dosageForm)}${item.strength ? ' ' + escapeHtml(item.strength) : ''})</span></td>
          <td>${escapeHtml(item.frequency)}</td>
          <td>${Number(item.durationDays) || 1} day(s)</td>
          <td>${escapeHtml(item.timing || 'AFTER_FOOD')}${item.instructions ? ' • ' + escapeHtml(item.instructions) : ''}</td>
        </tr>
      `).join('') : `
        <tr>
          <td colspan="5" style="text-align: center; color: #94a3b8; padding: 20px;">No oral medications prescribed during this consultation.</td>
        </tr>
      `}
    </tbody>
  </table>

  <div class="section-title">Advice & Instructions</div>
  <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 8px; font-size: 12px;">
    ${safeAdvice}
    ${safeFollowUp ? `<br><br><b>${safeFollowUp}</b>` : ''}
    ${prescription?.suggestPhysicalFollowUp ? `
      <div style="margin-top: 10px; padding: 10px 12px; background: #eff6ff; border: 1.5px solid #3b82f6; border-radius: 6px;">
        <span style="color: #1d4ed8; font-weight: 700; font-size: 12px;">🏥 In-Person Physical Follow-up at Hospital Recommended</span>
        ${safePhysicalFollowUpReason ? `<div style="color: #1e40af; font-size: 11px; margin-top: 3px;"><b>Reason:</b> ${safePhysicalFollowUpReason}</div>` : ''}
      </div>
    ` : ''}
  </div>

  <div class="sig-area">
    <div>
      <p style="font-size: 11px; color: #10b981; font-weight: 700; margin: 0 0 2px 0;">✓ DIGITALLY AUTHORIZED</p>
      <p style="font-size: 12px; color: #64748b; margin: 0;">Prescription valid under National Telemedicine Practice Guidelines.</p>
    </div>
    <div style="text-align: right;">
      ${safeSignature ? `<img src="${safeSignature}" class="sig-img" alt="Doctor Signature" /><br>` : ''}
      <b style="font-size: 13px; color: #0f172a;">${safeDoctorName}</b>
      <p style="font-size: 11px; color: #64748b; margin: 2px 0 0 0;">Reg: ${safeDoctorLicense}</p>
    </div>
  </div>

  <div class="footer">
    This is an officially signed electronic prescription generated via MediQuee Healthcare Network.
  </div>
</body>
</html>`;

    const uploadResult = await storageService.uploadFile('reports', safeFileName, Buffer.from(htmlContent, 'utf8'), 'text/html; charset=utf-8');
    const prescriptionFileUrl = uploadResult.fileUrl;

    // 5. Create or Update PatientReport in database
    const reportTitle = `E-Prescription - ${doctorName}`;
    const reportDate = consultDateStr;

    // Check if report already exists for this booking/title
    const existingReport = await prisma.patientReport.findFirst({
      where: {
        userId: targetUserId,
        title: reportTitle,
        date: reportDate
      }
    });

    let patientReport;
    if (existingReport) {
      patientReport = await prisma.patientReport.update({
        where: { id: existingReport.id },
        data: {
          hospital: hospitalName,
          doctor: doctorName,
          status: 'Prescribed',
          statusColor: 'text-emerald-700 bg-emerald-100/70',
          summary,
          fileUrl: prescriptionFileUrl,
          updatedAt: new Date()
        }
      });
    } else {
      patientReport = await prisma.patientReport.create({
        data: {
          userId: targetUserId,
          title: reportTitle,
          hospital: hospitalName,
          doctor: doctorName,
          date: reportDate,
          pages: '1 page',
          status: 'Prescribed',
          statusColor: 'text-emerald-700 bg-emerald-100/70',
          iconName: 'FileText',
          iconColor: 'text-blue-600',
          bg: 'bg-blue-50',
          summary,
          fileUrl: prescriptionFileUrl,
        }
      });
    }

    // 6. Push notification to the patient
    try {
      await prisma.notification.create({
        data: {
          userId: targetUserId,
          title: 'Official E-Prescription Received',
          message: `${doctorName} from ${hospitalName} has sent your official digital prescription. View and download it in your Reports.`,
          type: 'PRESCRIPTION',
          read: false
        }
      });
    } catch (notifErr) {
      console.error('Failed to create prescription notification:', notifErr);
    }

    res.status(200).json({
      success: true,
      message: 'Prescription sent to patient reports successfully',
      data: {
        reportId: patientReport.id,
        patientName: booking.patientName,
        sentAt: new Date().toISOString()
      }
    });
  } catch (error) {
    next(error);
  }
};

