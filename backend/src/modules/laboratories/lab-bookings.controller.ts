import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/prisma';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { sendNotification } from '../notifications/notifications.service';
import { LabBookingType, LabBookingStatus, Role } from '@prisma/client';
import { storageService } from '../../services/storage.service';
import { parsePrivateFileReference, validateUploadedDocument } from '../../utils/fileSigning';
import { maskPhoneNumber } from '../../utils/phoneCrypto';
import { buildInitialBookingFinancials, isPayAtHospitalMethod } from '../../utils/paymentMode';

export const createLabBooking = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const currentUser = (req as any).user;
    const userRole = currentUser?.role;
    const isSuperAdmin = userRole === Role.SUPER_ADMIN;
    const isStaff = userRole === Role.HOSPITAL_ADMIN ||
      userRole === Role.RECEPTIONIST ||
      isSuperAdmin ||
      userRole === Role.LAB_ADMIN ||
      userRole === 'HOSPITAL' ||
      userRole === 'LAB_ADMIN';

    const requestedHospitalId = req.body.hospitalId || req.body.laboratoryId;
    if (isStaff && !isSuperAdmin && requestedHospitalId && currentUser?.hospitalId && requestedHospitalId !== currentUser.hospitalId) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'Cannot create lab bookings for another hospital.' },
      });
    }
    const hospitalId = (isStaff && !isSuperAdmin)
      ? currentUser?.hospitalId
      : (requestedHospitalId || currentUser?.hospitalId);

    let patientId: string | undefined;

    if (!isStaff) {
      // For standard patient users, strictly bind booking to authenticated caller ID
      patientId = currentUser?.id;
    } else {
      // Administrative and staff users can book for walk-ins or specified patients
      patientId = req.body.patientId;
      if (!patientId && (req.body.mobile || req.body.phone)) {
        const rawPhone = String(req.body.mobile || req.body.phone).trim();
        let patient = await prisma.user.findFirst({ where: { phone: rawPhone } });
        if (!patient) {
          const defaultPasswordHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
          patient = await prisma.user.create({
            data: {
              phone: rawPhone,
              name: req.body.patientName || 'Walk-in Patient',
              email: req.body.email || null,
              passwordHash: defaultPasswordHash,
              role: 'PATIENT',
              active: true
            }
          });
        }
        patientId = patient.id;
      } else if (!patientId) {
        patientId = currentUser?.id;
      }
    }

    const isHomePath = req.originalUrl.includes('home-sample-collection');
    const bookingType = req.body.bookingType || (req.body.collectionType === 'LAB_VISIT' ? 'WALK_IN' : req.body.collectionType) || (isHomePath ? 'HOME_COLLECTION' : 'WALK_IN');
    const items = req.body.items || req.body.tests || (req.body.testId ? [req.body.testId] : undefined);
    const collectionAddress = req.body.collectionAddress;
    const collectionDate = req.body.collectionDate || req.body.bookingDate;
    const collectionTimeSlot = req.body.collectionTimeSlot || req.body.timeSlot;

    if (!hospitalId || !patientId || !items || !items.length) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_REQUEST', message: 'Missing required fields: hospital, patient, or tests' } });
    }

    const paymentMethod = req.body.paymentMethod || req.body.paymentMode;

    if (bookingType === 'HOME_COLLECTION' && (!collectionAddress || !collectionDate || !collectionTimeSlot)) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_REQUEST', message: 'Home collection requires address, date, and slot' } });
    }

    const booking = await prisma.$transaction(async (tx) => {
      // 1. Validate tests and calculate totals
      let totalAmount = 0;
      let totalHomeCollectionFee = 0;
      const validItems = [];

      for (const testId of items) {
        let labTest = await tx.labTest.findUnique({
          where: { id: testId },
          include: { platformTest: true }
        });

        if (!labTest && hospitalId) {
          labTest = await tx.labTest.findFirst({
            where: { platformTestId: testId, hospitalId },
            include: { platformTest: true }
          });
        }

        if (!labTest || labTest.hospitalId !== hospitalId || !labTest.isActive) {
          throw new Error(`Test ${testId} is not available at this hospital`);
        }

        if (bookingType === 'HOME_COLLECTION') {
          if (!labTest.isHomeCollectionAvailable || !labTest.platformTest.canBeCollectedAtHome) {
            throw new Error(`Test ${labTest.platformTest.name} cannot be collected at home`);
          }
          totalHomeCollectionFee += labTest.homeCollectionFee;
        }

        totalAmount += labTest.price;
        validItems.push({
          labTestId: labTest.id,
          price: labTest.price
        });
      }

      // Add home collection fee to total amount
      if (bookingType === 'HOME_COLLECTION') {
        totalAmount += totalHomeCollectionFee;
        
        // Validate IST Time to prevent booking past slots today
        const serverTimeStr = new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
        const serverNow = new Date(serverTimeStr);
        const pad = (n: number) => n.toString().padStart(2, '0');
        const serverTodayStr = `${serverNow.getFullYear()}-${pad(serverNow.getMonth() + 1)}-${pad(serverNow.getDate())}`;

        const collectionDateStr = typeof collectionDate === 'string' ? collectionDate.split('T')[0] : '';

        if (collectionDateStr === serverTodayStr && collectionTimeSlot) {
           const match = collectionTimeSlot.match(/(\d+):(\d+)\s+(AM|PM)/i);
           if (match) {
             let h = parseInt(match[1], 10);
             const m = parseInt(match[2], 10);
             const ampm = match[3].toUpperCase();
             if (ampm === 'PM' && h !== 12) h += 12;
             if (ampm === 'AM' && h === 12) h = 0;
             const slotMinutes = h * 60 + m;
             const currentMinutes = serverNow.getHours() * 60 + serverNow.getMinutes();
             if (slotMinutes <= currentMinutes) {
               throw new Error('INVALID_TIME_SLOT: This time slot has already passed in IST time. Please select an upcoming slot.');
             }
           }
        }

      }

      if (collectionDate && collectionTimeSlot) {
        const dateObj = new Date(collectionDate);
        const nextDay = new Date(dateObj);
        nextDay.setDate(nextDay.getDate() + 1);

        // Release any prior unpaid PAYMENT_PENDING draft(s) for this same patient
        // so abandoning payment never blocks re-selecting the same or another lab slot.
        if (patientId) {
          const patientPendingDrafts = await tx.labBooking.findMany({
            where: {
              patientId,
              hospitalId,
              collectionDate: {
                gte: dateObj,
                lt: nextDay,
              },
              status: LabBookingStatus.PAYMENT_PENDING,
            },
            select: { id: true },
          });

          if (patientPendingDrafts.length > 0) {
            const draftIds = patientPendingDrafts.map((d) => d.id);
            const paidDrafts = await tx.paymentTransaction.findMany({
              where: {
                bookingId: { in: draftIds },
                status: 'PAID',
              },
              select: { bookingId: true },
            });
            const paidDraftSet = new Set(paidDrafts.map((p) => p.bookingId));
            const unpaidDraftIds = draftIds.filter((draftId) => !paidDraftSet.has(draftId));

            if (unpaidDraftIds.length > 0) {
              await tx.paymentTransaction.updateMany({
                where: {
                  bookingId: { in: unpaidDraftIds },
                  status: 'CREATED',
                },
                data: {
                  status: 'CANCELLED',
                  failureReason: 'Superseded by new lab slot selection',
                },
              });
              await tx.labBooking.deleteMany({
                where: {
                  id: { in: unpaidDraftIds },
                  status: LabBookingStatus.PAYMENT_PENDING,
                },
              });
            }
          }
        }

        // Check for double booking conflict (ignore stale unpaid PAYMENT_PENDING > 2 mins old or caller's own drafts)
        const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
        
        const conflict = await tx.labBooking.findFirst({
          where: {
            hospitalId,
            collectionDate: {
              gte: dateObj,
              lt: nextDay,
            },
            collectionTimeSlot,
            OR: [
              { status: { notIn: ['CANCELLED', 'PAYMENT_PENDING'] } },
              {
                status: 'PAYMENT_PENDING',
                createdAt: { gte: twoMinutesAgo },
                ...(patientId ? { patientId: { not: patientId } } : {})
              }
            ]
          }
        });
        
        if (conflict) {
          throw new Error('SLOT_CONFLICT: The selected time slot is already booked.');
        }
      }

      const hospitalConfig = await tx.hospital.findUnique({ where: { id: hospitalId }, select: { hospitalShare: true, verificationStatus: true } });
      if (!hospitalConfig) {
        throw new Error('NOT_FOUND: Selected hospital/laboratory not found.');
      }
      if (hospitalConfig.verificationStatus !== 'APPROVED' && hospitalConfig.verificationStatus !== 'VERIFIED' && !isSuperAdmin) {
        throw new Error('FORBIDDEN: Bookings are only allowed for verified hospitals and laboratories.');
      }
      const hospitalSharePct = hospitalConfig?.hospitalShare ?? 80.0;
      const financials = buildInitialBookingFinancials({
        grossAmount: totalAmount,
        hospitalSharePct,
        rawPaymentMethod: paymentMethod,
      });
      const initialLabStatus: LabBookingStatus = financials.isImmediateConfirm
        ? LabBookingStatus.REQUESTED
        : LabBookingStatus.PAYMENT_PENDING;

      // 2. Create the booking (REQUESTED immediately when free or Pay at Hospital, else PAYMENT_PENDING)
      const newBooking = await tx.labBooking.create({
        data: {
          hospitalId,
          patientId,
          bookingType: bookingType as LabBookingType,
          status: initialLabStatus,
          totalAmount,
          homeCollectionFee: bookingType === 'HOME_COLLECTION' ? totalHomeCollectionFee : 0,
          paymentStatus: financials.paymentStatus,
          paymentMethod: financials.paymentMethod,
          payoutEligible: financials.payoutEligible,
          collectionAddress: collectionAddress || null,
          collectionDate: collectionDate ? new Date(collectionDate) : null,
          collectionTimeSlot: collectionTimeSlot || null,
          hospitalSharePercentage: financials.hospitalSharePercentage,
          mediqueeCommissionPercentage: financials.mediqueeCommissionPercentage,
          hospitalAmount: financials.hospitalAmount,
          mediqueeAmount: financials.mediqueeAmount,
          items: {
            create: validItems
          }
        },
        include: {
          items: { include: { labTest: { include: { platformTest: true } } } },
          patient: { select: { id: true, name: true, email: true, phone: true, dob: true, gender: true, avatar: true, address: true } }
        }
      });

      return newBooking;
    }, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    });

    // Notify & trigger WhatsApp immediately when totalAmount <= 0 or Pay at Hospital.
    // Online paid orders dispatch notifications in PaymentsService after payment succeeds.
    if (booking.status !== LabBookingStatus.PAYMENT_PENDING) {
      // Fire notification to hospital (Lab staff & Hospital Admin only)
      await sendNotification({
        hospitalId,
        title: `New Lab Test Order`,
        message: `New ${bookingType === 'HOME_COLLECTION' ? 'Home Collection' : 'Walk-in'} order placed by ${booking.patient?.name || 'Patient'}`,
        type: 'lab',
        metadata: { 
          bookingId: booking.id,
          bookingType,
          targetRoles: ['LAB_ADMIN', 'HOSPITAL_ADMIN']
        },
        targetRoles: ['LAB_ADMIN', 'HOSPITAL_ADMIN']
      });

      // Fire notification to patient
      const displayDate = booking.collectionDate 
        ? new Date(booking.collectionDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })
        : 'shortly';
      const timeText = booking.collectionTimeSlot ? ` at ${booking.collectionTimeSlot}` : '';
      const isHome = booking.bookingType === 'HOME_COLLECTION';

      await sendNotification({
        hospitalId: null, // Patient notification
        userId: booking.patientId,
        title: 'Booking Confirmed',
        message: `Your ${isHome ? 'Home Sample Collection' : 'Lab Test'} booking is confirmed for ${displayDate}${timeText}.`,
        type: 'BOOKING_CONFIRMED',
        metadata: { 
          bookingId: booking.id, 
          type: isHome ? 'HOME_SAMPLE' : 'LAB',
          targetRoles: ['PATIENT']
        },
        targetRoles: ['PATIENT']
      });

      // Trigger Meta WhatsApp Lab booking confirmation
      import('../whatsapp/whatsapp-notifications.service').then(({ WhatsAppNotificationService }) => {
        WhatsAppNotificationService.sendLabBookingConfirmation(booking.id).catch(console.error);
      }).catch(console.error);
    }

    const responseData = {
      ...booking,
      collectionType: booking.bookingType,
      amount: booking.totalAmount,
      testPrice: (booking.totalAmount || 0) - (booking.homeCollectionFee || 0),
      collectionFee: booking.homeCollectionFee || 0,
      bookingNumber: (booking as any).bookingNumber || booking.id,
      paymentStatus: (booking as any).paymentStatus || 'PENDING',
      paymentMethod: (booking as any).paymentMethod || null,
      payoutEligible: (booking as any).payoutEligible ?? true,
    };

    res.status(201).json({ success: true, data: responseData });
  } catch (error: any) {
    if (error.message && error.message.includes('not available') || error.message && error.message.includes('cannot be collected')) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_REQUEST', message: error.message } });
    }
    if (error.message?.startsWith('SLOT_CONFLICT')) {
      return res.status(409).json({ success: false, error: { code: 'CONFLICT', message: error.message.replace('SLOT_CONFLICT: ', '') } });
    }
    if (error.message?.startsWith('INVALID_TIME_SLOT')) {
      return res.status(400).json({ success: false, error: { code: 'INVALID_TIME_SLOT', message: error.message.replace('INVALID_TIME_SLOT: ', '') } });
    }
    next(error);
  }
};

