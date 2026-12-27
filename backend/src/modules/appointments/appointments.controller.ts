import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { Prisma, Role, BookingStatus } from '@prisma/client';
import { sendNotification } from '../notifications/notifications.service';
import { checkAndExpireDoctorOverrides } from '../doctors/doctor-override.service';
import { maskPhoneNumber, maskTrailingPhoneNumber } from '../../utils/phoneCrypto';
import { buildInitialBookingFinancials, isPayAtHospitalMethod } from '../../utils/paymentMode';

export const createAppointment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const patientId = req.user!.id;
    const {
      hospitalId,
      doctorId,
      departmentId,
      diseaseId,
      conditionId,
      date,
      timeSlot,
      slotTime,
      patientName,
      patientPhone,
      patientAge,
      patientGender,
      reason,
      opType,
      fee,
      paymentMethod,
      paymentMode
    } = req.body;

    const requestedSlot = (timeSlot || slotTime || '').trim();

    if (!hospitalId || !doctorId || !date || !requestedSlot) {
      return res.status(400).json({
        success: false,
        error: { code: 'BAD_REQUEST', message: 'hospitalId, doctorId, date, and timeSlot/slotTime are required.' }
      });
    }

    const actualConditionId = conditionId || diseaseId;

    // Run in a transaction for atomicity and double-booking protection
    const result = await prisma.$transaction(async (tx) => {
      // 1. Verify patient exists
      const patient = await tx.user.findUnique({
        where: { id: patientId }
      });
      if (!patient) {
        throw { status: 401, code: 'UNAUTHORIZED', message: 'User account not found' };
      }

      // 2. Verify hospital exists and is approved/verified
      const hospital = await tx.hospital.findUnique({
        where: { id: hospitalId }
      });
      if (!hospital) {
        throw { status: 404, code: 'NOT_FOUND', message: 'Hospital not found' };
      }
      if (hospital.verificationStatus !== 'APPROVED') {
        throw { status: 400, code: 'BAD_REQUEST', message: 'Target hospital is inactive, suspended, or unapproved' };
      }

      // 3. Verify doctor exists and has role DOCTOR
      await checkAndExpireDoctorOverrides(doctorId);

      const doctor = await tx.user.findFirst({
        where: {
          id: doctorId,
          role: Role.DOCTOR,
          active: true
        }
      });
      if (!doctor) {
        throw { status: 404, code: 'NOT_FOUND', message: 'Doctor not found or inactive' };
      }

      if (doctor.inactiveUntil && new Date(doctor.inactiveUntil) > new Date()) {
        throw {
          status: 400,
          code: 'DOCTOR_UNAVAILABLE',
          message: 'Doctor is currently unavailable for consultations. Please select another doctor or try again later.'
        };
      }

      // 4. Verify doctor belongs to the specified hospital
      if (doctor.hospitalId !== hospitalId) {
        throw {
          status: 400,
          code: 'BAD_REQUEST',
          message: 'Selected doctor does not belong to the selected hospital'
        };
      }

      // 5. Verify condition/disease if provided
      let validConditionId: string | null = null;
      if (actualConditionId) {
        const condition = await tx.platformCondition.findUnique({
          where: { id: actualConditionId }
        });
        if (!condition) {
          throw { status: 400, code: 'BAD_REQUEST', message: 'Invalid disease / condition selected' };
        }
        validConditionId = condition.id;
        
        // 5b. STRICT DISEASE-DRIVEN VALIDATION
        // Verify doctor belongs to a department that matches the disease's specialty
        if (doctor.departmentId) {
          const doctorDept = await tx.department.findUnique({
            where: { id: doctor.departmentId }
          });
          if (!doctorDept || doctorDept.specialtyId !== condition.specialtyId) {
            throw { status: 400, code: 'BAD_REQUEST', message: 'Doctor is not a specialist for the selected disease' };
          }
        } else {
           throw { status: 400, code: 'BAD_REQUEST', message: 'Doctor is not assigned to any specialty department' };
        }
      }

      // 6. Resolve department
      let resolvedDepartmentId = departmentId;
      if (resolvedDepartmentId) {
        const dept = await tx.department.findFirst({
          where: { id: resolvedDepartmentId, hospitalId }
        });
        if (!dept) {
          throw { status: 400, code: 'BAD_REQUEST', message: 'Invalid department for this hospital' };
        }
      } else if (doctor.departmentId) {
        resolvedDepartmentId = doctor.departmentId;
      } else {
        // Find any department in hospital, or default first
        const firstDept = await tx.department.findFirst({
          where: { hospitalId }
        });
        if (firstDept) {
          resolvedDepartmentId = firstDept.id;
        } else {
          // If hospital has no department, look for General Medicine or create one linked to General specialty
          const genSpec = await tx.platformSpecialty.findFirst({
            where: { name: { contains: 'General Medicine', mode: 'insensitive' } }
          }) || await tx.platformSpecialty.findFirst();

          if (!genSpec) {
            throw { status: 500, code: 'SERVER_ERROR', message: 'No clinical specialty configured' };
          }

          const createdDept = await tx.department.create({
            data: {
              hospitalId,
              name: 'General Medicine',
              code: 'GEN',
              specialtyId: genSpec.id
            }
          });
          resolvedDepartmentId = createdDept.id;
        }
      }

      // 7. Parse and validate date and strictly validate against current time
      const appointmentDateStr = typeof date === 'string' && date.includes('T') ? date.split('T')[0] : date;
      const appointmentDate = new Date(appointmentDateStr);
      if (isNaN(appointmentDate.getTime())) {
        throw { status: 400, code: 'INVALID_DATE', message: 'Invalid appointment date format' };
      }
      
      const [reqHStr, reqMStr] = requestedSlot.split(' ')[0].split(':');
      const reqPeriod = requestedSlot.split(' ')[1];
      let reqH = parseInt(reqHStr, 10);
      const reqM = parseInt(reqMStr, 10);
      
      if (reqPeriod === 'PM' && reqH !== 12) reqH += 12;
      if (reqPeriod === 'AM' && reqH === 12) reqH = 0;
      
      const paddedH = reqH.toString().padStart(2, '0');
      const paddedM = reqM.toString().padStart(2, '0');
      const slotDateTimeStr = `${appointmentDateStr}T${paddedH}:${paddedM}:00+05:30`;
      const slotDateTime = new Date(slotDateTimeStr);
      
      const now = new Date();
      if (slotDateTime <= now) {
        throw { status: 400, code: 'SLOT_EXPIRED', message: 'This appointment slot has already passed. Please select another available slot.' };
      }

      const startOfDay = new Date(appointmentDate);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(appointmentDate);
      endOfDay.setHours(23, 59, 59, 999);

      // 7b. Verify doctor schedule and slot boundaries
      const dayName = appointmentDate.toLocaleDateString('en-US', { weekday: 'long' });
      const schedule = await tx.doctorSchedule.findFirst({
        where: {
          doctorId,
          dayOfWeek: { equals: dayName, mode: 'insensitive' }
        }
      });

      let effectiveSchedule = schedule;
      if (!effectiveSchedule) {
        const anyScheduleCount = await tx.doctorSchedule.count({ where: { doctorId } });
        if (anyScheduleCount === 0 && dayName.toLowerCase() !== 'sunday') {
          effectiveSchedule = {
            isAvailable: true,
            startTime: '09:00',
            endTime: '17:00',
            videoStartTime: '14:00',
            videoEndTime: '18:00',
          } as any;
        }
      }

      if (!effectiveSchedule || !effectiveSchedule.isAvailable) {
        throw { status: 400, code: 'BAD_REQUEST', message: 'Doctor is not available on this day' };
      }

      const isVideoReq = opType === 'Video Consultation' || opType === 'VIDEO_CONSULTATION';
      const startBound = isVideoReq && effectiveSchedule.videoStartTime ? effectiveSchedule.videoStartTime : effectiveSchedule.startTime;
      const endBound = isVideoReq && effectiveSchedule.videoEndTime ? effectiveSchedule.videoEndTime : effectiveSchedule.endTime;

      const reqMinutes = reqH * 60 + reqM;

      const [startH, startM] = startBound.split(':');
      const startMinutes = parseInt(startH) * 60 + parseInt(startM);
      
      const [endH, endM] = endBound.split(':');
      const endMinutes = parseInt(endH) * 60 + parseInt(endM);

      if (reqMinutes < startMinutes || reqMinutes >= endMinutes) {
         throw { status: 400, code: 'BAD_REQUEST', message: 'Invalid time slot for the selected consultation type' };
      }

      // Release any prior unpaid PENDING draft(s) for this same patient on this day
      // (so backing out at payment screen never blocks re-selecting the same or another slot)
      const patientPendingDrafts = await tx.oPBooking.findMany({
        where: {
          patientId,
          appointmentDate: {
            gte: startOfDay,
            lte: endOfDay
          },
          status: 'PENDING'
        },
        select: { id: true }
      });

      if (patientPendingDrafts.length > 0) {
        const draftIds = patientPendingDrafts.map((d) => d.id);
        const paidDrafts = await tx.paymentTransaction.findMany({
          where: {
            bookingId: { in: draftIds },
            status: 'PAID'
          },
          select: { bookingId: true }
        });
        const paidDraftSet = new Set(paidDrafts.map((p) => p.bookingId));
        const unpaidDraftIds = draftIds.filter((draftId) => !paidDraftSet.has(draftId));

        if (unpaidDraftIds.length > 0) {
          await tx.paymentTransaction.updateMany({
            where: {
              bookingId: { in: unpaidDraftIds },
              status: 'CREATED'
            },
            data: {
              status: 'CANCELLED',
              failureReason: 'Superseded by new slot selection'
            }
          });
          await tx.oPBooking.deleteMany({
            where: {
              id: { in: unpaidDraftIds },
              status: 'PENDING'
            }
          });
        }
      }

      const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);

      // 8a. Double-booking check: same user (confirmed bookings only, unpaid PENDING drafts were cleared above)
      const existingUserConflict = await tx.oPBooking.findFirst({
        where: {
          patientId,
          OR: [
            { timeSlot: requestedSlot },
            { slotTime: requestedSlot }
          ],
          appointmentDate: {
            gte: startOfDay,
            lte: endOfDay
          },
          status: {
            notIn: ['CANCELLED', 'PENDING']
          }
        }
      });

      if (existingUserConflict) {
        throw {
          status: 409,
          code: 'USER_CONFLICT',
          message: `You already have an appointment at ${requestedSlot} on ${appointmentDateStr}. Please select another time.`
        };
      }

      // 8b. Double-booking check: verify slot is not already taken by someone else
      const existingConflict = await tx.oPBooking.findFirst({
        where: {
          doctorId,
          OR: [
            { timeSlot: requestedSlot },
            { slotTime: requestedSlot }
          ],
          appointmentDate: {
            gte: startOfDay,
            lte: endOfDay
          },
          AND: [
            {
              OR: [
                { status: { notIn: ['CANCELLED', 'PENDING'] } },
                { status: 'PENDING', createdAt: { gte: twoMinutesAgo } }
              ]
            }
          ]
        }
      });

      if (existingConflict) {
        throw {
          status: 409,
          code: 'SLOT_BOOKED',
          message: 'This slot has already been booked. Please choose another slot.'
        };
      }

      const hospitalConfig = await tx.hospital.findUnique({ where: { id: hospitalId }, select: { hospitalShare: true } });
      const hospitalSharePct = hospitalConfig?.hospitalShare ?? 80.0;
      const rawDoctorFee = doctor.consultationFee !== null && doctor.consultationFee !== undefined
        ? Number(doctor.consultationFee)
        : 500;
      const feeAmount = !isNaN(rawDoctorFee) && rawDoctorFee >= 0 ? rawDoctorFee : 500;
      const financials = buildInitialBookingFinancials({
        grossAmount: feeAmount,
        hospitalSharePct,
        rawPaymentMethod: paymentMethod || paymentMode,
      });
      const initialStatus = financials.isImmediateConfirm ? 'WAITING' : 'PENDING';

      // 9. Create appointment (WAITING immediately when free or Pay at Hospital, else PENDING until online payment)
      const newBooking = await tx.oPBooking.create({
        data: {
          hospitalId,
          departmentId: resolvedDepartmentId,
          doctorId,
          patientId,
          conditionId: validConditionId,
          patientName: (patientName || req.user!.name || patient.name || 'Patient').trim(),
          patientPhone: patientPhone || req.user!.phone || patient.phone || null,
          patientAge: patientAge ? parseInt(patientAge, 10) : null,
          patientGender: patientGender || patient.gender || null,
          timeSlot: requestedSlot,
          slotTime: requestedSlot,
          reason: reason ? reason.trim() : null,
          opType: opType || 'Normal',
          status: initialStatus,
          appointmentDate,
          fee: feeAmount,
          payoutEligible: financials.payoutEligible,
          paymentStatus: financials.paymentStatus,
          paymentMethod: financials.paymentMethod,
          hospitalSharePercentage: financials.hospitalSharePercentage,
          mediqueeCommissionPercentage: financials.mediqueeCommissionPercentage,
          hospitalAmount: financials.hospitalAmount,
          mediqueeAmount: financials.mediqueeAmount
        },
        include: {
          hospital: {
            select: { id: true, name: true, city: true, addressLine1: true, contactPhone: true }
          },
          doctor: {
            select: { id: true, name: true, designation: true, avatar: true }
          },
          department: {
            select: { id: true, name: true }
          },
          condition: {
            select: { id: true, name: true, description: true }
          }
        }
      });

      const isVideoBooking = (newBooking.opType || '').toLowerCase().includes('video');
      if (financials.isImmediateConfirm && isVideoBooking) {
        await tx.videoConsultation.upsert({
          where: { bookingId: newBooking.id },
          create: {
            bookingId: newBooking.id,
            roomName: `room-${newBooking.id}`,
            status: 'SCHEDULED',
            scheduledDate: newBooking.appointmentDate
          },
          update: {
            status: 'SCHEDULED'
          }
        });
      }

      return newBooking;
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    });

    const isImmediatelyConfirmed = result.status !== 'PENDING';

    // Notify hospital, patient & trigger WhatsApp immediately when fee <= 0 or Pay at Hospital.
    // Online paid bookings dispatch confirmations via PaymentsService after payment verification.
    if (isImmediatelyConfirmed) {
      const isVideo = result.opType?.toLowerCase().includes('video');
      // Broadcast real-time notification to hospital reception & assigned doctor
      sendNotification({
        hospitalId: result.hospitalId,
        userId: result.doctorId,
        title: isVideo ? 'New Video Consultation' : 'New OP Appointment',
        message: `Patient ${result.patientName} booked with Dr. ${result.doctor.name} (${result.department.name}) at ${result.timeSlot}`,
        type: 'appointment',
        metadata: {
          appointmentId: result.id,
          patientName: result.patientName,
          doctorName: result.doctor.name,
          departmentName: result.department.name,
          timeSlot: result.timeSlot,
          date: result.appointmentDate,
          targetRoles: ['RECEPTIONIST', 'HOSPITAL_ADMIN', 'DOCTOR']
        },
        targetRoles: ['RECEPTIONIST', 'HOSPITAL_ADMIN', 'DOCTOR']
      }).catch(console.error);

      // Send notification to the patient
      const displayDate = new Date(result.appointmentDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
      sendNotification({
        hospitalId: null, // Patient notification
        userId: result.patientId,
        title: 'Booking Confirmed',
        message: `Your ${isVideo ? 'video ' : ''}consultation with Dr. ${result.doctor.name} is confirmed for ${displayDate} at ${result.timeSlot}.`,
        type: 'BOOKING_CONFIRMED',
        metadata: { 
          bookingId: result.id, 
          type: isVideo ? 'VIDEO' : 'OP',
          targetRoles: ['PATIENT']
        },
        targetRoles: ['PATIENT']
      }).catch(console.error);

      // Trigger Meta WhatsApp appointment confirmation (Patient & Staff)
      const { WhatsAppNotificationService } = await import('../whatsapp/whatsapp-notifications.service');
      WhatsAppNotificationService.sendAppointmentConfirmation(result.id).catch(console.error);
    }

    res.status(201).json({
      success: true,
      data: {
        id: result.id,
        appointmentId: result.id,
        hospitalId: result.hospitalId,
        hospitalName: result.hospital.name,
        hospitalAddress: result.hospital.addressLine1 || result.hospital.city,
        doctorId: result.doctorId,
        doctorName: result.doctor.name,
        departmentId: result.departmentId,
        departmentName: result.department.name,
        conditionId: result.conditionId,
        diseaseName: result.condition?.name || null,
        patientId: result.patientId,
        patientName: result.patientName,
        patientPhone: result.patientPhone,
        date: result.appointmentDate.toISOString().split('T')[0],
        timeSlot: result.timeSlot,
        status: result.status,
        opType: result.opType,
        fee: result.fee,
        paymentStatus: result.paymentStatus,
        paymentMethod: result.paymentMethod,
        payoutEligible: result.payoutEligible,
        reason: result.reason,
        createdAt: result.createdAt
      }
    });
  } catch (error: any) {
    if (error.status) {
      return res.status(error.status).json({
        success: false,
        error: { code: error.code || 'BAD_REQUEST', message: error.message }
      });
    }
    next(error);
  }
};

