import crypto from 'crypto';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { BookingStatus, LabBookingStatus } from '@prisma/client';
import { getRazorpayClient, isRazorpayConfigured } from './razorpay.client';
import { getPayuConfig, isPayuConfigured } from './payu.client';
import { sendNotification } from '../notifications/notifications.service';
import { isPayAtHospitalMethod } from '../../utils/paymentMode';

export type PaymentGatewayType = 'payu' | 'razorpay';

export type ServiceType =
  | 'OP_BOOKING'
  | 'VIDEO_CONSULTATION'
  | 'LAB_BOOKING'
  | 'HOME_SAMPLE'
  | 'HOME_NURSING';

export interface CreateOrderParams {
  serviceType: ServiceType;
  bookingId: string;
  userId: string;
  userRole?: string;
  userHospitalId?: string | null;
  gateway?: PaymentGatewayType;
  callbackBaseUrl?: string;
  frontendOrigin?: string;
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
  };
  notes?: Record<string, string>;
}

export interface VerifyPaymentParams {
  orderId: string;
  paymentId: string;
  signature: string;
  serviceType: ServiceType;
  bookingId: string;
  userId?: string;
  userRole?: string;
  userHospitalId?: string | null;
}

export class PaymentsService {
  /**
   * Verifies that the authenticated actor owns the booking (or is staff of its hospital / SUPER_ADMIN).
   */
  static async assertBookingAccess(
    serviceType: ServiceType,
    bookingId: string,
    actor: { id: string; role?: string; hospitalId?: string | null }
  ): Promise<void> {
    if (actor.role === 'SUPER_ADMIN') return;

    let ownerId: string | null | undefined;
    let hospitalId: string | null | undefined;

    switch (serviceType) {
      case 'OP_BOOKING':
      case 'VIDEO_CONSULTATION': {
        const b = await prisma.oPBooking.findUnique({
          where: { id: bookingId },
          select: { patientId: true, hospitalId: true }
        });
        if (!b) {
          const err: any = new Error(`Booking #${bookingId} not found`);
          err.statusCode = 404;
          throw err;
        }
        ownerId = b.patientId;
        hospitalId = b.hospitalId;
        break;
      }
      case 'LAB_BOOKING':
      case 'HOME_SAMPLE': {
        const b = await prisma.labBooking.findUnique({
          where: { id: bookingId },
          select: { patientId: true, hospitalId: true }
        });
        if (!b) {
          const err: any = new Error(`Lab booking #${bookingId} not found`);
          err.statusCode = 404;
          throw err;
        }
        ownerId = b.patientId;
        hospitalId = b.hospitalId;
        break;
      }
      case 'HOME_NURSING': {
        const b = await prisma.homeNursingBooking.findUnique({
          where: { id: bookingId },
          select: { userId: true, hospitalId: true }
        });
        if (!b) {
          const err: any = new Error(`Home nursing booking #${bookingId} not found`);
          err.statusCode = 404;
          throw err;
        }
        ownerId = b.userId;
        hospitalId = b.hospitalId;
        break;
      }
      default:
        throw new Error(`Unsupported service type: ${serviceType}`);
    }

    const isOwner = Boolean(actor.id && ownerId && actor.id === ownerId);
    const isHospitalStaff = Boolean(actor.hospitalId && hospitalId && actor.hospitalId === hospitalId);

    if (!isOwner && !isHospitalStaff) {
      const err: any = new Error('Forbidden: You do not have permission to access this booking payment');
      err.statusCode = 403;
      throw err;
    }
  }

  /**
   * Ensures a booking is eligible for online payment gateway checkout (not already paid or set to Pay at Hospital).
   */
  static async assertBookingPayableOnline(serviceType: ServiceType, bookingId: string): Promise<void> {
    let status: string | null | undefined;
    let paymentStatus: string | null | undefined;
    let paymentMethod: string | null | undefined;

    switch (serviceType) {
      case 'OP_BOOKING':
      case 'VIDEO_CONSULTATION': {
        const b = await prisma.oPBooking.findUnique({
          where: { id: bookingId },
          select: { status: true, paymentStatus: true, paymentMethod: true }
        });
        status = b?.status;
        paymentStatus = b?.paymentStatus;
        paymentMethod = b?.paymentMethod;
        break;
      }
      case 'LAB_BOOKING':
      case 'HOME_SAMPLE': {
        const b = await prisma.labBooking.findUnique({
          where: { id: bookingId },
          select: { status: true, paymentStatus: true, paymentMethod: true }
        });
        status = b?.status;
        paymentStatus = b?.paymentStatus;
        paymentMethod = b?.paymentMethod;
        break;
      }
      case 'HOME_NURSING': {
        const b = await prisma.homeNursingBooking.findUnique({
          where: { id: bookingId },
          select: { status: true, paymentStatus: true, paymentMethod: true }
        });
        status = b?.status;
        paymentStatus = b?.paymentStatus;
        paymentMethod = b?.paymentMethod;
        break;
      }
    }

    if (status === 'CANCELLED') {
      const err: any = new Error('Cannot initiate online payment for a cancelled booking.');
      err.statusCode = 400;
      throw err;
    }
    if (paymentStatus === 'PAID') {
      const err: any = new Error('Payment has already been completed for this booking.');
      err.statusCode = 400;
      throw err;
    }
    if (isPayAtHospitalMethod(paymentMethod)) {
      const err: any = new Error('This booking is configured as Pay at Hospital and does not require online payment.');
      err.statusCode = 400;
      throw err;
    }
  }
  /**
   * 1. Calculates the exact, authoritative payable amount in INR from the database
   * Never trusts client-supplied amounts.
   */
  static async calculateAuthoritativeAmount(serviceType: ServiceType, bookingId: string): Promise<{
    amountInINR: number;
    amountInPaise: number;
    hospitalId?: string;
    description: string;
  }> {
    let amountInINR = 0;
    let hospitalId: string | undefined;
    let description = '';

    switch (serviceType) {
      case 'OP_BOOKING': {
        const booking = await prisma.oPBooking.findUnique({
          where: { id: bookingId },
          include: { doctor: true, hospital: true }
        });
        if (!booking) throw new Error(`OP appointment #${bookingId} not found`);
        amountInINR = booking.fee > 0 ? booking.fee : (booking.doctor.consultationFee || 500);
        hospitalId = booking.hospitalId;
        description = `OP Consultation - Dr. ${booking.doctor.name} at ${booking.hospital.name}`;
        break;
      }

      case 'VIDEO_CONSULTATION': {
        const booking = await prisma.oPBooking.findUnique({
          where: { id: bookingId },
          include: { doctor: true, hospital: true }
        });
        if (!booking) throw new Error(`Video consultation #${bookingId} not found`);
        amountInINR = booking.fee > 0 ? booking.fee : (booking.doctor.consultationFee || 500);
        hospitalId = booking.hospitalId;
        description = `Telemedicine Video Consultation - Dr. ${booking.doctor.name}`;
        break;
      }

      case 'LAB_BOOKING':
      case 'HOME_SAMPLE': {
        const booking = await prisma.labBooking.findUnique({
          where: { id: bookingId },
          include: { items: true, hospital: true }
        });
        if (!booking) throw new Error(`Lab booking #${bookingId} not found`);

        if (booking.totalAmount > 0) {
          amountInINR = booking.totalAmount;
        } else {
          const itemsTotal = booking.items.reduce((sum, item) => sum + item.price, 0);
          amountInINR = itemsTotal + (booking.homeCollectionFee || 0);
        }
        hospitalId = booking.hospitalId;
        description = serviceType === 'HOME_SAMPLE'
          ? `Home Sample Diagnostic Collection (${booking.items.length} tests) - ${booking.hospital.name}`
          : `Diagnostic Lab Tests (${booking.items.length} tests) - ${booking.hospital.name}`;
        break;
      }

      case 'HOME_NURSING': {
        const booking = await prisma.homeNursingBooking.findUnique({
          where: { id: bookingId },
          include: { service: true, hospital: true }
        });
        if (!booking) throw new Error(`Home nursing booking #${bookingId} not found`);
        amountInINR = booking.totalAmount > 0 ? booking.totalAmount : (booking.service?.basePrice || 0);
        hospitalId = booking.hospitalId;
        description = `Home Nursing Care - ${booking.service?.name || 'Care Package'} (${booking.duration || 'Session'})`;
        break;
      }

      default:
        throw new Error(`Unsupported service type: ${serviceType}`);
    }

    if (amountInINR <= 0) {
      throw new Error(`Calculated payable amount must be greater than zero for booking #${bookingId}`);
    }

    const amountInPaise = Math.round(amountInINR * 100);

    return {
      amountInINR,
      amountInPaise,
      hospitalId,
      description
    };
  }