export const getHospitalLabDashboard = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hospitalId = (req as any).user.hospitalId;
    if (!hospitalId) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'User is not associated with a hospital' } });
    }

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);

    const startOfWeek = new Date(now);
    startOfWeek.setDate(startOfWeek.getDate() - 6);
    startOfWeek.setHours(0, 0, 0, 0);

    const startOfMonth = new Date(now);
    startOfMonth.setDate(startOfMonth.getDate() - 29);
    startOfMonth.setHours(0, 0, 0, 0);

    const [hospital, allBookings] = await Promise.all([
      prisma.hospital.findUnique({
        where: { id: hospitalId },
        include: {
          labs: {
            select: { id: true, name: true, type: true, status: true }
          }
        }
      }),
      prisma.labBooking.findMany({
        where: { hospitalId, status: { not: 'PAYMENT_PENDING' } },
        include: {
          items: {
            include: {
              labTest: {
                include: {
                  platformTest: {
                    include: { department: true }
                  }
                }
              }
            }
          },
          patient: { select: { id: true, name: true, phone: true } }
        },
        orderBy: { createdAt: 'desc' }
      })
    ]);

    const isStandalone = hospital?.businessType === 'LABORATORY' || Boolean(hospital?.labs?.some(l => l.type === 'STANDALONE'));
    const labType = isStandalone ? 'STANDALONE' : 'HOSPITAL_BASED';
    const labTypeLabel = isStandalone ? 'Standalone Lab' : 'Hospital Lab';
    const labName = (isStandalone && hospital?.name) || hospital?.labs[0]?.name || hospital?.name || 'Laboratory';

    const totalOrders = allBookings.length;
    let pendingTests = 0;
    let collectedCount = 0;
    let processingCount = 0;
    let reportsReady = 0;
    let cancelledCount = 0;

    let todayRevenue = 0;
    let weekRevenue = 0;
    let monthRevenue = 0;
    let totalRevenue = 0;

    const todayBuckets: Record<string, number> = {
      '08:00': 0,
      '10:00': 0,
      '12:00': 0,
      '14:00': 0,
      '16:00': 0,
      '18:00': 0,
      '20:00': 0
    };

    const weekDaysMap: Record<string, number> = {};
    const weekDaysList: { key: string; label: string }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dayKey = d.toISOString().split('T')[0];
      const dayLabel = d.toLocaleDateString('en-US', { weekday: 'short' });
      weekDaysMap[dayKey] = 0;
      weekDaysList.push({ key: dayKey, label: dayLabel });
    }

    const monthBuckets = [
      { label: 'Week 1', start: 29, end: 22, v: 0 },
      { label: 'Week 2', start: 21, end: 15, v: 0 },
      { label: 'Week 3', start: 14, end: 8, v: 0 },
      { label: 'Week 4', start: 7, end: 0, v: 0 },
    ];

    for (const b of allBookings) {
      const bTime = new Date(b.createdAt);
      const isNotCancelled = b.status !== 'CANCELLED';

      if (b.status === 'REQUESTED' || b.status === 'ASSIGNED') {
        pendingTests++;
      } else if (b.status === 'SAMPLE_COLLECTED') {
        collectedCount++;
      } else if (b.status === 'IN_LAB_PROCESSING') {
        processingCount++;
      } else if (b.status === 'REPORT_READY' || b.status === 'COMPLETED') {
        reportsReady++;
      } else if (b.status === 'CANCELLED') {
        cancelledCount++;
      }

      if (isNotCancelled) {
        totalRevenue += b.totalAmount;

        if (bTime >= startOfToday) {
          todayRevenue += b.totalAmount;
          const hour = bTime.getHours();
          if (hour <= 8) todayBuckets['08:00'] += b.totalAmount;
          else if (hour <= 10) todayBuckets['10:00'] += b.totalAmount;
          else if (hour <= 12) todayBuckets['12:00'] += b.totalAmount;
          else if (hour <= 14) todayBuckets['14:00'] += b.totalAmount;
          else if (hour <= 16) todayBuckets['16:00'] += b.totalAmount;
          else if (hour <= 18) todayBuckets['18:00'] += b.totalAmount;
          else todayBuckets['20:00'] += b.totalAmount;
        }

        if (bTime >= startOfWeek) {
          weekRevenue += b.totalAmount;
          const dayKey = bTime.toISOString().split('T')[0];
          if (weekDaysMap[dayKey] !== undefined) {
            weekDaysMap[dayKey] += b.totalAmount;
          }
        }

        if (bTime >= startOfMonth) {
          monthRevenue += b.totalAmount;
          const diffDays = Math.floor((now.getTime() - bTime.getTime()) / (1000 * 60 * 60 * 24));
          for (const mb of monthBuckets) {
            if (diffDays <= mb.start && diffDays >= mb.end) {
              mb.v += b.totalAmount;
              break;
            }
          }
        }
      }
    }

    const todaySeries = Object.entries(todayBuckets).map(([t, v]) => ({ t, v }));
    const weekSeries = weekDaysList.map(item => ({ t: item.label, v: weekDaysMap[item.key] || 0 }));
    const monthSeries = monthBuckets.map(item => ({ t: item.label, v: item.v }));

    let customSeries: { t: string; v: number; date?: string }[] = [];
    let customRevenue = 0;
    if (req.query.startDate && req.query.endDate) {
      const qStart = new Date(req.query.startDate as string);
      qStart.setHours(0, 0, 0, 0);
      const qEnd = new Date(req.query.endDate as string);
      qEnd.setHours(23, 59, 59, 999);
      const diffDays = Math.max(1, Math.ceil((qEnd.getTime() - qStart.getTime()) / (1000 * 60 * 60 * 24)));
      const customDaysMap: Record<string, number> = {};
      const customDaysList: { key: string; label: string }[] = [];
      const capped = Math.min(diffDays, 60);
      for (let i = 0; i < capped; i++) {
        const d = new Date(qStart.getFullYear(), qStart.getMonth(), qStart.getDate() + i);
        const k = d.toISOString().split('T')[0];
        const lbl = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        customDaysMap[k] = 0;
        customDaysList.push({ key: k, label: lbl });
      }
      for (const b of allBookings) {
        if (b.status !== 'CANCELLED') {
          const bTime = new Date(b.createdAt);
          if (bTime >= qStart && bTime <= qEnd) {
            customRevenue += b.totalAmount;
            const k = bTime.toISOString().split('T')[0];
            if (customDaysMap[k] !== undefined) customDaysMap[k] += b.totalAmount;
          }
        }
      }
      customSeries = customDaysList.map(item => ({ t: item.label, v: customDaysMap[item.key] || 0, date: item.key }));
    }

    const formatBookingItem = (b: any) => {
      const tests = b.items.map((it: any) => it.labTest.platformTest.name).join(', ') || 'Diagnostic Test';
      const sample = b.items[0]?.labTest.platformTest.specimenType || 'SAMPLE';
      const timeStr = new Date(b.createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      
      let statusNorm = 'pending';
      if (b.status === 'SAMPLE_COLLECTED') statusNorm = 'collected';
      else if (b.status === 'IN_LAB_PROCESSING') statusNorm = 'processing';
      else if (b.status === 'REPORT_READY') statusNorm = 'ready';
      else if (b.status === 'COMPLETED') statusNorm = 'completed';
      else if (b.status === 'CANCELLED') statusNorm = 'cancelled';

      return {
        id: b.id,
        patient: b.patient?.name || 'Walk-in Patient',
        phone: b.patient?.phone || '',
        test: tests,
        sample: sample,
        time: timeStr,
        rawStatus: b.status,
        status: statusNorm,
        totalAmount: b.totalAmount,
        bookingType: b.bookingType,
        collectionAddress: b.collectionAddress,
        collectionDate: b.collectionDate,
        collectionTimeSlot: b.collectionTimeSlot,
        phlebotomistName: b.phlebotomistName,
        phlebotomistPhone: b.phlebotomistPhone
      };
    };

    const todayFiltered = allBookings.filter(b => new Date(b.createdAt) >= startOfToday);
    const todayOrders = (todayFiltered.length > 0 ? todayFiltered : allBookings.slice(0, 10)).map(formatBookingItem);

    res.json({
      success: true,
      data: {
        labInfo: {
          id: hospital?.labs[0]?.id || hospitalId,
          name: labName,
          hospitalName: hospital?.name,
          type: labType,
          typeLabel: labTypeLabel,
          isStandalone,
        },
        kpis: {
          totalOrders,
          pendingTests,
          completedTests: reportsReady,
          reportsReady,
          todayRevenue,
          weekRevenue,
          monthRevenue,
          totalRevenue
        },
        testStatus: {
          pending: pendingTests,
          collected: collectedCount,
          processing: processingCount,
          ready: reportsReady,
          cancelled: cancelledCount
        },
        revenueSeries: {
          today: todaySeries,
          week: weekSeries,
          month: monthSeries,
          custom: customSeries
        },
        customRevenue,
        hospitalSharePercentage: 80,
        platformFeePercentage: 20,
        todayOrders
      }
    });
  } catch (error) {
    next(error);
  }
};

