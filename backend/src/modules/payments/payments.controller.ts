import { Request, Response, NextFunction } from 'express';
import { PaymentsService, PaymentGatewayType, ServiceType } from './payments.service';
import { env } from '../../config/env';
import { isRazorpayConfigured } from './razorpay.client';
import { isPayuConfigured } from './payu.client';

export const createPaymentOrder = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serviceType, bookingId, notes, gateway, frontendOrigin, customer } = req.body;

    if (!serviceType || !bookingId) {
      return res.status(400).json({
        success: false,
        error: { message: 'Missing required parameters: serviceType and bookingId are required.' }
      });
    }

    const validTypes: ServiceType[] = [
      'OP_BOOKING',
      'VIDEO_CONSULTATION',
      'LAB_BOOKING',
      'HOME_SAMPLE',
      'HOME_NURSING'
    ];

    if (!validTypes.includes(serviceType)) {
      return res.status(400).json({
        success: false,
        error: { message: `Invalid serviceType. Allowed values: ${validTypes.join(', ')}` }
      });
    }

    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { message: 'Authentication required to initiate payment' }
      });
    }

    const host = req.get('host');
    const callbackBaseUrl = host ? `${req.protocol}://${host}` : undefined;
    const requestedOrigin = frontendOrigin || (req.headers.origin as string | undefined);

    const orderData = await PaymentsService.createOrder({
      serviceType,
      bookingId,
      userId: req.user.id,
      userRole: req.user.role,
      userHospitalId: req.user.hospitalId,
      gateway: gateway as PaymentGatewayType | undefined,
      callbackBaseUrl,
      frontendOrigin: requestedOrigin,
      customer,
      notes
    });

    return res.status(200).json({
      success: true,
      data: orderData
    });
  } catch (err: any) {
    next(err);
  }
};

export const verifyPayment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { orderId, paymentId, signature, serviceType, bookingId } = req.body;

    if (!orderId || !paymentId || !signature || !serviceType || !bookingId) {
      return res.status(400).json({
        success: false,
        error: { message: 'Missing required payment verification parameters: orderId, paymentId, signature, serviceType, bookingId.' }
      });
    }

    const result = await PaymentsService.verifyPayment({
      orderId,
      paymentId,
      signature,
      serviceType,
      bookingId,
      userId: req.user?.id,
      userRole: req.user?.role,
      userHospitalId: req.user?.hospitalId
    });

    return res.status(200).json({
      success: true,
      message: 'Payment verified and booking confirmed successfully.',
      data: result
    });
  } catch (err: any) {
    const status = err.statusCode || 400;
    return res.status(status).json({
      success: false,
      error: { message: err.message || 'Payment verification failed' }
    });
  }
};

export const handleRazorpayWebhook = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const signature = (req.headers['x-razorpay-signature'] as string) || '';
    const eventId = (req.headers['x-razorpay-event-id'] as string) || '';

    // Use rawBody captured by express.json verify hook, or fallback
    const rawBody = (req as any).rawBody || JSON.stringify(req.body);

    if (!signature) {
      return res.status(400).json({ success: false, error: 'Missing x-razorpay-signature header' });
    }

    const result = await PaymentsService.processWebhookEvent(rawBody, signature, eventId);

    return res.status(200).json({
      success: true,
      status: 'ok',
      data: result
    });
  } catch (err: any) {
    console.error('[RazorpayWebhookError]', err.message);
    return res.status(400).json({
      success: false,
      error: err.message || 'Webhook verification failed'
    });
  }
};