  /**
   * Resolves which payment gateway should be used for checkout.
   */
  static getActiveGateway(preferred?: PaymentGatewayType): PaymentGatewayType | 'none' {
    if (preferred === 'payu') return isPayuConfigured() ? 'payu' : 'none';
    if (preferred === 'razorpay') return isRazorpayConfigured() ? 'razorpay' : 'none';

    const configuredMode = (env.PAYMENT_GATEWAY || process.env.PAYMENT_GATEWAY || 'auto').toLowerCase();
    if (configuredMode === 'payu') {
      return isPayuConfigured() ? 'payu' : 'none';
    }
    if (configuredMode === 'razorpay') {
      return isRazorpayConfigured() ? 'razorpay' : 'none';
    }
    // Auto mode: prefer PayU if configured, else Razorpay
    if (isPayuConfigured()) return 'payu';
    if (isRazorpayConfigured()) return 'razorpay';
    return 'none';
  }

  /**
   * Ensures post-payment browser redirect targets stay strictly on trusted MediQuee origins.
   */
  static resolveSafeFrontendOrigin(origin?: string): string {
    const isProd = env.NODE_ENV === 'production';
    const fallback = (env.FRONTEND_URL || (isProd ? 'https://mediquee.in' : 'http://localhost:5173')).replace(/\/+$/, '');
    if (!origin || typeof origin !== 'string') return fallback;

    try {
      const parsed = new URL(origin.trim());
      const host = parsed.hostname.toLowerCase();
      const isMediqueeDomain = /^([a-z0-9-]+\.)?mediquee\.in$/.test(host);
      const isLocalDev = !isProd && (host === 'localhost' || host === '127.0.0.1');

      if (isMediqueeDomain && parsed.protocol === 'https:') {
        return parsed.origin;
      }
      if (!isProd && (isMediqueeDomain || isLocalDev) && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed origin and use fallback
    }
    return fallback;
  }

  /**
   * 2. Creates a Payment Order (PayU Hosted or Razorpay) server-side with independent price calculation
   */
  static async createOrder(params: CreateOrderParams) {
    await this.assertBookingAccess(params.serviceType, params.bookingId, {
      id: params.userId,
      role: params.userRole,
      hospitalId: params.userHospitalId
    });
    await this.assertBookingPayableOnline(params.serviceType, params.bookingId);

    const gateway = this.getActiveGateway(params.gateway);
    if (gateway === 'none') {
      const err: any = new Error('No payment gateway is configured on this server.');
      err.statusCode = 503;
      throw err;
    }

    if (gateway === 'payu') {
      return this.createPayuOrder(params);
    }

    if (!isRazorpayConfigured()) {
      throw new Error('Razorpay payment gateway is not configured on this server.');
    }

    const { serviceType, bookingId, userId, userRole, userHospitalId, notes = {} } = params;

    await this.assertBookingAccess(serviceType, bookingId, {
      id: userId,
      role: userRole,
      hospitalId: userHospitalId
    });

    // Independently calculate exact amount from DB
    const { amountInINR, amountInPaise, hospitalId, description } =
      await this.calculateAuthoritativeAmount(serviceType, bookingId);

    const razorpay = getRazorpayClient();
    const shortServiceCode = serviceType.replace('_BOOKING', '').slice(0, 4).toLowerCase();
    const receiptId = `rcpt_${shortServiceCode}_${bookingId.replace(/-/g, '').slice(0, 12)}_${Date.now().toString().slice(-4)}`;

    const rzpOrder = await razorpay.orders.create({
      amount: amountInPaise,
      currency: 'INR',
      receipt: receiptId,
      notes: {
        serviceType,
        bookingId,
        userId,
        hospitalId: hospitalId || '',
        ...notes
      }
    });

    // Save transaction in database
    await prisma.paymentTransaction.upsert({
      where: { orderId: rzpOrder.id },
      create: {
        orderId: rzpOrder.id,
        serviceType,
        bookingId,
        userId,
        amount: amountInINR,
        amountInPaise,
        currency: 'INR',
        status: 'CREATED',
        receipt: receiptId,
        metadata: {
          gateway: 'razorpay',
          description,
          hospitalId,
          ...notes
        }
      },
      update: {
        amount: amountInINR,
        amountInPaise,
        status: 'CREATED',
        receipt: receiptId
      }
    });

    return {
      gateway: 'razorpay' as const,
      orderId: rzpOrder.id,
      amount: rzpOrder.amount,
      amountInINR,
      currency: rzpOrder.currency,
      keyId: env.RAZORPAY_KEY_ID,
      serviceType,
      bookingId,
      description,
      receipt: receiptId
    };
  }

  /**
   * 3. Verifies Razorpay payment cryptographic signature using timingSafeEqual
   */
  static verifySignature(orderId: string, paymentId: string, signature: string, customSecret?: string): boolean {
    const secret = (customSecret || env.RAZORPAY_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET)?.trim();
    if (!secret) throw new Error('RAZORPAY_KEY_SECRET is not configured on server.');

    const body = `${orderId}|${paymentId}`;
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(body)
      .digest('hex');

    const expectedBuffer = Buffer.from(expectedSignature, 'utf-8');
    const signatureBuffer = Buffer.from(signature, 'utf-8');

    if (expectedBuffer.length !== signatureBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, signatureBuffer);
  }

  /**
   * 4. Confirms the booking atomically in Prisma upon valid payment
   *    and fires hospital/patient notifications + WhatsApp once.
   */
  static async confirmBookingAfterPayment(
    serviceType: ServiceType,
    bookingId: string,
    paymentDetails: { paymentId?: string; orderId?: string; method?: string; amount?: number }
  ) {
    const { paymentId, orderId, method } = paymentDetails;

    switch (serviceType) {
      case 'OP_BOOKING':
      case 'VIDEO_CONSULTATION': {
        const existing = await prisma.oPBooking.findUnique({ where: { id: bookingId } });
        if (!existing) throw new Error(`OP appointment #${bookingId} not found`);

        const wasPending = existing.status === BookingStatus.PENDING;

        const updated = await prisma.oPBooking.update({
          where: { id: bookingId },
          data: {
            status: BookingStatus.WAITING,
            paymentStatus: 'PAID',
            paymentMethod: method || 'RAZORPAY',
            payoutEligible: !existing.isWalkIn,
          },
          include: {
            hospital: { select: { id: true, name: true } },
            doctor: { select: { id: true, name: true } },
            department: { select: { id: true, name: true } }
          }
        });

        // If it's a video consultation, ensure room is ready
        const isVideo = serviceType === 'VIDEO_CONSULTATION' || (updated.opType || '').toLowerCase().includes('video');
        if (isVideo) {
          const roomName = `room-${updated.id}`;
          await prisma.videoConsultation.upsert({
            where: { bookingId: updated.id },
            create: {
              bookingId: updated.id,
              roomName,
              status: 'SCHEDULED',
              scheduledDate: updated.appointmentDate
            },
            update: {
              status: 'SCHEDULED'
            }
          });
        }

        // Only fire confirmation notifications once when transitioning from PENDING
        if (wasPending) {
          sendNotification({
            hospitalId: updated.hospitalId,
            userId: updated.doctorId,
            title: isVideo ? 'New Video Consultation' : 'New OP Appointment',
            message: `Patient ${updated.patientName} booked with Dr. ${updated.doctor.name} (${updated.department.name}) at ${updated.timeSlot}`,
            type: 'appointment',
            metadata: {
              appointmentId: updated.id,
              patientName: updated.patientName,
              doctorName: updated.doctor.name,
              departmentName: updated.department.name,
              timeSlot: updated.timeSlot,
              date: updated.appointmentDate,
              targetRoles: ['RECEPTIONIST', 'HOSPITAL_ADMIN', 'DOCTOR']
            },
            targetRoles: ['RECEPTIONIST', 'HOSPITAL_ADMIN', 'DOCTOR']
          }).catch(console.error);

          if (updated.patientId) {
            const displayDate = new Date(updated.appointmentDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
            sendNotification({
              hospitalId: null,
              userId: updated.patientId,
              title: 'Booking Confirmed',
              message: `Your ${isVideo ? 'video ' : ''}consultation with Dr. ${updated.doctor.name} is confirmed for ${displayDate} at ${updated.timeSlot}.`,
              type: 'BOOKING_CONFIRMED',
              metadata: {
                bookingId: updated.id,
                type: isVideo ? 'VIDEO' : 'OP',
                targetRoles: ['PATIENT']
              },
              targetRoles: ['PATIENT']
            }).catch(console.error);
          }

          import('../whatsapp/whatsapp-notifications.service').then(({ WhatsAppNotificationService }) => {
            WhatsAppNotificationService.sendAppointmentConfirmation(updated.id).catch(console.error);
          }).catch(console.error);
        }

        return updated;
      }

      case 'LAB_BOOKING':
      case 'HOME_SAMPLE': {
        const existing = await prisma.labBooking.findUnique({ where: { id: bookingId } });
        if (!existing) throw new Error(`Lab booking #${bookingId} not found`);

        const wasPending = existing.status === LabBookingStatus.PAYMENT_PENDING;

        const updated = await prisma.labBooking.update({
          where: { id: bookingId },
          data: {
            status: LabBookingStatus.REQUESTED,
            paymentStatus: 'PAID',
            paymentMethod: method || 'RAZORPAY',
            payoutEligible: true,
          },
          include: {
            patient: { select: { id: true, name: true } }
          }
        });

        if (wasPending) {
          const isHome = updated.bookingType === 'HOME_COLLECTION' || serviceType === 'HOME_SAMPLE';

          sendNotification({
            hospitalId: updated.hospitalId,
            title: `New Lab Test Order`,
            message: `New ${isHome ? 'Home Collection' : 'Walk-in'} order placed by ${updated.patient?.name || 'Patient'}`,
            type: 'lab',
            metadata: {
              bookingId: updated.id,
              bookingType: updated.bookingType,
              targetRoles: ['LAB_ADMIN', 'HOSPITAL_ADMIN']
            },
            targetRoles: ['LAB_ADMIN', 'HOSPITAL_ADMIN']
          }).catch(console.error);

          const displayDate = updated.collectionDate
            ? new Date(updated.collectionDate).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })
            : 'shortly';
          const timeText = updated.collectionTimeSlot ? ` at ${updated.collectionTimeSlot}` : '';

          sendNotification({
            hospitalId: null,
            userId: updated.patientId,
            title: 'Booking Confirmed',
            message: `Your ${isHome ? 'Home Sample Collection' : 'Lab Test'} booking is confirmed for ${displayDate}${timeText}.`,
            type: 'BOOKING_CONFIRMED',
            metadata: {
              bookingId: updated.id,
              type: isHome ? 'HOME_SAMPLE' : 'LAB',
              targetRoles: ['PATIENT']
            },
            targetRoles: ['PATIENT']
          }).catch(console.error);

          import('../whatsapp/whatsapp-notifications.service').then(({ WhatsAppNotificationService }) => {
            WhatsAppNotificationService.sendLabBookingConfirmation(updated.id).catch(console.error);
          }).catch(console.error);
        }

        return updated;
      }

      case 'HOME_NURSING': {
        const existing = await prisma.homeNursingBooking.findUnique({ where: { id: bookingId } });
        if (!existing) throw new Error(`Home nursing booking #${bookingId} not found`);

        const wasPending = existing.status === 'PAYMENT_PENDING' || existing.paymentStatus !== 'PAID';

        const updated = await prisma.homeNursingBooking.update({
          where: { id: bookingId },
          data: {
            status: 'CONFIRMED',
            paymentStatus: 'PAID',
            paymentMethod: method || 'RAZORPAY',
            payoutEligible: true,
          },
          include: {
            service: { select: { name: true } }
          }
        });

        if (wasPending) {
          const displayDate = new Date(updated.serviceDate).toLocaleDateString('en-US', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
          const serviceName = updated.service?.name || 'Home Nursing';

          sendNotification({
            hospitalId: null,
            userId: updated.userId,
            title: 'Booking Confirmed',
            message: `Your Home Nursing service (${serviceName}) is confirmed for ${displayDate} at ${updated.timeSlot}.`,
            type: 'BOOKING_CONFIRMED',
            metadata: {
              bookingId: updated.id,
              type: 'HOME_NURSING',
              targetRoles: ['PATIENT']
            },
            targetRoles: ['PATIENT']
          }).catch(console.error);

          sendNotification({
            hospitalId: updated.hospitalId,
            userId: updated.nurseId,
            title: 'New Home Nursing Booking',
            message: `Patient ${updated.patientName} booked ${serviceName} for ${displayDate} at ${updated.timeSlot}.`,
            type: 'activity',
            metadata: {
              bookingId: updated.id,
              type: 'HOME_NURSING',
              targetRoles: ['HOSPITAL_ADMIN', 'NURSE']
            },
            targetRoles: ['HOSPITAL_ADMIN', 'NURSE']
          }).catch(console.error);

          import('../whatsapp/whatsapp-notifications.service').then(({ WhatsAppNotificationService }) => {
            WhatsAppNotificationService.sendHomeNursingConfirmation(updated.id).catch(console.error);
          }).catch(console.error);
        }

        return updated;
      }

      default:
        throw new Error(`Unknown service type: ${serviceType}`);
    }
  }

  /**
   * 4b. Safely cleans up an unpaid PENDING/PAYMENT_PENDING draft booking if payment was cancelled or failed
   */
  static async cancelPendingBooking(
    serviceType: ServiceType,
    bookingId: string,
    actor?: { id: string; role?: string; hospitalId?: string | null }
  ) {
    if (actor) {
      await this.assertBookingAccess(serviceType, bookingId, actor);
    }

    // Never delete if any PAID transaction exists for this booking
    const paidTx = await prisma.paymentTransaction.findFirst({
      where: { bookingId, status: 'PAID' }
    });
    if (paidTx) {
      return { cancelled: false, reason: 'Payment already completed' };
    }

    await prisma.paymentTransaction.updateMany({
      where: { bookingId, status: 'CREATED' },
      data: {
        status: 'CANCELLED',
        failureReason: 'Payment cancelled or failed before completion'
      }
    });

    let deletedCount = 0;

    switch (serviceType) {
      case 'OP_BOOKING':
      case 'VIDEO_CONSULTATION': {
        const res = await prisma.oPBooking.deleteMany({
          where: {
            id: bookingId,
            status: BookingStatus.PENDING
          }
        });
        deletedCount = res.count;
        break;
      }

      case 'LAB_BOOKING':
      case 'HOME_SAMPLE': {
        const res = await prisma.labBooking.deleteMany({
          where: {
            id: bookingId,
            status: LabBookingStatus.PAYMENT_PENDING
          }
        });
        deletedCount = res.count;
        break;
      }

      case 'HOME_NURSING': {
        const res = await prisma.homeNursingBooking.deleteMany({
          where: {
            id: bookingId,
            status: 'PAYMENT_PENDING',
            paymentStatus: 'PENDING'
          }
        });
        deletedCount = res.count;
        break;
      }
    }

    return { cancelled: deletedCount > 0, deletedCount };
  }

  /**
   * 5. Verifies and finalizes a payment from standard checkout callback
   */
  static async verifyPayment(params: VerifyPaymentParams) {
    const { orderId, paymentId, signature, serviceType, bookingId, userId, userRole, userHospitalId } = params;

    if (userId) {
      await this.assertBookingAccess(serviceType, bookingId, {
        id: userId,
        role: userRole,
        hospitalId: userHospitalId
      });
    }

    // Bind transaction strictly to expected booking, service type, and owner before signature/state mutation
    const existingTx = await prisma.paymentTransaction.findUnique({
      where: { orderId },
    });
    if (!existingTx) {
      const err: any = new Error('Payment transaction not found for this order.');
      err.statusCode = 404;
      throw err;
    }
    if (existingTx.bookingId !== bookingId || existingTx.serviceType !== serviceType) {
      const err: any = new Error('Payment transaction does not match the specified booking.');
      err.statusCode = 403;
      throw err;
    }
    if (userId && userRole !== 'SUPER_ADMIN' && existingTx.userId && existingTx.userId !== userId) {
      const err: any = new Error('Payment transaction does not belong to this user.');
      err.statusCode = 403;
      throw err;
    }
    if (existingTx.status === 'PAID') {
      if (existingTx.paymentId && existingTx.paymentId !== paymentId) {
        const err: any = new Error('Order has already been paid with a different payment reference.');
        err.statusCode = 409;
        throw err;
      }
      const booking = await this.confirmBookingAfterPayment(serviceType, bookingId, {
        paymentId: existingTx.paymentId || paymentId,
        orderId,
        method: existingTx.method || 'RAZORPAY_CHECKOUT',
        amount: existingTx.amount,
      });
      return {
        success: true,
        alreadyPaid: true,
        transaction: existingTx,
        booking,
      };
    }

    // Cryptographic signature verification
    const isValid = this.verifySignature(orderId, paymentId, signature);
    if (!isValid) {
      // Record failed transaction attempt only if not already paid
      await prisma.paymentTransaction.updateMany({
        where: { orderId, status: { not: 'PAID' } },
        data: {
          status: 'FAILED',
          failureReason: 'Cryptographic signature mismatch'
        }
      });
      throw new Error('Invalid payment signature. Verification failed.');
    }

    // Atomic conditional update to PAID (prevents replay/race double confirmation)
    const updateRes = await prisma.paymentTransaction.updateMany({
      where: { orderId, bookingId, serviceType, status: { not: 'PAID' } },
      data: {
        paymentId,
        signature,
        status: 'PAID',
        method: 'RAZORPAY_CHECKOUT'
      }
    });
    if (updateRes.count === 0) {
      const err: any = new Error('Payment transaction could not be finalized (already processed).');
      err.statusCode = 409;
      throw err;
    }

    const transaction = await prisma.paymentTransaction.findUniqueOrThrow({
      where: { orderId },
    });

    // Confirm booking
    const confirmedBooking = await this.confirmBookingAfterPayment(serviceType, bookingId, {
      paymentId,
      orderId,
      method: 'RAZORPAY_CHECKOUT',
      amount: transaction.amount
    });

    return {
      success: true,
      transaction,
      booking: confirmedBooking
    };
  }

  /**
   * 6. Webhook verification using RAZORPAY_WEBHOOK_SECRET and raw request body
   */
  static verifyWebhookSignature(rawBody: string, signature: string, customSecret?: string): boolean {
    const secret = (customSecret || env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET)?.trim();
    if (!secret) throw new Error('RAZORPAY_WEBHOOK_SECRET is not configured on server.');

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');

    const expectedBuffer = Buffer.from(expectedSignature, 'utf-8');
    const signatureBuffer = Buffer.from(signature, 'utf-8');

    if (expectedBuffer.length !== signatureBuffer.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuffer, signatureBuffer);
  }

  /**
   * 7. Webhook Handler with idempotency
   */
  static async processWebhookEvent(rawBody: string, signature: string, eventId?: string) {
    // 1. Cryptographic validation of webhook payload
    const isValid = this.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      throw new Error('Invalid webhook signature');
    }

    const payload = JSON.parse(rawBody);
    const event = payload.event;

    // 2. Idempotency check with eventId
    if (eventId) {
      const existing = await prisma.paymentWebhookLog.findUnique({
        where: { eventId }
      });
      if (existing) {
        console.log(`[RazorpayWebhook] Duplicate event ${eventId} (${event}) skipped.`);
        return { status: 'duplicate_skipped' };
      }

      await prisma.paymentWebhookLog.create({
        data: {
          eventId,
          event,
          payload,
          processed: false
        }
      });
    }

    // 3. Process supported events
    if (event === 'payment.captured' || event === 'order.paid') {
      const paymentEntity = payload.payload?.payment?.entity;
      const orderId = paymentEntity?.order_id || payload.payload?.order?.entity?.id;
      const paymentId = paymentEntity?.id;
      const method = paymentEntity?.method || 'WEBHOOK';

      if (orderId) {
        const transaction = await prisma.paymentTransaction.findUnique({
          where: { orderId }
        });

        if (transaction && transaction.status !== 'PAID') {
          const paidAmountPaise = Number(paymentEntity?.amount);
          const paidCurrency = String(paymentEntity?.currency || '').toUpperCase();
          const expectedAmountPaise = Math.round(transaction.amount * 100);
          const expectedCurrency = (transaction.currency || 'INR').toUpperCase();

          const amountValid = Number.isFinite(paidAmountPaise) && Math.abs(paidAmountPaise - expectedAmountPaise) <= 5;
          const currencyValid = !paidCurrency || paidCurrency === expectedCurrency;

          if (!amountValid || !currencyValid) {
            await prisma.paymentTransaction.update({
              where: { orderId },
              data: {
                paymentId: paymentId || transaction.paymentId,
                status: 'FAILED',
                failureReason: `Razorpay webhook mismatch (amount=${paidAmountPaise}, currency=${paidCurrency || 'N/A'})`
              }
            });
          } else {
            await prisma.paymentTransaction.update({
              where: { orderId },
              data: {
                paymentId: paymentId || transaction.paymentId,
                status: 'PAID',
                method
              }
            });

            await this.confirmBookingAfterPayment(
              transaction.serviceType as ServiceType,
              transaction.bookingId,
              { paymentId, orderId, method, amount: transaction.amount }
            );

            console.log(`[RazorpayWebhook] Successfully confirmed booking #${transaction.bookingId} (${transaction.serviceType}) via ${event}`);
          }
        }
      }
    } else if (event === 'payment.failed') {
      const paymentEntity = payload.payload?.payment?.entity;
      const orderId = paymentEntity?.order_id;
      const reason = paymentEntity?.error_description || 'Payment failed';

      if (orderId) {
        await prisma.paymentTransaction.updateMany({
          where: { orderId },
          data: {
            status: 'FAILED',
            failureReason: reason
          }
        });
      }
    }

    // Mark webhook log as processed
    if (eventId) {
      await prisma.paymentWebhookLog.update({
        where: { eventId },
        data: { processed: true }
      });
    }

    return { status: 'processed', event };
  }