const calculateAgeFromDob = (dob?: Date | string | null): number | null => {
  if (!dob) return null;
  const d = new Date(dob);
  if (isNaN(d.getTime())) return null;
  const age = new Date().getFullYear() - d.getFullYear();
  return age > 0 && age < 125 ? age : null;
};

const formatDateIST = (date?: Date | string | null): string => {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
};

const fetchHospitalPatientHistory = async (
  hospitalId: string,
  patientId?: string | null,
  patientPhone?: string | null,
  patientName?: string | null
) => {
  const identityConditions: any[] = [];
  if (patientId) identityConditions.push({ patientId });
  if (patientPhone) identityConditions.push({ patientPhone });
  if (patientName) identityConditions.push({ patientName: { equals: patientName, mode: 'insensitive' } });

  if (identityConditions.length === 0) {
    return { pastBookings: [], prescriptions: [], doctorLabOrders: [], pastVisits: [] };
  }

  const pastBookings = await prisma.oPBooking.findMany({
    where: {
      hospitalId,
      OR: identityConditions
    },
    include: {
      doctor: { select: { id: true, name: true, designation: true, avatar: true, specialization: true } },
      department: { select: { id: true, name: true } },
      condition: { select: { id: true, name: true } },
      vitals: true,
      prescription: { include: { items: true } },
      labOrders: {
        include: {
          test: { include: { platformTest: true } }
        }
      }
    },
    orderBy: { appointmentDate: 'desc' }
  });

  const prescriptions = pastBookings
    .filter((b: any) => b.prescription)
    .map((b: any) => ({
      id: b.prescription.id,
      bookingId: b.id,
      date: formatDateIST(b.appointmentDate),
      doctor: b.doctor?.name || 'Doctor',
      diagnosis: b.prescription.diagnosis,
      clinicalNotes: b.prescription.clinicalNotes,
      generalAdvice: b.prescription.generalAdvice,
      followUpDate: b.prescription.followUpDate,
      suggestPhysicalFollowUp: b.prescription.suggestPhysicalFollowUp,
      physicalFollowUpReason: b.prescription.physicalFollowUpReason,
      items: b.prescription.items || []
    }));

  const doctorLabOrders = pastBookings.flatMap((b: any) =>
    (b.labOrders || []).map((lo: any) => ({
      id: lo.id,
      bookingId: b.id,
      bookingDate: formatDateIST(b.appointmentDate),
      doctorName: b.doctor?.name || 'Doctor',
      testId: lo.testId,
      testName: lo.test?.platformTest?.name || 'Diagnostic Lab Investigation',
      category: lo.test?.platformTest?.specimenType || 'General Lab',
      price: lo.test?.price || 0,
      createdAt: lo.createdAt
    }))
  );

  const pastVisits = (pastBookings as any[]).map(v => ({
    id: v.id,
    date: formatDateIST(v.appointmentDate),
    time: v.slotTime || v.timeSlot || '10:00 AM',
    doctor: v.doctor?.name || 'Doctor',
    department: v.department?.name || 'General Medicine',
    diagnosis: v.prescription?.diagnosis || v.condition?.name || v.opType || 'General Consultation',
    reason: v.reason || undefined,
    opType: v.opType || 'OP Visit',
    status: v.status,
    fee: v.fee,
    hasVitals: !!v.vitals,
    vitals: v.vitals || null,
    hasPrescription: !!v.prescription,
    prescription: v.prescription || null
  }));

  return { pastBookings, prescriptions, doctorLabOrders, pastVisits };
};