export const getHospitalLabBookings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hospitalId = (req as any).user.hospitalId;
    if (!hospitalId) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'User is not associated with a hospital' } });
    }

    const { status, bookingType } = req.query;
    const where: any = { hospitalId };

    if (status && status !== 'All') {
      const s = (status as string).toUpperCase();
      if (s === 'PENDING') {
        where.status = { in: ['REQUESTED', 'ASSIGNED'] };
      } else if (s === 'COLLECTED') {
        where.status = 'SAMPLE_COLLECTED';
      } else if (s === 'PROCESSING') {
        where.status = 'IN_LAB_PROCESSING';
      } else if (s === 'READY') {
        where.status = 'REPORT_READY';
      } else {
        where.status = status as string;
      }
    } else {
      where.status = { not: 'PAYMENT_PENDING' };
    }

    if (bookingType && bookingType !== 'All') where.bookingType = bookingType as string;

    const bookings = await prisma.labBooking.findMany({
      where,
      include: {
        items: { include: { labTest: { include: { platformTest: { include: { department: true } } } } } },
        patient: { select: { id: true, name: true, phone: true, email: true, gender: true, dob: true, address: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json({ success: true, data: bookings });
  } catch (error) {
    next(error);
  }
};

export const updateLabBookingStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const currentUserId = (req as any).user?.id;
    const userRole = (req as any).user?.role;
    const userHospitalId = (req as any).user?.hospitalId;
    const { id } = req.params;
    const { status, phlebotomistName, phlebotomistPhone, sampleCollectedAt } = req.body;

    const booking = await prisma.labBooking.findUnique({
      where: { id: id as string },
      include: {
        patient: { select: { id: true, name: true, email: true, phone: true, dob: true, gender: true, avatar: true, address: true } },
        hospital: true,
        items: { include: { labTest: { include: { platformTest: true } } } }
      }
    });

    if (!booking) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Booking not found' } });
    }

    const isOwnerPatient = booking.patientId === currentUserId;
    const isHospitalStaff = Boolean(
      userHospitalId &&
      booking.hospitalId === userHospitalId &&
      (userRole === Role.HOSPITAL_ADMIN ||
       userRole === Role.RECEPTIONIST ||
       userRole === 'HOSPITAL' ||
       userRole === Role.LAB_ADMIN ||
       userRole === 'LAB_ADMIN' ||
       userRole === 'LAB_TECHNICIAN')
    );
    const isSuperAdmin = userRole === Role.SUPER_ADMIN;

    if (!isOwnerPatient && !isHospitalStaff && !isSuperAdmin) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: 'You are not authorized to update this lab booking' }
      });
    }

    let mappedStatus = status;
    if (status === 'WAITING' || status === 'PENDING') mappedStatus = 'REQUESTED';
    if (status === 'IN_CONSULT' || status === 'IN_CONSULTATION') mappedStatus = 'IN_LAB_PROCESSING';

    const isHome = booking.bookingType === 'HOME_COLLECTION';

    // 1. Strict Rule: For Home Sample Collection, block Lab / Hospital staff from marking COMPLETED
    if (isHome && mappedStatus === 'COMPLETED' && !isOwnerPatient && !isSuperAdmin) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'For Home Sample Collection, only the patient can mark the order as Completed after receiving their report.'
        }
      });
    }

    // 2. Patient-specific rules for Home Sample Collection
    if (isOwnerPatient && !isHospitalStaff && !isSuperAdmin) {
      if (mappedStatus !== 'COMPLETED') {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_STATUS',
            message: 'Patients can only mark their Home Sample Collection order as COMPLETED after receiving their report.'
          }
        });
      }

      // Check that report is uploaded / sample collected before patient can complete
      const hasReport = Boolean(booking.reportUrl || booking.status === 'REPORT_READY');
      if (!hasReport) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'REPORT_NOT_READY',
            message: 'Cannot mark as Completed until your lab test report has been uploaded and delivered.'
          }
        });
      }
    }

    const data: any = { status: mappedStatus };

    if (phlebotomistName !== undefined) data.phlebotomistName = phlebotomistName;
    if (phlebotomistPhone !== undefined) data.phlebotomistPhone = phlebotomistPhone;

    if (mappedStatus === 'SAMPLE_COLLECTED') {
      if (sampleCollectedAt) data.sampleCollectedAt = new Date(sampleCollectedAt);
      else if (!booking.sampleCollectedAt) data.sampleCollectedAt = new Date();
    }

    if (mappedStatus === 'COMPLETED') {
      data.completedAt = new Date();
    }

    // Handle report file upload if provided
    let uploadedFileUrl: string | null = null;
    if (req.body.reportData) {
      const matches = req.body.reportData.match(/^data:([A-Za-z0-9.+\/-]+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        const rawMime = matches[1].toLowerCase();
        const fileBuffer = Buffer.from(matches[2], 'base64');
        const validation = validateUploadedDocument(fileBuffer, { mimeType: rawMime });
        if (!validation.ok) {
          return res.status(400).json({ success: false, error: { code: 'INVALID_FILE_TYPE', message: validation.message } });
        }
        const safeFileName = `${crypto.randomUUID()}${validation.ext}`;
        const uploadResult = await storageService.uploadFile('reports', safeFileName, fileBuffer, validation.mimeType);
        uploadedFileUrl = uploadResult.fileUrl;

        data.reportUrl = uploadedFileUrl;
        data.reportUploadedAt = new Date();

        await prisma.patientReport.create({
          data: {
            userId: booking.patientId,
            title: 'Lab Report - ' + booking.id.substring(0, 8).toUpperCase(),
            hospital: booking.bookingType === 'HOME_COLLECTION' ? (booking.collectionAddress || 'Home Collection') : booking.hospital.name, 
            date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
            status: 'Normal',
            fileUrl: uploadedFileUrl,
          }
        });
      }
    } else if (req.body.reportUrl) {
      const rawReportUrl = String(req.body.reportUrl).trim();
      if (!(/^https?:\/\//i.test(rawReportUrl) || rawReportUrl.startsWith('/'))) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_REPORT_URL', message: 'Report URL must use http(s) or a relative upload path.' },
        });
      }
      // Block attaching foreign private file references (signed-URL oracle)
      if (rawReportUrl !== booking.reportUrl && parsePrivateFileReference(rawReportUrl)) {
        return res.status(400).json({
          success: false,
          error: { code: 'INVALID_REPORT_URL', message: 'Please upload the report file directly via reportData instead of referencing an existing private path.' },
        });
      }
      uploadedFileUrl = rawReportUrl;
      data.reportUrl = rawReportUrl;
      data.reportUploadedAt = new Date();

      await prisma.patientReport.create({
        data: {
          userId: booking.patientId,
          title: 'Lab Report - ' + booking.id.substring(0, 8).toUpperCase(),
          hospital: booking.bookingType === 'HOME_COLLECTION' ? (booking.collectionAddress || 'Home Collection') : booking.hospital.name, 
          date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
          status: 'Normal',
          fileUrl: rawReportUrl,
        }
      });
    }

    const updated = await prisma.labBooking.update({
      where: { id: id as string },
      data,
      include: {
        patient: { select: { id: true, name: true, email: true, phone: true, dob: true, gender: true, avatar: true, address: true } },
        hospital: true,
        items: { include: { labTest: { include: { platformTest: true } } } }
      }
    });

    // Notifications
    if (mappedStatus === 'REPORT_READY' || (uploadedFileUrl && mappedStatus !== 'COMPLETED')) {
      await sendNotification({
        hospitalId: null,
        userId: updated.patientId,
        title: isHome ? 'Home Sample Report Ready' : 'Lab Report Ready',
        message: isHome
          ? 'Your home sample collection report is ready for download in your app. Please review and mark your order completed.'
          : 'Your lab test report is ready for download',
        type: 'LAB_REPORT_READY',
        metadata: { 
          bookingId: updated.id,
          targetRoles: ['PATIENT']
        },
        targetRoles: ['PATIENT']
      });
    }

    if (mappedStatus === 'COMPLETED') {
      // 1. Notify Hospital staff & Lab
      await sendNotification({
        hospitalId: updated.hospitalId,
        userId: null,
        title: isHome ? 'Home Sample Collection Completed' : 'Lab Order Completed',
        message: isHome
          ? `${isOwnerPatient ? `Patient ${updated.patient?.name || 'User'}` : 'User'} has reviewed their lab report and marked Home Sample Collection (#${updated.id.substring(0, 8).toUpperCase()}) as COMPLETED.`
          : `Lab order #${updated.id.substring(0, 8).toUpperCase()} has been completed.`,
        type: 'LAB_ORDER_COMPLETED',
        metadata: {
          bookingId: updated.id,
          status: 'COMPLETED',
          targetRoles: ['HOSPITAL_ADMIN', 'LAB_ADMIN', 'RECEPTIONIST']
        },
        targetRoles: ['HOSPITAL_ADMIN', 'LAB_ADMIN', 'RECEPTIONIST']
      });

      // 2. Notify Patient confirming completion
      await sendNotification({
        hospitalId: null,
        userId: updated.patientId,
        title: 'Home Sample Collection Completed',
        message: 'Thank you for confirming completion of your home sample collection service. Your report is securely saved in My Reports.',
        type: 'LAB_ORDER_COMPLETED',
        metadata: {
          bookingId: updated.id,
          status: 'COMPLETED',
          targetRoles: ['PATIENT']
        },
        targetRoles: ['PATIENT']
      });
    }

    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
};