  // ===========================================================================
  // PayU Hosted Payment Gateway Integration
  // ===========================================================================

  /**
   * Computes PayU Hosted Checkout SHA-512 request hash:
   * sha512(key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT)
   */
  static generatePayuRequestHash(
    fields: {
      key: string;
      txnid: string;
      amount: string;
      productinfo: string;
      firstname: string;
      email: string;
      udf1?: string;
      udf2?: string;
      udf3?: string;
      udf4?: string;
      udf5?: string;
    },
    salt: string
  ): string {
    const hashString = [
      fields.key,
      fields.txnid,
      fields.amount,
      fields.productinfo,
      fields.firstname,
      fields.email,
      fields.udf1 || '',
      fields.udf2 || '',
      fields.udf3 || '',
      fields.udf4 || '',
      fields.udf5 || '',
      '',
      '',
      '',
      '',
      '',
      salt,
    ].join('|');

    return crypto.createHash('sha512').update(hashString, 'utf8').digest('hex').toLowerCase();
  }

  /**
   * Verifies PayU reverse SHA-512 response hash using constant-time comparison:
   * sha512([additional_charges|]SALT|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key)
   */
  static verifyPayuResponseHash(
    payload: Record<string, any>,
    customKey?: string,
    customSalt?: string
  ): boolean {
    const receivedHash = String(payload?.hash || '').trim().toLowerCase();
    if (!receivedHash) return false;

    const cfg = customKey && customSalt
      ? { key: customKey.trim(), salt: customSalt.trim() }
      : getPayuConfig();

    const additionalCharges = String(payload?.additional_charges ?? '').trim();
    const parts = [
      ...(additionalCharges ? [additionalCharges] : []),
      cfg.salt,
      String(payload?.status ?? ''),
      '',
      '',
      '',
      '',
      '',
      String(payload?.udf5 ?? ''),
      String(payload?.udf4 ?? ''),
      String(payload?.udf3 ?? ''),
      String(payload?.udf2 ?? ''),
      String(payload?.udf1 ?? ''),
      String(payload?.email ?? ''),
      String(payload?.firstname ?? ''),
      String(payload?.productinfo ?? ''),
      String(payload?.amount ?? ''),
      String(payload?.txnid ?? ''),
      String(payload?.key ?? cfg.key),
    ];

    const expectedHash = crypto.createHash('sha512').update(parts.join('|'), 'utf8').digest('hex').toLowerCase();
    const expectedBuf = Buffer.from(expectedHash, 'utf8');
    const receivedBuf = Buffer.from(receivedHash, 'utf8');

    if (expectedBuf.length !== receivedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuf, receivedBuf);
  }