export const getAppointmentById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawId = (req.params.id as string || '').trim();
    const userId = req.user!.id;
    const userRole = req.user!.role;
    const userHospitalId = req.user!.hospitalId;

    if (!rawId) {
      return res.status(400).json({
        success: false,
        error: { code: 'BAD_REQUEST', message: 'Appointment or patient ID is required' }
      });
    }

    const isExplicitLabPrefix = /^LB-?/i.test(rawId);
    const isExplicitNursingPrefix = /^HN-?/i.test(rawId);
    const cleanId = rawId.replace(/^(OP|LB|HN)-?/i, '');
    const isFullUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId);
    const isPatientViewer = userRole === Role.PATIENT || (!userHospitalId && userRole !== Role.SUPER_ADMIN);
    const tenantScopeFilter = userRole === Role.SUPER_ADMIN
      ? {}
      : userHospitalId
        ? { hospitalId: userHospitalId }
        : { patientId: userId };

    let booking = null;
    const includeRelations = {
      hospital: {
        select: { id: true, name: true, city: true, area: true, state: true, pincode: true, latitude: true, longitude: true, addressLine1: true, contactPhone: true, registrationNumber: true }
      },
      doctor: {
        select: { 
          id: true, 
          name: true, 
          designation: true, 
          avatar: true,
          licenseNumber: true,
          specialization: true,
          qualification: true,
          digitalSignature: true
        }
      },
      department: {
        select: { id: true, name: true }
      },
      condition: {
        select: { id: true, name: true, description: true }
      },
      patient: {
        select: { id: true, name: true, phone: true, dob: true, gender: true, avatar: true, address: true }
      },
      prescription: {
        include: {
          items: true
        }
      },
      vitals: true
    };

    if (!isExplicitLabPrefix && !isExplicitNursingPrefix) {
      if (isFullUuid) {
        booking = await prisma.oPBooking.findUnique({
          where: { id: cleanId },
          include: includeRelations
        });
      }

      if (!booking) {
        booking = await prisma.oPBooking.findFirst({
          where: {
            OR: [
              { id: { startsWith: cleanId.toLowerCase() } },
              { id: { startsWith: cleanId.toUpperCase() } },
              { id: { startsWith: cleanId } },
              { ...tenantScopeFilter, patientId: cleanId }
            ]
          },
          orderBy: { appointmentDate: 'desc' },
          include: includeRelations
        });
      }
    }

    // Fallback 1: Resolve Diagnostic Lab / Home Sample Collection booking
    if (!booking && !isExplicitNursingPrefix) {
      const labInclude = {
        hospital: {
          select: { id: true, name: true, city: true, addressLine1: true, contactPhone: true, registrationNumber: true }
        },
        patient: {
          select: { id: true, name: true, phone: true, email: true, dob: true, gender: true, avatar: true, address: true }
        },
        items: {
          include: {
            labTest: {
              include: {
                platformTest: { include: { department: true } }
              }
            }
          }
        }
      };

      let labBooking = null;
      if (isFullUuid && !isExplicitLabPrefix) {
        labBooking = await prisma.labBooking.findUnique({
          where: { id: cleanId },
          include: labInclude
        });
      }

      if (!labBooking) {
        labBooking = await prisma.labBooking.findFirst({
          where: {
            OR: [
              { id: { startsWith: cleanId.toLowerCase() } },
              { id: { startsWith: cleanId.toUpperCase() } },
              { id: { startsWith: cleanId } },
              { ...tenantScopeFilter, patientId: cleanId }
            ]
          },
          orderBy: { createdAt: 'desc' },
          include: labInclude
        });
      }

      if (labBooking) {
        const isPatient = labBooking.patientId === userId;
        const isHospitalStaff = Boolean(userHospitalId && labBooking.hospitalId === userHospitalId);
        const isSuperAdmin = userRole === Role.SUPER_ADMIN;

        if (!isPatient && !isHospitalStaff && !isSuperAdmin) {
          return res.status(403).json({
            success: false,
            error: { code: 'FORBIDDEN', message: 'You are not authorized to view this lab booking.' }
          });
        }

        const isHomeSample = labBooking.bookingType === 'HOME_COLLECTION';
        const testNames = (labBooking.items || [])
          .map((item: any) => item.labTest?.platformTest?.name)
          .filter(Boolean);
        const primaryTestName = testNames[0] || (isHomeSample ? 'Home Sample Collection' : 'Diagnostic Lab Test');
        const deptName = labBooking.items?.[0]?.labTest?.platformTest?.department?.name || 'Diagnostic Laboratory';

        const history = await fetchHospitalPatientHistory(
          labBooking.hospitalId,
          labBooking.patientId,
          labBooking.patient?.phone,
          labBooking.patient?.name
        );

        const latestPastOp = (history.pastBookings as any[]).find(b => b.patientAge || b.patientGender);
        const resolvedAge = latestPastOp?.patientAge || calculateAgeFromDob(labBooking.patient?.dob);
        const resolvedGender = latestPastOp?.patientGender || labBooking.patient?.gender || null;
        const latestVitals = (history.pastBookings as any[]).find(b => b.vitals)?.vitals || null;

        return res.json({
          success: true,
          data: {
            id: labBooking.id,
            appointmentId: labBooking.id,
            recordType: isHomeSample ? 'HOME_SAMPLE' : 'LAB',
            bookingCategory: isHomeSample ? 'home_sample' : 'lab',
            hospitalId: labBooking.hospitalId,
            hospitalName: labBooking.hospital?.name || 'MediQuee Partner Lab',
            hospitalAddress: labBooking.hospital?.addressLine1 || labBooking.hospital?.city,
            hospitalPhone: labBooking.hospital?.contactPhone
              ? (isPatientViewer ? maskPhoneNumber(labBooking.hospital.contactPhone) : labBooking.hospital.contactPhone)
              : undefined,
            doctorId: null,
            doctorName: primaryTestName,
            doctorDesignation: isHomeSample ? 'Home Sample Collection' : 'Diagnostic Laboratory',
            doctorSpecialization: testNames.length > 1 ? `${testNames.length} Diagnostic Tests` : deptName,
            doctorAvatar: null,
            departmentId: null,
            departmentName: deptName,
            conditionId: null,
            diseaseName: testNames.join(', ') || primaryTestName,
            patientId: labBooking.patientId,
            patientName: labBooking.patient?.name || 'Patient',
            patientPhone: userRole === Role.NURSE ? maskTrailingPhoneNumber(labBooking.patient?.phone) : (labBooking.patient?.phone || ''),
            patientAge: resolvedAge,
            patientGender: resolvedGender,
            place: labBooking.collectionAddress || labBooking.patient?.address || null,
            isWalkIn: labBooking.bookingType === 'WALK_IN',
            tokenNumber: null,
            date: formatDateIST(labBooking.collectionDate || labBooking.createdAt),
            timeSlot: labBooking.collectionTimeSlot || '10:00 AM',
            slotTime: labBooking.collectionTimeSlot || '10:00 AM',
            status: labBooking.status,
            opType: isHomeSample ? 'Home Sample Collection' : 'Diagnostic Lab Test',
            fee: labBooking.totalAmount || 0,
            reason: labBooking.collectionAddress
              ? `Collection Address: ${labBooking.collectionAddress}`
              : (testNames.join(', ') || 'Diagnostic Lab Test'),
            createdAt: labBooking.createdAt,
            prescription: null,
            vitals: null,
            latestVitals,
            prescriptions: history.prescriptions,
            doctorLabOrders: history.doctorLabOrders,
            pastVisits: history.pastVisits,
            labBookingDetails: {
              id: labBooking.id,
              bookingType: labBooking.bookingType,
              status: labBooking.status,
              collectionAddress: labBooking.collectionAddress,
              collectionDate: formatDateIST(labBooking.collectionDate || labBooking.createdAt),
              collectionTimeSlot: labBooking.collectionTimeSlot,
              phlebotomistName: labBooking.phlebotomistName,
              phlebotomistPhone: labBooking.phlebotomistPhone,
              sampleCollectedAt: labBooking.sampleCollectedAt,
              reportUrl: labBooking.reportUrl,
              totalAmount: labBooking.totalAmount,
              homeCollectionFee: labBooking.homeCollectionFee,
              paymentStatus: (labBooking as any).paymentStatus || (labBooking.status === 'PAYMENT_PENDING' ? 'PENDING' : 'PAID'),
              paymentMethod: (labBooking as any).paymentMethod || null,
              payoutEligible: (labBooking as any).payoutEligible ?? true,
              completedAt: labBooking.completedAt,
              items: (labBooking.items || []).map((item: any) => ({
                id: item.id,
                testId: item.labTestId,
                name: item.labTest?.platformTest?.name || 'Diagnostic Test',
                category: item.labTest?.platformTest?.department?.name || 'Laboratory',
                sampleType: item.labTest?.platformTest?.specimenType || item.labTest?.sampleType || null,
                price: item.price || item.labTest?.price || 0
              }))
            }
          }
        });
      }
    }

    // Fallback 2: Resolve Home Nursing booking
    if (!booking && !isExplicitLabPrefix) {
      const nursingInclude = {
        hospital: {
          select: { id: true, name: true, city: true, addressLine1: true, contactPhone: true, registrationNumber: true }
        },
        service: true,
        nurse: {
          select: { id: true, name: true, phone: true, email: true, avatar: true }
        },
        user: {
          select: { id: true, name: true, phone: true, email: true, dob: true, gender: true, address: true }
        }
      };

      const nursingTenantFilter = userRole === Role.SUPER_ADMIN
        ? {}
        : userHospitalId
          ? { hospitalId: userHospitalId }
          : { userId };

      let nursingBooking = null;
      if (isFullUuid && !isExplicitNursingPrefix) {
        nursingBooking = await prisma.homeNursingBooking.findUnique({
          where: { id: cleanId },
          include: nursingInclude
        });
      }

      if (!nursingBooking) {
        nursingBooking = await prisma.homeNursingBooking.findFirst({
          where: {
            OR: [
              { bookingNumber: rawId },
              { bookingNumber: { endsWith: cleanId } },
              { id: { startsWith: cleanId.toLowerCase() } },
              { id: { startsWith: cleanId } },
              { ...nursingTenantFilter, userId: cleanId }
            ]
          },
          orderBy: { serviceDate: 'desc' },
          include: nursingInclude
        });
      }

      if (nursingBooking) {
        const isPatient = nursingBooking.userId === userId;
        const isHospitalStaff = Boolean(userHospitalId && nursingBooking.hospitalId === userHospitalId);
        const isNurse = nursingBooking.nurseId === userId;
        const isSuperAdmin = userRole === Role.SUPER_ADMIN;

        if (!isPatient && !isHospitalStaff && !isNurse && !isSuperAdmin) {
          return res.status(403).json({
            success: false,
            error: { code: 'FORBIDDEN', message: 'You are not authorized to view this home nursing booking.' }
          });
        }

        const history = await fetchHospitalPatientHistory(
          nursingBooking.hospitalId,
          nursingBooking.userId,
          nursingBooking.patientPhone || nursingBooking.user?.phone,
          nursingBooking.patientName
        );

        const resolvedAge = nursingBooking.patientAge || calculateAgeFromDob(nursingBooking.user?.dob);
        const resolvedGender = nursingBooking.patientGender || nursingBooking.user?.gender || null;
        const latestVitals = (history.pastBookings as any[]).find(b => b.vitals)?.vitals || null;

        return res.json({
          success: true,
          data: {
            id: nursingBooking.id,
            appointmentId: nursingBooking.id,
            recordType: 'HOME_NURSING',
            bookingCategory: 'home_nursing',
            hospitalId: nursingBooking.hospitalId,
            hospitalName: nursingBooking.hospital?.name || 'MediQuee Partner Hospital',
            hospitalAddress: nursingBooking.hospital?.addressLine1 || nursingBooking.hospital?.city,
            hospitalPhone: nursingBooking.hospital?.contactPhone
              ? (isPatientViewer ? maskPhoneNumber(nursingBooking.hospital.contactPhone) : nursingBooking.hospital.contactPhone)
              : undefined,
            doctorId: nursingBooking.nurseId,
            doctorName: nursingBooking.nurse?.name ? `Nurse: ${nursingBooking.nurse.name}` : 'Unassigned Nurse',
            doctorDesignation: 'Home Nursing Care',
            doctorSpecialization: nursingBooking.service?.category || 'Home Nursing',
            doctorAvatar: nursingBooking.nurse?.avatar || null,
            departmentId: null,
            departmentName: nursingBooking.service?.category || 'Home Nursing',
            conditionId: null,
            diseaseName: nursingBooking.service?.name || 'Home Nursing Care',
            patientId: nursingBooking.userId,
            patientName: nursingBooking.patientName || nursingBooking.user?.name || 'Patient',
            patientPhone: userRole === Role.NURSE
              ? maskTrailingPhoneNumber(nursingBooking.patientPhone || nursingBooking.user?.phone)
              : (nursingBooking.patientPhone || nursingBooking.user?.phone || ''),
            patientAge: resolvedAge,
            patientGender: resolvedGender,
            place: nursingBooking.address || nursingBooking.user?.address || null,
            isWalkIn: false,
            tokenNumber: null,
            date: formatDateIST(nursingBooking.serviceDate),
            timeSlot: nursingBooking.timeSlot || '08:00 AM',
            slotTime: nursingBooking.timeSlot || '08:00 AM',
            status: nursingBooking.status,
            opType: 'Home Nursing',
            fee: nursingBooking.totalAmount || 0,
            reason: nursingBooking.notes || `Visit Address: ${nursingBooking.address}`,
            createdAt: nursingBooking.createdAt,
            prescription: null,
            vitals: null,
            latestVitals,
            prescriptions: history.prescriptions,
            doctorLabOrders: history.doctorLabOrders,
            pastVisits: history.pastVisits,
            nursingBookingDetails: {
              id: nursingBooking.id,
              bookingNumber: nursingBooking.bookingNumber,
              serviceName: nursingBooking.service?.name || 'Home Nursing Care',
              serviceCategory: nursingBooking.service?.category || null,
              duration: nursingBooking.duration || nursingBooking.service?.duration || null,
              address: nursingBooking.address,
              city: nursingBooking.city,
              pincode: nursingBooking.pincode,
              notes: nursingBooking.notes,
              nurse: nursingBooking.nurse
                ? (isPatientViewer
                    ? {
                        id: nursingBooking.nurse.id,
                        name: nursingBooking.nurse.name,
                        email: nursingBooking.nurse.email,
                        avatar: nursingBooking.nurse.avatar,
                      }
                    : nursingBooking.nurse)
                : null,
              totalAmount: nursingBooking.totalAmount,
              paymentStatus: nursingBooking.paymentStatus,
              paymentMethod: nursingBooking.paymentMethod,
              payoutEligible: nursingBooking.payoutEligible,
              status: nursingBooking.status
            }
          }
        });
      }
    }

    if (!booking) {
      return res.status(404).json({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Appointment or patient record not found' }
      });
    }

    // Authorization: patient owner, assigned doctor, hospital staff/doctor in the same hospital, or super admin
    const isPatient = booking.patientId === userId;
    const isHospitalStaff = Boolean(userHospitalId && booking.hospitalId === userHospitalId);
    const isDoctor = booking.doctorId === userId || (userRole === Role.DOCTOR && isHospitalStaff);
    const isSuperAdmin = userRole === Role.SUPER_ADMIN;

    if (!isPatient && !isHospitalStaff && !isDoctor && !isSuperAdmin) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You are not authorized to view this appointment.' }
      });
    }

    // Resolve patient age and gender with fallback across previous bookings or user profile
    let resolvedAge = booking.patientAge;
    let resolvedGender = booking.patientGender;

    if (!resolvedAge || !resolvedGender) {
      const otherBookingWithDemographics = await prisma.oPBooking.findFirst({
        where: {
          hospitalId: booking.hospitalId,
          id: { not: booking.id },
          AND: [
            {
              OR: [
                ...(booking.patientId ? [{ patientId: booking.patientId }] : []),
                ...(booking.patientPhone ? [{ patientPhone: booking.patientPhone }] : []),
                { patientName: { equals: booking.patientName, mode: 'insensitive' } }
              ]
            },
            {
              OR: [
                { patientAge: { not: null } },
                { patientGender: { not: null } }
              ]
            }
          ]
        },
        select: { patientAge: true, patientGender: true },
        orderBy: { appointmentDate: 'desc' }
      });

      if (!resolvedAge && otherBookingWithDemographics?.patientAge) {
        resolvedAge = otherBookingWithDemographics.patientAge;
      }
      if (!resolvedGender && otherBookingWithDemographics?.patientGender) {
        resolvedGender = otherBookingWithDemographics.patientGender;
      }

      if (!resolvedGender && booking.patient?.gender) {
        resolvedGender = booking.patient.gender;
      }
      if (!resolvedAge && booking.patient?.dob) {
        resolvedAge = calculateAgeFromDob(booking.patient.dob);
      }
    }

    const history = await fetchHospitalPatientHistory(
      booking.hospitalId,
      booking.patientId,
      booking.patientPhone,
      booking.patientName
    );
    const pastBookings = history.pastBookings;
    const prescriptions = history.prescriptions;
    const doctorLabOrders = history.doctorLabOrders;

    // Latest vitals across current booking or most recent past visit
    const latestVitals = booking.vitals || (pastBookings as any[]).find(b => b.vitals)?.vitals || null;

    // Calculate live queue position if waiting or in consultation
    let activeInConsultation: { id: string; token: string; patientName: string } | null = null;
    let queuePosition = 1;
    let totalWaitingInQueue = 0;

    const startOfAppt = new Date(booking.appointmentDate);
    startOfAppt.setHours(0, 0, 0, 0);
    const endOfAppt = new Date(booking.appointmentDate);
    endOfAppt.setHours(23, 59, 59, 999);

    const activeBooking = await prisma.oPBooking.findFirst({
      where: {
        doctorId: booking.doctorId,
        appointmentDate: { gte: startOfAppt, lte: endOfAppt },
        status: 'IN_CONSULTATION'
      },
      select: { id: true, patientName: true }
    });
    if (activeBooking) {
      activeInConsultation = {
        id: activeBooking.id,
        token: `OP-${activeBooking.id.substring(0, 6).toUpperCase()}`,
        patientName: activeBooking.patientName
      };
    }

    if (booking.status === 'WAITING') {
      const earlierWaiting = await prisma.oPBooking.count({
        where: {
          doctorId: booking.doctorId,
          appointmentDate: { gte: startOfAppt, lte: endOfAppt },
          status: 'WAITING',
          createdAt: { lt: booking.createdAt }
        }
      });
      queuePosition = earlierWaiting + 1;

      totalWaitingInQueue = await prisma.oPBooking.count({
        where: {
          doctorId: booking.doctorId,
          appointmentDate: { gte: startOfAppt, lte: endOfAppt },
          status: 'WAITING'
        }
      });
    }

    res.json({
      success: true,
      data: {
        id: booking.id,
        appointmentId: booking.id,
        recordType: (booking.opType || '').toLowerCase().includes('video') ? 'VIDEO' : 'OP',
        bookingCategory: (booking.opType || '').toLowerCase().includes('video') ? 'video' : 'ops',
        hospitalId: booking.hospitalId,
        hospitalName: booking.hospital.name,
        hospitalAddress: booking.hospital.addressLine1 || booking.hospital.city,
        hospitalFullAddress: [booking.hospital.addressLine1, booking.hospital.area, booking.hospital.city, booking.hospital.state, booking.hospital.pincode].filter(Boolean).join(', ') || booking.hospital.name,
        hospitalLatitude: booking.hospital.latitude ?? null,
        hospitalLongitude: booking.hospital.longitude ?? null,
        hospitalPhone: booking.hospital.contactPhone
          ? (isPatientViewer ? maskPhoneNumber(booking.hospital.contactPhone) : booking.hospital.contactPhone)
          : undefined,
        doctorId: booking.doctorId,
        doctorName: booking.doctor.name,
        doctorDesignation: booking.doctor.designation,
        doctorSpecialization: booking.doctor?.specialization || null,
        doctorAvatar: booking.doctor.avatar,
        departmentId: booking.departmentId,
        departmentName: booking.department.name,
        conditionId: booking.conditionId,
        diseaseName: booking.condition?.name || null,
        patientId: booking.patientId,
        patientName: booking.patientName,
        patientPhone: userRole === Role.NURSE ? maskTrailingPhoneNumber(booking.patientPhone) : booking.patientPhone,
        patientAge: resolvedAge,
        patientGender: resolvedGender,
        place: booking.place || booking.patient?.address || null,
        isWalkIn: booking.isWalkIn,
        tokenNumber: booking.tokenNumber,
        date: booking.appointmentDate.toISOString().split('T')[0],
        timeSlot: booking.timeSlot || booking.slotTime,
        slotTime: booking.slotTime || booking.timeSlot,
        status: booking.status,
        queuePosition,
        totalWaitingInQueue,
        activeInConsultation,
        opType: booking.opType,
        fee: booking.fee,
        paymentStatus: booking.paymentStatus,
        paymentMethod: booking.paymentMethod,
        payoutEligible: booking.payoutEligible,
        reason: booking.reason,
        createdAt: booking.createdAt,
        prescription: booking.prescription || null,
        vitals: booking.vitals || null,
        latestVitals,
        prescriptions,
        doctorLabOrders,
        doctorLicenseNumber: booking.doctor?.licenseNumber || null,
        doctorQualification: booking.doctor?.qualification || null,
        doctorDigitalSignature: booking.doctor?.digitalSignature || null,
        hospitalRegNumber: booking.hospital?.registrationNumber || null,
        pastVisits: history.pastVisits
      }
    });
  } catch (error) {
    next(error);
  }
};

