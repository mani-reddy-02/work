import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { WhatsAppClient } from './whatsapp.client';
import { WhatsAppOtpService } from './whatsapp-otp.service';
import { env } from '../../config/env';
import { authRateLimiter } from '../auth/auth.routes';

const router = Router();

function isValidMetaSignature(req: Request): boolean {
  const appSecret = env.WHATSAPP_APP_SECRET?.trim();
  if (!appSecret) {
    // Fail-closed in production when WHATSAPP_APP_SECRET is configured as required, or warn cleanly
    return process.env.NODE_ENV !== 'production' ? true : false;
  }

  const sigHeader = req.headers['x-hub-signature-256'];
  const headerVal = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
  if (!headerVal || !headerVal.startsWith('sha256=')) return false;

  const rawBody = (req as any).rawBody || JSON.stringify(req.body || {});
  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  const a = Buffer.from(headerVal, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * 1. Meta Webhook Verification Endpoint
 * Required by Meta during webhook subscription setup in Meta Developer App
 */
router.get('/webhook', (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  const configuredToken = (env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();
  const expectedToken =
    configuredToken ||
    (process.env.NODE_ENV !== 'production' ? 'mediquee_wa_verify_token_secure' : '');

  if (expectedToken && mode === 'subscribe' && token === expectedToken) {
    if (typeof challenge !== 'string' || !/^[0-9A-Za-z_-]{1,128}$/.test(challenge)) {
      return res.sendStatus(400);
    }
    console.log('[WhatsApp Webhook] Verification successful!');
    return res.status(200).type('text/plain').send(challenge);
  }

  console.warn('[WhatsApp Webhook] Verification failed. Token mismatch.');
  return res.sendStatus(403);
});

/**
 * 2. Meta Webhook Event Delivery
 * Receives message delivery receipts (sent, delivered, read, failed) from Meta Cloud API
 */
router.post('/webhook', async (req: Request, res: Response) => {
  try {
    if (!isValidMetaSignature(req)) {
      console.warn('[WhatsApp Webhook] Invalid Meta webhook signature.');
      return res.sendStatus(403);
    }

    const body = req.body;

    if (body.object === 'whatsapp_business_account') {
      const entries = body.entry || [];
      for (const entry of entries) {
        const changes = entry.changes || [];
        for (const change of changes) {
          const value = change.value;
          if (value && value.statuses) {
            for (const statusObj of value.statuses) {
              const wamid = statusObj.id;
              const status = statusObj.status; // sent, delivered, read, failed
              let errorInfo: string | undefined;

              if (statusObj.errors && statusObj.errors.length > 0) {
                errorInfo = `${statusObj.errors[0].code}: ${statusObj.errors[0].title || statusObj.errors[0].message}`;
              }

              if (wamid && status) {
                await WhatsAppClient.updateDeliveryStatus(wamid, status, errorInfo);
              }
            }
          }
        }
      }
      return res.status(200).send('EVENT_RECEIVED');
    }

    return res.sendStatus(404);
  } catch (err: any) {
    console.error('[WhatsApp Webhook] Error processing event:', err.message);
    return res.status(200).send('EVENT_PROCESSED_WITH_ERROR');
  }
});

/**
 * 3. Configuration & Health Status
 * Reports whether Meta WhatsApp Cloud API is configured
 */
router.get('/status', (req: Request, res: Response) => {
  res.json({
    success: true,
    data: WhatsAppClient.getStatus(),
  });
});

/**
 * 4. Send Authentication OTP
 */
router.post('/send-otp', authRateLimiter, async (req: Request, res: Response) => {
  try {
    const { phone } = req.body;
    const result = await WhatsAppOtpService.requestOtp(phone);

    if (!result.success) {
      return res.status(result.configured ? 502 : 503).json({
        success: false,
        error: {
          code: result.configured ? 'WHATSAPP_DELIVERY_FAILED' : 'WHATSAPP_NOT_CONFIGURED',
          message: result.message,
          details: result.error,
        },
      });
    }

    return res.json({
      success: true,
      data: {
        message: result.message,
        cooldownSeconds: result.cooldownSeconds,
      },
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'BAD_REQUEST',
        message: err.message || 'Failed to send OTP',
      },
    });
  }
});

/**
 * 5. Verify Authentication OTP
 */
router.post('/verify-otp', authRateLimiter, async (req: Request, res: Response) => {
  try {
    const { phone, code } = req.body;
    const result = await WhatsAppOtpService.verifyOtp(phone, code);

    if (!result.valid) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_OTP',
          message: result.message,
        },
      });
    }

    return res.json({
      success: true,
      data: {
        verified: true,
        message: result.message,
      },
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'BAD_REQUEST',
        message: err.message || 'Failed to verify OTP',
      },
    });
  }
});

export default router;