  /**
   * Server-to-Server PayU transaction verification via verify_payment API
   * (used when an incoming webhook omits the reverse hash field).
   */
  static async verifyPayuServerTransaction(txnid: string): Promise<{
    verified: boolean;
    status?: string;
    mihpayid?: string;
    mode?: string;
    amount?: number;
    error?: string;
  }> {
    try {
      const cfg = getPayuConfig();
      const command = 'verify_payment';
      const reqHash = crypto
        .createHash('sha512')
        .update(`${cfg.key}|${command}|${txnid}|${cfg.salt}`, 'utf8')
        .digest('hex')
        .toLowerCase();

      const body = new URLSearchParams({
        key: cfg.key,
        command,
        var1: txnid,
        hash: reqHash,
      });

      const res = await fetch(cfg.verifyApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        return { verified: false, error: `PayU verify_payment HTTP ${res.status}` };
      }

      const json: any = await res.json();
      const txDetail = json?.transaction_details?.[txnid];
      if (!txDetail) {
        return { verified: false, error: 'Transaction not found in PayU verify_payment response' };
      }

      const txStatus = String(txDetail.status || '').toLowerCase();
      return {
        verified: txStatus === 'success',
        status: txStatus,
        mihpayid: txDetail.mihpayid ? String(txDetail.mihpayid) : undefined,
        mode: txDetail.mode ? String(txDetail.mode) : undefined,
        amount: txDetail.amt ? Number(txDetail.amt) : undefined,
      };
    } catch (err: any) {
      return { verified: false, error: err.message || 'PayU server verification error' };
    }
  }