export const updateAppointmentVitals = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawId = (req.params.id as string || '').trim();
    const cleanId = rawId.replace(/^OP-?/i, '');
    const hospitalId = req.user?.hospitalId;
    const userRole = req.user?.role as string | undefined;

    // Strict role and tenant isolation: Vitals can only be recorded by authenticated hospital staff
    if (!hospitalId && userRole !== 'SUPER_ADMIN') {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Hospital staff identification required' }
      });
    }

    const booking = await prisma.oPBooking.findFirst({
      where: {
        OR: [
          { id: cleanId },
          { id: { startsWith: cleanId } },
          { id: rawId }
        ],
        ...(userRole !== 'SUPER_ADMIN' ? { hospitalId: hospitalId! } : {})
      }
    });

    if (!booking) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Appointment not found' } });
    }

    const {
      systolicBp,
      diastolicBp,
      pulseRate,
      bodyTemperature,
      respiratoryRate,
      spo2,
      weightKg,
      heightCm
    } = req.body;

    const parseNum = (val: any) => {
      if (val === null || val === undefined || val === '') return null;
      const n = Number(val);
      return isNaN(n) ? null : n;
    };

    const vitals = await prisma.patientVitals.upsert({
      where: { bookingId: booking.id },
      create: {
        bookingId: booking.id,
        patientId: booking.patientId,
        systolicBp: parseNum(systolicBp),
        diastolicBp: parseNum(diastolicBp),
        pulseRate: parseNum(pulseRate),
        bodyTemperature: parseNum(bodyTemperature),
        respiratoryRate: parseNum(respiratoryRate),
        spo2: parseNum(spo2),
        weightKg: parseNum(weightKg),
        heightCm: parseNum(heightCm),
        recordedAt: new Date()
      },
      update: {
        systolicBp: systolicBp !== undefined ? parseNum(systolicBp) : undefined,
        diastolicBp: diastolicBp !== undefined ? parseNum(diastolicBp) : undefined,
        pulseRate: pulseRate !== undefined ? parseNum(pulseRate) : undefined,
        bodyTemperature: bodyTemperature !== undefined ? parseNum(bodyTemperature) : undefined,
        respiratoryRate: respiratoryRate !== undefined ? parseNum(respiratoryRate) : undefined,
        spo2: spo2 !== undefined ? parseNum(spo2) : undefined,
        weightKg: weightKg !== undefined ? parseNum(weightKg) : undefined,
        heightCm: heightCm !== undefined ? parseNum(heightCm) : undefined,
        recordedAt: new Date()
      }
    });

    res.json({ success: true, data: vitals });
  } catch (error) {
    next(error);
  }
};