export const formatLabBookingResponse = (booking: any, maskHospitalPhone = false) => {
  if (!booking) return booking;
  const tests = booking.items?.map((i: any) => i.labTest?.platformTest).filter(Boolean) || [];
  const testNames = tests.map((t: any) => t.name).filter(Boolean);
  const isHome = booking.bookingType === 'HOME_COLLECTION';
  const testName = testNames.length > 0 
    ? testNames.join(', ') 
    : (isHome ? 'Home Sample Collection' : 'Diagnostic Lab Test');
  const category = tests[0]?.department?.name || 'Diagnostic';
  const sampleType = tests[0]?.specimenType || 'SERUM';
  const description = tests[0]?.description || '';

  const hospitalAddressParts = [
    booking.hospital?.addressLine1,
    booking.hospital?.addressLine2,
    booking.hospital?.area,
    booking.hospital?.city,
    booking.hospital?.state,
    booking.hospital?.pincode
  ].filter(Boolean);
  const laboratoryAddress = hospitalAddressParts.length > 0 
    ? hospitalAddressParts.join(', ') 
    : (booking.hospital?.name || 'Laboratory');

  let dateStr = '';
  if (booking.collectionDate instanceof Date) {
    dateStr = booking.collectionDate.toISOString().split('T')[0];
  } else if (booking.collectionDate) {
    dateStr = String(booking.collectionDate).split('T')[0];
  } else if (booking.createdAt) {
    dateStr = new Date(booking.createdAt).toISOString().split('T')[0];
  }

  const timeStr = booking.collectionTimeSlot || (isHome ? 'Standard Slot' : 'Flexible Hours');
  const bookingNumber = booking.id ? `LB-${booking.id.slice(0, 8).toUpperCase()}` : '';

  const maskedHospital = booking.hospital
    ? {
        ...booking.hospital,
        contactPhone: booking.hospital.contactPhone
          ? (maskHospitalPhone ? maskPhoneNumber(booking.hospital.contactPhone) : booking.hospital.contactPhone)
          : booking.hospital.contactPhone,
      }
    : booking.hospital;

  return {
    ...booking,
    hospital: maskedHospital,
    bookingId: booking.id,
    bookingNumber,
    type: 'LAB',
    bookingType: booking.bookingType,
    collectionType: booking.bookingType,
    testName,
    testId: booking.items?.[0]?.labTestId || '',
    category,
    sampleType,
    desc: description,
    description,
    laboratoryId: booking.hospitalId,
    laboratoryName: booking.hospital?.name || 'Laboratory',
    laboratoryAddress,
    hospitalLatitude: booking.hospital?.latitude ?? null,
    hospitalLongitude: booking.hospital?.longitude ?? null,
    laboratoryPhone: booking.hospital?.contactPhone
      ? (maskHospitalPhone ? maskPhoneNumber(booking.hospital.contactPhone) : booking.hospital.contactPhone)
      : '',
    patientName: booking.patient?.name || '',
    patientPhone: booking.patient?.phone || '',
    patientEmail: booking.patient?.email || '',
    patientGender: booking.patient?.gender || '',
    date: dateStr,
    bookingDate: dateStr,
    timeSlot: timeStr,
    time: timeStr,
    amount: booking.totalAmount,
    testPrice: (booking.totalAmount || 0) - (booking.homeCollectionFee || 0),
    collectionFee: booking.homeCollectionFee || 0,
    paymentStatus: booking.paymentStatus || (booking.status === 'PAYMENT_PENDING' ? 'PENDING' : 'PAID'),
    paymentMethod: booking.paymentMethod || null,
    payoutEligible: booking.payoutEligible ?? true,
  };
};