  /**
   * Creates a PayU Hosted checkout payload with authoritative server-calculated amount & SHA-512 hash.
   */
  static async createPayuOrder(params: CreateOrderParams) {
    const payuCfg = getPayuConfig();
    const { serviceType, bookingId, userId, userRole, userHospitalId, notes = {} } = params;

    await this.assertBookingAccess(serviceType, bookingId, {
      id: userId,
      role: userRole,
      hospitalId: userHospitalId,
    });

    const { amountInINR, amountInPaise, hospitalId, description } =
      await this.calculateAuthoritativeAmount(serviceType, bookingId);

    // Fetch authoritative user details for PayU mandatory fields
    const userRecord = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true, phone: true },
    });

    const sanitizeText = (val: string, maxLen: number, fallback: string) => {
      const cleaned = val.replace(/[|\r\n<>]+/g, ' ').replace(/\s+/g, ' ').trim();
      return (cleaned || fallback).slice(0, maxLen);
    };

    const firstname = sanitizeText(params.customer?.name || userRecord?.name || 'Patient', 60, 'Patient');
    const rawEmail = (params.customer?.email || userRecord?.email || '').trim();
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : 'patient@mediquee.in';
    const rawPhone = (params.customer?.phone || userRecord?.phone || '').replace(/\D/g, '');
    const phone = rawPhone.length >= 10 ? rawPhone.slice(-10) : '9999999999';

    // PayU txnid must be alphanumeric and <= 25 chars
    const txnid = `MQ${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`.slice(0, 25);
    const amountStr = amountInINR.toFixed(2);
    const productinfo = sanitizeText(description, 95, 'MediQuee Healthcare Service');

    const safeFrontendOrigin = this.resolveSafeFrontendOrigin(params.frontendOrigin);
    const rawCallbackBase = (
      env.PAYU_CALLBACK_BASE_URL ||
      params.callbackBaseUrl ||
      (env.NODE_ENV === 'production' ? 'https://api.mediquee.in' : 'http://127.0.0.1:5000')
    ).replace(/\/+$/, '');
    const callbackUrl = `${rawCallbackBase}/api/v1/payments/payu/callback`;

    const shortServiceCode = serviceType.replace('_BOOKING', '').slice(0, 4).toLowerCase();
    const receiptId = `payu_${shortServiceCode}_${bookingId.replace(/-/g, '').slice(0, 12)}_${Date.now().toString().slice(-4)}`;

    const fieldsWithoutHash = {
      key: payuCfg.key,
      txnid,
      amount: amountStr,
      productinfo,
      firstname,
      email,
      udf1: serviceType,
      udf2: bookingId,
      udf3: userId,
      udf4: safeFrontendOrigin,
      udf5: '',
    };

    const hash = this.generatePayuRequestHash(fieldsWithoutHash, payuCfg.salt);

    await prisma.paymentTransaction.upsert({
      where: { orderId: txnid },
      create: {
        orderId: txnid,
        serviceType,
        bookingId,
        userId,
        amount: amountInINR,
        amountInPaise,
        currency: 'INR',
        status: 'CREATED',
        method: 'PAYU_HOSTED',
        receipt: receiptId,
        metadata: {
          gateway: 'payu',
          payuMode: payuCfg.mode,
          description,
          hospitalId,
          returnOrigin: safeFrontendOrigin,
          ...notes,
        },
      },
      update: {
        amount: amountInINR,
        amountInPaise,
        status: 'CREATED',
        method: 'PAYU_HOSTED',
        receipt: receiptId,
      },
    });

    return {
      gateway: 'payu' as const,
      orderId: txnid,
      amount: amountInPaise,
      amountInINR,
      currency: 'INR',
      keyId: payuCfg.key,
      serviceType,
      bookingId,
      description,
      receipt: receiptId,
      payu: {
        actionUrl: payuCfg.checkoutUrl,
        fields: {
          ...fieldsWithoutHash,
          phone,
          surl: callbackUrl,
          furl: callbackUrl,
          hash,
        },
      },
    };
  }

  /**
   * Handles PayU surl / furl POST browser redirect callback.
   * Always verifies PayU's reverse SHA-512 hash and returns an allowlisted frontend redirect URL.
   */
  static async processPayuCallback(payload: Record<string, any>): Promise<{
    verified: boolean;
    status: 'success' | 'failed';
    txnid: string;
    mihpayid?: string;
    serviceType?: ServiceType;
    bookingId?: string;
    reason?: string;
    redirectUrl: string;
  }> {
    const txnid = String(payload?.txnid || '').trim();
    const rawStatus = String(payload?.status || '').trim().toLowerCase();
    const mihpayid = payload?.mihpayid ? String(payload.mihpayid).trim() : undefined;
    const mode = payload?.mode ? String(payload.mode).trim() : undefined;
    const rawReason = String(payload?.error_Message || payload?.error || '').trim();

    const transaction = txnid
      ? await prisma.paymentTransaction.findUnique({ where: { orderId: txnid } })
      : null;

    const meta = (transaction?.metadata as Record<string, any> | null) || {};
    const safeOrigin = this.resolveSafeFrontendOrigin(meta.returnOrigin || payload?.udf4);
    const serviceType = (transaction?.serviceType || payload?.udf1 || '') as ServiceType;
    const bookingId = String(transaction?.bookingId || payload?.udf2 || '');

    const buildRedirect = (outcome: 'success' | 'failed', reason?: string) => {
      const qs = new URLSearchParams({
        gateway: 'payu',
        status: outcome,
        ...(txnid ? { txnid } : {}),
        ...(serviceType ? { serviceType } : {}),
        ...(bookingId ? { bookingId } : {}),
        ...(mihpayid ? { paymentId: mihpayid } : {}),
        ...(reason ? { reason: reason.slice(0, 180) } : {}),
      });
      return `${safeOrigin}/payment/status?${qs.toString()}`;
    };

    if (!txnid || !transaction) {
      return {
        verified: false,
        status: 'failed',
        txnid,
        reason: 'Payment transaction record not found',
        redirectUrl: buildRedirect('failed', 'Payment transaction record not found'),
      };
    }

    const isHashValid = this.verifyPayuResponseHash(payload);
    if (!isHashValid) {
      await prisma.paymentTransaction.updateMany({
        where: { orderId: txnid, status: { not: 'PAID' } },
        data: {
          status: 'FAILED',
          failureReason: 'PayU reverse SHA-512 hash mismatch',
        },
      });
      return {
        verified: false,
        status: 'failed',
        txnid,
        serviceType,
        bookingId,
        reason: 'Payment signature verification failed',
        redirectUrl: buildRedirect('failed', 'Payment signature verification failed'),
      };
    }

    const paidAmount = Number(payload?.amount || 0);
    const amountMatches = Math.abs(paidAmount - transaction.amount) <= 0.05;

    if (rawStatus === 'success' && amountMatches) {
      const payMethod = mode ? `PAYU_${mode.toUpperCase()}` : 'PAYU_HOSTED';

      if (transaction.status !== 'PAID') {
        await prisma.paymentTransaction.update({
          where: { orderId: txnid },
          data: {
            paymentId: mihpayid || txnid,
            signature: String(payload.hash || ''),
            status: 'PAID',
            method: payMethod,
          },
        });
      }

      await this.confirmBookingAfterPayment(serviceType, bookingId, {
        paymentId: mihpayid || txnid,
        orderId: txnid,
        method: payMethod,
        amount: transaction.amount,
      });

      return {
        verified: true,
        status: 'success',
        txnid,
        mihpayid,
        serviceType,
        bookingId,
        redirectUrl: buildRedirect('success'),
      };
    }

    const failureReason = !amountMatches && rawStatus === 'success'
      ? 'Paid amount mismatch detected'
      : (rawReason || `Payment ${rawStatus || 'failed'}`);

    if (transaction.status !== 'PAID') {
      await prisma.paymentTransaction.update({
        where: { orderId: txnid },
        data: {
          paymentId: mihpayid || transaction.paymentId,
          status: 'FAILED',
          failureReason,
        },
      });

      if (serviceType && bookingId) {
        await this.cancelPendingBooking(serviceType, bookingId);
      }
    }

    return {
      verified: true,
      status: 'failed',
      txnid,
      mihpayid,
      serviceType,
      bookingId,
      reason: failureReason,
      redirectUrl: buildRedirect('failed', failureReason),
    };
  }

  /**
   * Handles PayU asynchronous Server-to-Server Webhook notifications with idempotency & verification.
   */
  static async processPayuWebhook(payload: Record<string, any>) {
    const txnid = String(payload?.txnid || payload?.merchantTransactionId || '').trim();
    const rawStatus = String(payload?.status || '').trim().toLowerCase();
    const mihpayid = payload?.mihpayid || payload?.paymentId
      ? String(payload.mihpayid || payload.paymentId).trim()
      : undefined;
    const mode = payload?.mode || payload?.paymentMode
      ? String(payload.mode || payload.paymentMode).trim()
      : 'WEBHOOK';

    if (!txnid) {
      throw new Error('Missing txnid in PayU webhook payload');
    }

    // Verify authenticity: either via reverse hash (when supplied) or authoritative verify_payment API call
    let verifiedAmount: number | undefined =
      payload?.amount !== undefined && payload?.amount !== '' ? Number(payload.amount) : undefined;
    const paidCurrency = String(payload?.currency || '').trim().toUpperCase();

    if (payload?.hash) {
      const validHash = this.verifyPayuResponseHash(payload);
      if (!validHash) {
        throw new Error('Invalid PayU webhook hash signature');
      }
    } else {
      const s2s = await this.verifyPayuServerTransaction(txnid);
      if (!s2s.verified) {
        throw new Error(s2s.error || 'PayU S2S transaction verification failed');
      }
      if (s2s.amount !== undefined) {
        verifiedAmount = s2s.amount;
      }
      // Reject forged status claims that contradict authoritative S2S state
      const s2sStatus = String(s2s.status || '').trim().toLowerCase();
      if (s2sStatus && rawStatus && s2sStatus !== rawStatus && !(s2sStatus === 'captured' && rawStatus === 'success')) {
        throw new Error(`PayU webhook status mismatch: payload=${rawStatus}, verified=${s2sStatus}`);
      }
    }

    const normalizedEvent = `payu.${rawStatus || 'unknown'}`;
    const eventId = `payu_${mihpayid || txnid}_${rawStatus || 'unknown'}`;

    const existingLog = await prisma.paymentWebhookLog.findUnique({
      where: { eventId },
    });
    if (existingLog) {
      return { status: 'duplicate_skipped', eventId };
    }

    await prisma.paymentWebhookLog.create({
      data: {
        eventId,
        event: normalizedEvent,
        payload,
        processed: false,
      },
    });

    const transaction = await prisma.paymentTransaction.findUnique({
      where: { orderId: txnid },
    });

    if (transaction) {
      if (rawStatus === 'success' || rawStatus === 'captured') {
        const expectedCurrency = (transaction.currency || 'INR').toUpperCase();
        const amountValid =
          verifiedAmount !== undefined &&
          Number.isFinite(verifiedAmount) &&
          Math.abs(verifiedAmount - transaction.amount) <= 0.05;
        const currencyValid = !paidCurrency || paidCurrency === expectedCurrency;

        if (!amountValid || !currencyValid) {
          if (transaction.status !== 'PAID') {
            await prisma.paymentTransaction.update({
              where: { orderId: txnid },
              data: {
                paymentId: mihpayid || transaction.paymentId || txnid,
                status: 'FAILED',
                failureReason: `PayU webhook mismatch (amount=${verifiedAmount ?? 'missing'}, currency=${paidCurrency || 'N/A'})`,
              },
            });
          }
        } else {
          const payMethod = `PAYU_${mode.toUpperCase()}`;
          if (transaction.status !== 'PAID') {
            await prisma.paymentTransaction.update({
              where: { orderId: txnid },
              data: {
                paymentId: mihpayid || transaction.paymentId || txnid,
                status: 'PAID',
                method: payMethod,
              },
            });

            await this.confirmBookingAfterPayment(
              transaction.serviceType as ServiceType,
              transaction.bookingId,
              {
                paymentId: mihpayid || txnid,
                orderId: txnid,
                method: payMethod,
                amount: transaction.amount,
              }
            );
          }
        }
      } else if (rawStatus === 'failed' || rawStatus === 'failure') {
        if (transaction.status !== 'PAID') {
          await prisma.paymentTransaction.update({
            where: { orderId: txnid },
            data: {
              status: 'FAILED',
              failureReason: String(payload?.error_Message || payload?.error || 'PayU payment failed'),
            },
          });
        }
      }
    }

    await prisma.paymentWebhookLog.update({
      where: { eventId },
      data: { processed: true },
    });

    return { status: 'processed', event: normalizedEvent, txnid };
  }

  /**
   * Returns authenticated payment status for frontend redirect confirmation screen.
   */
  static async getPaymentStatus(
    orderId: string,
    actor: { id: string; role?: string }
  ) {
    const tx = await prisma.paymentTransaction.findUnique({
      where: { orderId },
    });

    if (!tx) {
      const err: any = new Error('Payment transaction not found');
      err.statusCode = 404;
      throw err;
    }

    if (actor.role !== 'SUPER_ADMIN' && tx.userId !== actor.id) {
      const err: any = new Error('Access denied for this payment transaction');
      err.statusCode = 403;
      throw err;
    }

    return {
      orderId: tx.orderId,
      paymentId: tx.paymentId,
      serviceType: tx.serviceType as ServiceType,
      bookingId: tx.bookingId,
      amount: tx.amount,
      currency: tx.currency,
      status: tx.status,
      method: tx.method,
      failureReason: tx.failureReason,
      metadata: tx.metadata,
    };
  }

  /**
   * Marks a Pay at Hospital / cash / counter booking as PAID once collected by authorized hospital/lab staff.
   * Keeps payoutEligible = false so hospital direct collections are excluded from online payouts.
   */
  static async markPayAtHospitalCollected(params: {
    serviceType: ServiceType;
    bookingId: string;
    actor: { id: string; role?: string; hospitalId?: string | null };
  }) {
    const { serviceType, bookingId, actor } = params;
    const allowedStaffRoles = new Set([
      'SUPER_ADMIN',
      'HOSPITAL_ADMIN',
      'RECEPTIONIST',
      'DOCTOR',
      'LAB_ADMIN',
      'NURSE',
      'HOSPITAL',
      'LAB_TECHNICIAN',
    ]);

    const role = String(actor.role || '').toUpperCase();
    if (!allowedStaffRoles.has(role)) {
      const err: any = new Error('Forbidden: Only authorized hospital or lab staff can mark Pay at Hospital payments as collected.');
      err.statusCode = 403;
      throw err;
    }

    const assertHospitalAccess = (hospitalId?: string | null, status?: string | null) => {
      if (role !== 'SUPER_ADMIN' && (!actor.hospitalId || actor.hospitalId !== hospitalId)) {
        const err: any = new Error('Forbidden: You are not authorized to collect payment for another hospital.');
        err.statusCode = 403;
        throw err;
      }
      if (status === 'CANCELLED') {
        const err: any = new Error('Cannot mark a cancelled booking as paid.');
        err.statusCode = 400;
        throw err;
      }
    };

    switch (serviceType) {
      case 'OP_BOOKING':
      case 'VIDEO_CONSULTATION': {
        const existing = await prisma.oPBooking.findUnique({ where: { id: bookingId } });
        if (!existing) {
          const err: any = new Error(`Appointment #${bookingId} not found`);
          err.statusCode = 404;
          throw err;
        }
        assertHospitalAccess(existing.hospitalId, existing.status);
        if (existing.paymentMethod && !isPayAtHospitalMethod(existing.paymentMethod)) {
          const err: any = new Error('Only Pay at Hospital / counter bookings can be marked collected manually.');
          err.statusCode = 400;
          throw err;
        }

        const updated = await prisma.oPBooking.update({
          where: { id: bookingId },
          data: {
            paymentStatus: 'PAID',
            paymentMethod: existing.paymentMethod || 'PAY_AT_HOSPITAL',
            payoutEligible: false,
            ...(existing.status === BookingStatus.PENDING ? { status: BookingStatus.WAITING } : {}),
          },
          select: {
            id: true,
            status: true,
            paymentStatus: true,
            paymentMethod: true,
            payoutEligible: true,
            fee: true,
          },
        });
        return { serviceType, ...updated };
      }

      case 'LAB_BOOKING':
      case 'HOME_SAMPLE': {
        const existing = await prisma.labBooking.findUnique({ where: { id: bookingId } });
        if (!existing) {
          const err: any = new Error(`Lab booking #${bookingId} not found`);
          err.statusCode = 404;
          throw err;
        }
        assertHospitalAccess(existing.hospitalId, existing.status);
        if (existing.paymentMethod && !isPayAtHospitalMethod(existing.paymentMethod)) {
          const err: any = new Error('Only Pay at Hospital / counter bookings can be marked collected manually.');
          err.statusCode = 400;
          throw err;
        }

        const updated = await prisma.labBooking.update({
          where: { id: bookingId },
          data: {
            paymentStatus: 'PAID',
            paymentMethod: existing.paymentMethod || 'PAY_AT_HOSPITAL',
            payoutEligible: false,
            ...(existing.status === LabBookingStatus.PAYMENT_PENDING
              ? { status: LabBookingStatus.REQUESTED }
              : {}),
          },
          select: {
            id: true,
            status: true,
            paymentStatus: true,
            paymentMethod: true,
            payoutEligible: true,
            totalAmount: true,
          },
        });
        return { serviceType, ...updated };
      }

      case 'HOME_NURSING': {
        const existing = await prisma.homeNursingBooking.findUnique({ where: { id: bookingId } });
        if (!existing) {
          const err: any = new Error(`Home nursing booking #${bookingId} not found`);
          err.statusCode = 404;
          throw err;
        }
        assertHospitalAccess(existing.hospitalId, existing.status);
        if (existing.paymentMethod && !isPayAtHospitalMethod(existing.paymentMethod)) {
          const err: any = new Error('Only Pay at Hospital / counter bookings can be marked collected manually.');
          err.statusCode = 400;
          throw err;
        }

        const updated = await prisma.homeNursingBooking.update({
          where: { id: bookingId },
          data: {
            paymentStatus: 'PAID',
            paymentMethod: existing.paymentMethod || 'PAY_AT_HOSPITAL',
            payoutEligible: false,
            ...(existing.status === 'PAYMENT_PENDING' ? { status: 'CONFIRMED' } : {}),
          },
          select: {
            id: true,
            status: true,
            paymentStatus: true,
            paymentMethod: true,
            payoutEligible: true,
            totalAmount: true,
          },
        });
        return { serviceType, ...updated };
      }

      default:
        throw new Error(`Unsupported service type: ${serviceType}`);
    }
  }
}