export const updateAppointmentStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawId = (req.params.id as string || '').trim();
    const cleanId = rawId.replace(/^OP-?/i, '');
    const hospitalId = req.user?.hospitalId;
    const userRole = req.user?.role;
    const currentUserId = req.user?.id;
    let { status, reason, notes } = req.body;

    // Normalize operational statuses to database BookingStatus enum
    let normalizedStatus: string = status;
    if (status === 'IN_PROGRESS') {
      normalizedStatus = 'IN_CONSULTATION';
    } else if (status === 'CONFIRMED' || status === 'ARRIVED' || status === 'CALLED') {
      normalizedStatus = 'WAITING';
    }

    const booking = await prisma.oPBooking.findFirst({
      where: {
        OR: [
          { id: cleanId },
          { id: { startsWith: cleanId } },
          { id: rawId }
        ]
      }
    });

    if (!booking) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Appointment not found' } });
    }

    // Role & Tenant Authorization Enforcement
    const isSuperAdmin = (userRole as string) === 'SUPER_ADMIN';
    const isHospitalStaff = Boolean(hospitalId && booking.hospitalId === hospitalId);
    const isOwnerPatient = Boolean(currentUserId && booking.patientId === currentUserId);

    if (!isSuperAdmin && !isHospitalStaff && !isOwnerPatient) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You are not authorized to modify this appointment' }
      });
    }

    // Patients can strictly only cancel their own appointment
    if (isOwnerPatient && !isHospitalStaff && !isSuperAdmin) {
      if (normalizedStatus !== 'CANCELLED') {
        return res.status(403).json({
          success: false,
          error: { code: 'FORBIDDEN', message: 'Patients can only cancel their appointments' }
        });
      }
    }

    // Business rule: Terminal states cannot be transitioned
    if (booking.status === 'COMPLETED' && normalizedStatus !== 'COMPLETED') {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_TRANSITION', message: 'Cannot modify an already completed appointment' }
      });
    }
    if (booking.status === 'CANCELLED' && normalizedStatus !== 'CANCELLED') {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_TRANSITION', message: 'Cannot modify a cancelled appointment' }
      });
    }

    const updateData: any = {};
    if (normalizedStatus) {
      if (!Object.values(BookingStatus).includes(normalizedStatus as BookingStatus)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_STATUS', message: 'Invalid appointment status' }
        });
      }
      updateData.status = normalizedStatus;
    }
    if (reason !== undefined) updateData.reason = reason;
    else if (notes !== undefined) updateData.reason = notes;

    const updated = await prisma.oPBooking.update({
      where: { id: booking.id },
      data: updateData,
      include: {
        doctor: { select: { id: true, name: true, avatar: true, specialization: true } },
        department: { select: { id: true, name: true } },
        hospital: { select: { id: true, name: true, city: true, contactPhone: true } },
        vitals: true
      }
    });

    // 1. Send live operational notification to staff
    const staffTitle = updated.status === 'IN_CONSULTATION'
      ? 'Consultation Started'
      : updated.status === 'COMPLETED'
      ? 'Consultation Completed'
      : 'Appointment Status Changed';

    sendNotification({
      hospitalId: updated.hospitalId,
      userId: updated.doctorId,
      title: staffTitle,
      message: `${updated.patientName}'s appointment is now ${updated.status.replace(/_/g, ' ')}`,
      type: 'activity',
      metadata: { 
        bookingId: updated.id, 
        status: updated.status, 
        patientName: updated.patientName,
        targetRoles: ['RECEPTIONIST', 'HOSPITAL_ADMIN', 'DOCTOR']
      },
      targetRoles: ['RECEPTIONIST', 'HOSPITAL_ADMIN', 'DOCTOR']
    }).catch(console.error);

    // 2. Real-time notification for Patient if registered user
    if (updated.patientId) {
      const patientTitle = updated.status === 'IN_CONSULTATION'
        ? 'Consultation Started'
        : updated.status === 'COMPLETED'
        ? 'Consultation Completed'
        : 'Appointment Status Updated';

      const patientMessage = updated.status === 'IN_CONSULTATION'
        ? `Your consultation with Dr. ${updated.doctor?.name || 'Doctor'} has started. Please proceed to ${updated.department?.name || 'the consultation room'}.`
        : updated.status === 'COMPLETED'
        ? `Your consultation with Dr. ${updated.doctor?.name || 'Doctor'} is complete. Thank you for visiting ${updated.hospital?.name || 'MediQuee Hospital'}.`
        : `Your appointment is now ${updated.status.replace(/_/g, ' ')}.`;

      sendNotification({
        hospitalId: null,
        userId: updated.patientId,
        title: patientTitle,
        message: patientMessage,
        type: 'appointment',
        metadata: {
          bookingId: updated.id,
          status: updated.status,
          targetRoles: ['PATIENT']
        },
        targetRoles: ['PATIENT']
      }).catch(console.error);
    }

    res.json({ 
      success: true, 
      data: {
        ...updated,
        updatedAt: updated.updatedAt
      },
      message: `Appointment status updated to ${updated.status}`
    });
  } catch (error) {
    next(error);
  }
};