export const getPaymentConfig = async (req: Request, res: Response) => {
  const activeGateway = PaymentsService.getActiveGateway();
  const payuConfigured = isPayuConfigured();
  const razorpayConfigured = isRazorpayConfigured();

  return res.status(200).json({
    success: true,
    data: {
      gateway: activeGateway,
      isConfigured: activeGateway !== 'none',
      keyId: activeGateway === 'payu'
        ? (env.PAYU_MERCHANT_KEY || process.env.PAYU_MERCHANT_KEY || '')
        : (env.RAZORPAY_KEY_ID || ''),
      payu: {
        isConfigured: payuConfigured,
        env: (env.PAYU_ENV || process.env.PAYU_ENV || 'test').toLowerCase() === 'live' ? 'live' : 'test',
        merchantKey: payuConfigured ? (env.PAYU_MERCHANT_KEY || process.env.PAYU_MERCHANT_KEY || '') : '',
      },
      razorpay: {
        isConfigured: razorpayConfigured,
      },
      currency: 'INR'
    }
  });
};

export const handlePayuCallback = async (req: Request, res: Response) => {
  try {
    const payload = Object.keys(req.body || {}).length > 0 ? req.body : req.query;
    const result = await PaymentsService.processPayuCallback(payload as Record<string, any>);
    return res.redirect(302, result.redirectUrl);
  } catch (err: any) {
    console.error('[PayUCallbackError]', err.message);
    const fallbackOrigin = PaymentsService.resolveSafeFrontendOrigin();
    const qs = new URLSearchParams({
      gateway: 'payu',
      status: 'failed',
      reason: err.message || 'Unable to process PayU callback',
    });
    return res.redirect(302, `${fallbackOrigin}/payment/status?${qs.toString()}`);
  }
};

export const handlePayuWebhook = async (req: Request, res: Response) => {
  try {
    const payload = (req.body && typeof req.body === 'object') ? req.body : {};
    const result = await PaymentsService.processPayuWebhook(payload as Record<string, any>);
    return res.status(200).json({
      success: true,
      status: 'ok',
      data: result
    });
  } catch (err: any) {
    console.error('[PayUWebhookError]', err.message);
    return res.status(400).json({
      success: false,
      error: err.message || 'PayU webhook verification failed'
    });
  }
};

export const getPaymentStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { message: 'Authentication required' }
      });
    }

    const orderId = String(req.params.orderId || '').trim();
    if (!orderId) {
      return res.status(400).json({
        success: false,
        error: { message: 'Missing orderId' }
      });
    }

    const result = await PaymentsService.getPaymentStatus(orderId, {
      id: req.user.id,
      role: req.user.role
    });

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err: any) {
    next(err);
  }
};

export const cancelPendingPayment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serviceType, bookingId } = req.body;
    if (!serviceType || !bookingId) {
      return res.status(400).json({
        success: false,
        error: { message: 'Missing serviceType or bookingId' }
      });
    }

    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { message: 'Authentication required to cancel pending booking' }
      });
    }

    const result = await PaymentsService.cancelPendingBooking(
      serviceType as ServiceType,
      bookingId,
      { id: req.user.id, role: req.user.role, hospitalId: req.user.hospitalId }
    );
    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err: any) {
    next(err);
  }
};

export const collectAtHospitalPayment = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        success: false,
        error: { message: 'Authentication required' }
      });
    }

    const { serviceType, bookingId } = req.body;
    const validTypes: ServiceType[] = [
      'OP_BOOKING',
      'VIDEO_CONSULTATION',
      'LAB_BOOKING',
      'HOME_SAMPLE',
      'HOME_NURSING',
    ];

    if (!serviceType || !bookingId || !validTypes.includes(serviceType)) {
      return res.status(400).json({
        success: false,
        error: { message: 'Valid serviceType and bookingId are required.' }
      });
    }

    const result = await PaymentsService.markPayAtHospitalCollected({
      serviceType,
      bookingId,
      actor: {
        id: req.user.id,
        role: req.user.role,
        hospitalId: req.user.hospitalId,
      },
    });

    return res.status(200).json({
      success: true,
      message: 'Pay at Hospital payment marked as collected.',
      data: result,
    });
  } catch (err: any) {
    const status = err.statusCode || 400;
    return res.status(status).json({
      success: false,
      error: { message: err.message || 'Unable to collect payment' }
    });
  }
};
