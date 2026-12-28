import { Request, Response, NextFunction } from 'express';
import { AuthService } from './auth.service';

export const login = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const identifier = req.body.identifier || req.body.email || req.body.phone;
    const { password, role, otp } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Identifier and password are required' },
      });
    }

    const result = await AuthService.login(identifier, password, role, otp);

    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    if (error.message === 'MFA_REQUIRED') {
      return res.status(401).json({
        success: false,
        error: { code: 'MFA_REQUIRED', message: 'A WhatsApp OTP verification code has been dispatched and is required to sign in.' },
      });
    }
    if (error.message === 'INVALID_MFA_OTP') {
      return res.status(401).json({
        success: false,
        error: { code: 'INVALID_MFA_OTP', message: 'Invalid or expired Super Admin verification code.' },
      });
    }
    if (
      error.message === 'Invalid credentials' ||
      error.message === 'Role mismatch' ||
      error.message === 'Account is deactivated'
    ) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: error.message },
      });
    } else {
      next(error);
    }
  }
};

export const register = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await AuthService.register(req.body);

    res.status(201).json({
      success: true,
      data: {
        id: result.user.id,
        hospitalId: (result as any).hospital?.id || null,
        token: result.token,
        role: result.user.role,
        user: result.user,
      },
    });
  } catch (error: any) {
    if (error.message?.includes('already exists')) {
      res.status(409).json({
        success: false,
        error: { code: 'CONFLICT_ERROR', message: error.message },
      });
    } else if (error.message?.includes('WhatsApp OTP') || error.message?.includes('OTP')) {
      res.status(400).json({
        success: false,
        error: { code: 'OTP_ERROR', message: error.message },
      });
    } else {
      next(error);
    }
  }
};

export const sendWhatsAppOtp = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone } = req.body;
    const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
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

    res.json({
      success: true,
      data: {
        message: result.message,
        cooldownSeconds: result.cooldownSeconds,
      },
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      error: { code: 'OTP_DISPATCH_FAILED', message: error.message || 'Failed to dispatch OTP' },
    });
  }
};

export const verifyWhatsAppOtp = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, code } = req.body;
    const { WhatsAppOtpService } = await import('../whatsapp/whatsapp-otp.service');
    const result = await WhatsAppOtpService.verifyOtp(phone, code);

    if (!result.valid) {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_OTP', message: result.message },
      });
    }

    res.json({
      success: true,
      data: { verified: true, message: result.message },
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      error: { code: 'OTP_VERIFICATION_FAILED', message: error.message || 'Verification failed' },
    });
  }
};

export const whatsappOtpLogin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, code } = req.body;
    const result = await AuthService.whatsappOtpLogin(phone, code);
    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    if (error.message === 'PORTAL_ROLE_MISMATCH') {
      return res.status(403).json({
        success: false,
        error: {
          code: 'ROLE_MISMATCH',
          message: 'This account belongs to Hospital or Admin staff. Please sign in on the Hospital or Admin portal.',
        },
      });
    }
    if (error.message === 'Account is deactivated') {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: error.message },
      });
    }
    return res.status(400).json({
      success: false,
      error: { code: 'OTP_LOGIN_FAILED', message: error.message || 'Invalid or expired WhatsApp OTP' },
    });
  }
};

export const forgotPasswordSendOtp = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { identifier, role } = req.body;
    const result = await AuthService.forgotPasswordSendOtp(identifier, role);
    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    // Return uniform status/message to prevent account enumeration
    const isNotFound = error.message?.includes('No user account found') || error.message?.includes('No active account found');
    res.status(400).json({
      success: false,
      error: {
        code: 'FORGOT_PASSWORD_OTP_FAILED',
        message: isNotFound
          ? 'If a matching active account exists, an OTP has been dispatched to its registered WhatsApp number.'
          : (error.message || 'Failed to dispatch OTP for password recovery'),
      },
    });
  }
};

export const forgotPasswordVerifyOtp = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, code } = req.body;
    const result = await AuthService.forgotPasswordVerifyOtp(phone, code);
    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_OTP',
        message: error.message || 'Invalid or expired OTP',
      },
    });
  }
};

export const forgotPasswordReset = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { phone, otp, newPassword, identifier, role } = req.body;
    const result = await AuthService.forgotPasswordReset({ phone, otp, newPassword, identifier, role });
    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      error: {
        code: 'RESET_PASSWORD_FAILED',
        message: error.message || 'Failed to reset password',
      },
    });
  }
};