export const getMyAppointments = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.id;
    const isDoctor = req.user!.role === 'DOCTOR';

    const bookings = await prisma.oPBooking.findMany({
      where: isDoctor
        ? { doctorId: userId, status: { not: 'PENDING' } }
        : { patientId: userId, status: { not: 'PENDING' } },
      include: {
        hospital: {
          select: { id: true, name: true, city: true, area: true, state: true, pincode: true, latitude: true, longitude: true, addressLine1: true }
        },
        doctor: {
          select: { id: true, name: true, designation: true, avatar: true }
        },
        department: {
          select: { id: true, name: true }
        },
        condition: {
          select: { id: true, name: true }
        }
      },
      orderBy: { appointmentDate: 'desc' }
    });

    res.json({
      success: true,
      data: bookings.map(b => ({
        id: b.id,
        appointmentId: b.id,
        hospitalId: b.hospitalId,
        hospitalName: b.hospital.name,
        hospitalAddress: b.hospital.addressLine1 || b.hospital.city,
        hospitalFullAddress: [b.hospital.addressLine1, b.hospital.area, b.hospital.city, b.hospital.state, b.hospital.pincode].filter(Boolean).join(', ') || b.hospital.name,
        hospitalLatitude: b.hospital.latitude ?? null,
        hospitalLongitude: b.hospital.longitude ?? null,
        doctorId: b.doctorId,
        doctorName: b.doctor.name,
        doctorDesignation: b.doctor.designation,
        doctorAvatar: b.doctor.avatar,
        departmentName: b.department.name,
        diseaseName: b.condition?.name || null,
        patientName: b.patientName,
        patientPhone: req.user?.role === Role.NURSE ? maskTrailingPhoneNumber(b.patientPhone) : b.patientPhone,
        patientAge: b.patientAge,
        patientGender: b.patientGender,
        place: b.place || null,
        isWalkIn: b.isWalkIn,
        tokenNumber: b.tokenNumber,
        date: b.appointmentDate.toISOString().split('T')[0],
        timeSlot: b.timeSlot || b.slotTime,
        slotTime: b.slotTime || b.timeSlot,
        status: b.status,
        opType: b.opType,
        fee: b.fee,
        paymentStatus: b.paymentStatus,
        paymentMethod: b.paymentMethod,
        payoutEligible: b.payoutEligible,
        reason: b.reason,
        createdAt: b.createdAt
      }))
    });
  } catch (error) {
    next(error);
  }
};