export const getMyLabBookings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = (req as any).user.id;
    const bookings = await prisma.labBooking.findMany({
      where: { patientId: userId, status: { not: 'PAYMENT_PENDING' } },
      include: {
        items: { include: { labTest: { include: { platformTest: { include: { department: true } } } } } },
        hospital: {
          select: {
            id: true,
            name: true,
            contactPhone: true,
            contactEmail: true,
            addressLine1: true,
            addressLine2: true,
            area: true,
            city: true,
            state: true,
            pincode: true,
            latitude: true,
            longitude: true,
          }
        },
        patient: { select: { id: true, name: true, phone: true, email: true, gender: true, dob: true, address: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    const formatted = bookings.map((b) => formatLabBookingResponse(b, true));
    res.json({ success: true, data: formatted });
  } catch (error) {
    next(error);
  }
};

export const getLabBookingById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user?.id;
    const hospitalId = (req as any).user?.hospitalId;

    let booking = await prisma.labBooking.findUnique({
      where: { id: id as string },
      include: {
        items: { include: { labTest: { include: { platformTest: { include: { department: true } } } } } },
        patient: { select: { id: true, name: true, phone: true, email: true, gender: true, dob: true, address: true } },
        hospital: {
          select: {
            id: true,
            name: true,
            contactPhone: true,
            contactEmail: true,
            addressLine1: true,
            addressLine2: true,
            area: true,
            city: true,
            state: true,
            pincode: true,
            latitude: true,
            longitude: true,
          }
        }
      }
    });

    if (!booking && typeof id === 'string') {
      const cleanId = id.replace(/^LB-/i, '').trim();
      booking = await prisma.labBooking.findFirst({
        where: {
          OR: [
            { id: { startsWith: cleanId.toLowerCase() } },
            { id: { startsWith: cleanId.toUpperCase() } },
            { id: { startsWith: cleanId } },
          ]
        },
        include: {
          items: { include: { labTest: { include: { platformTest: { include: { department: true } } } } } },
          patient: { select: { id: true, name: true, phone: true, email: true, gender: true, dob: true, address: true } },
          hospital: {
            select: {
              id: true,
              name: true,
              contactPhone: true,
              contactEmail: true,
              addressLine1: true,
              addressLine2: true,
              area: true,
              city: true,
              state: true,
              pincode: true,
              latitude: true,
              longitude: true,
            }
          }
        }
      });
    }

    if (!booking) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Booking not found' } });
    }

    const userRole = (req as any).user?.role;
    const isPatient = booking.patientId === userId;
    const isHospitalStaff = Boolean(hospitalId && booking.hospitalId === hospitalId);
    const isSuperAdmin = userRole === 'SUPER_ADMIN';

    if (!isPatient && !isHospitalStaff && !isSuperAdmin) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Unauthorized access to this booking' } });
    }

    const responseData = formatLabBookingResponse(booking, !isHospitalStaff && !isSuperAdmin);
    res.json({ success: true, data: responseData });
  } catch (error) {
    next(error);
  }
};