export const cancelAppointment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id as string;
    const userId = req.user!.id;
    const userRole = req.user!.role;
    const userHospitalId = req.user!.hospitalId;
    const { reason } = req.body;

    const booking = await prisma.oPBooking.findUnique({
      where: { id },
      include: {
        doctor: { select: { name: true } },
      },
    });

    if (!booking) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Appointment not found' } });
    }

    const isPatient = booking.patientId === userId;
    const isDoctor = booking.doctorId === userId;
    const isHospitalStaff = userHospitalId && booking.hospitalId === userHospitalId;
    const isSuperAdmin = userRole === Role.SUPER_ADMIN;

    if (!isPatient && !isDoctor && !isHospitalStaff && !isSuperAdmin) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to cancel this appointment' } });
    }

    const updated = await prisma.oPBooking.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        paymentStatus: booking.paymentStatus === 'PAID' && !isPayAtHospitalMethod(booking.paymentMethod) ? 'PAID' : 'CANCELLED',
        reason: reason || booking.reason || 'Cancelled by user',
      },
      include: {
        hospital: { select: { name: true } },
        doctor: { select: { name: true } },
      },
    });

    // If staff cancelled, notify the patient
    if (!isPatient && updated.patientId) {
      sendNotification({
        hospitalId: null,
        userId: updated.patientId,
        title: 'Appointment Cancelled',
        message: `Your appointment with Dr. ${updated.doctor.name} has been cancelled.`,
        type: 'BOOKING_CANCELLED',
        metadata: { bookingId: updated.id, targetRoles: ['PATIENT'] },
        targetRoles: ['PATIENT']
      }).catch(console.error);
    }

    // Notify assigned doctor, receptionists, and hospital admin
    sendNotification({
      hospitalId: updated.hospitalId,
      userId: updated.doctorId,
      title: 'Appointment Cancelled',
      message: `Appointment for ${updated.patientName} with Dr. ${updated.doctor.name} has been cancelled.`,
      type: 'BOOKING_CANCELLED',
      metadata: { 
        bookingId: updated.id,
        targetRoles: ['RECEPTIONIST', 'HOSPITAL_ADMIN', 'DOCTOR'] 
      },
      targetRoles: ['RECEPTIONIST', 'HOSPITAL_ADMIN', 'DOCTOR']
    }).catch(console.error);

    // Trigger Meta WhatsApp cancellation notification
    const { WhatsAppNotificationService } = await import('../whatsapp/whatsapp-notifications.service');
    WhatsAppNotificationService.sendAppointmentCancellation(updated.id, reason).catch(console.error);

    res.json({ success: true, data: updated, message: 'Appointment cancelled successfully' });
  } catch (error) {
    next(error);
  }
};

export const rescheduleAppointment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = req.params.id as string;
    const userId = req.user!.id;
    const userRole = req.user!.role;
    const userHospitalId = req.user!.hospitalId;
    const { date, timeSlot } = req.body;

    if (!date || !timeSlot) {
      return res.status(400).json({ success: false, error: { code: 'BAD_REQUEST', message: 'New date and timeSlot are required' } });
    }

    const booking = await prisma.oPBooking.findUnique({ where: { id } });
    if (!booking) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Appointment not found' } });
    }

    const isPatient = booking.patientId === userId;
    const isDoctor = booking.doctorId === userId;
    const isHospitalStaff = userHospitalId && booking.hospitalId === userHospitalId;
    const isSuperAdmin = userRole === Role.SUPER_ADMIN;

    if (!isPatient && !isDoctor && !isHospitalStaff && !isSuperAdmin) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to reschedule this appointment' } });
    }

    const oldDateStr = booking.appointmentDate.toISOString().split('T')[0];
    const oldTimeStr = booking.timeSlot || booking.slotTime || '';

    const newAppointmentDate = new Date(date);

    const startOfDay = new Date(newAppointmentDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(newAppointmentDate);
    endOfDay.setHours(23, 59, 59, 999);

    const existingConflict = await prisma.oPBooking.findFirst({
      where: {
        id: { not: id },
        doctorId: booking.doctorId,
        OR: [{ timeSlot: timeSlot }, { slotTime: timeSlot }],
        appointmentDate: { gte: startOfDay, lte: endOfDay },
        status: { notIn: ['CANCELLED', 'PENDING'] },
      },
    });

    if (existingConflict) {
      return res.status(409).json({ success: false, error: { code: 'SLOT_ALREADY_BOOKED', message: 'The selected slot is already booked. Please choose another.' } });
    }

    const updated = await prisma.oPBooking.update({
      where: { id },
      data: {
        appointmentDate: newAppointmentDate,
        timeSlot: timeSlot.trim(),
        slotTime: timeSlot.trim(),
        status: 'WAITING',
      },
      include: {
        hospital: { select: { name: true } },
        doctor: { select: { name: true } },
      },
    });

    // If staff rescheduled, notify the patient
    if (!isPatient && updated.patientId) {
      sendNotification({
        hospitalId: null,
        userId: updated.patientId,
        title: 'Appointment Rescheduled',
        message: `Your appointment with Dr. ${updated.doctor.name} has been rescheduled to ${date} at ${timeSlot}.`,
        type: 'BOOKING_RESCHEDULED',
        metadata: { bookingId: updated.id, targetRoles: ['PATIENT'] },
        targetRoles: ['PATIENT']
      }).catch(console.error);
    }

    // Notify assigned doctor, receptionists, and hospital admin
    sendNotification({
      hospitalId: updated.hospitalId,
      userId: updated.doctorId,
      title: 'Appointment Rescheduled',
      message: `Appointment for ${updated.patientName} with Dr. ${updated.doctor.name} rescheduled to ${date} at ${timeSlot}.`,
      type: 'BOOKING_RESCHEDULED',
      metadata: { 
        bookingId: updated.id,
        targetRoles: ['RECEPTIONIST', 'HOSPITAL_ADMIN', 'DOCTOR'] 
      },
      targetRoles: ['RECEPTIONIST', 'HOSPITAL_ADMIN', 'DOCTOR']
    }).catch(console.error);

    // Trigger Meta WhatsApp rescheduled notification
    const { WhatsAppNotificationService } = await import('../whatsapp/whatsapp-notifications.service');
    WhatsAppNotificationService.sendAppointmentRescheduled(updated.id, oldDateStr, oldTimeStr).catch(console.error);

    res.json({ success: true, data: updated, message: 'Appointment rescheduled successfully' });
  } catch (error) {
    next(error);
  }
};