export const cancelLabBooking = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user?.id;
    const userRole = (req as any).user?.role;
    const hospitalId = (req as any).user?.hospitalId;
    const isSuperAdmin = userRole === Role.SUPER_ADMIN;
    const isAllowedLabStaff =
      userRole === Role.HOSPITAL_ADMIN ||
      userRole === Role.LAB_ADMIN ||
      userRole === Role.RECEPTIONIST;

    const where: any = { id: id as string };
    if (!isSuperAdmin) {
      if (hospitalId && isAllowedLabStaff) where.hospitalId = hospitalId;
      else if (userId) where.patientId = userId;
      else {
        return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Not authorized to cancel this lab booking' } });
      }
    }

    const booking = await prisma.labBooking.findFirst({ where });
    if (!booking) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Booking not found' } });
    }

    if (booking.status === 'CANCELLED') {
      return res.status(400).json({ success: false, error: { code: 'ALREADY_CANCELLED', message: 'Booking is already cancelled' } });
    }
    if (booking.status === 'COMPLETED') {
      return res.status(400).json({ success: false, error: { code: 'INVALID_STATUS', message: 'Completed bookings cannot be cancelled' } });
    }

    const updated = await prisma.labBooking.update({
      where: { id: id as string },
      data: {
        status: 'CANCELLED',
        paymentStatus:
          (booking as any).paymentStatus === 'PAID' && !isPayAtHospitalMethod((booking as any).paymentMethod)
            ? 'PAID'
            : 'CANCELLED',
      }
    });

    res.json({ success: true, data: updated });
  } catch (error) {
    next(error);
  }
};
