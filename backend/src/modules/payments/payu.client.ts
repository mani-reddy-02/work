import { env } from '../../config/env';

export type PayuEnvironment = 'test' | 'live';

export const isPayuConfigured = (): boolean => {
  const key = (env.PAYU_MERCHANT_KEY || process.env.PAYU_MERCHANT_KEY || '').trim();
  const salt = (env.PAYU_MERCHANT_SALT || process.env.PAYU_MERCHANT_SALT || '').trim();
  return key.length >= 4 && salt.length >= 8;
};

export const getPayuConfig = (): {
  key: string;
  salt: string;
  mode: PayuEnvironment;
  checkoutUrl: string;
  verifyApiUrl: string;
} => {
  const key = (env.PAYU_MERCHANT_KEY || process.env.PAYU_MERCHANT_KEY || '').trim();
  const salt = (env.PAYU_MERCHANT_SALT || process.env.PAYU_MERCHANT_SALT || '').trim();
  const rawMode = (env.PAYU_ENV || process.env.PAYU_ENV || 'test').toLowerCase();
  const mode: PayuEnvironment = rawMode === 'live' ? 'live' : 'test';

  if (!key || !salt) {
    throw new Error('PayU credentials are not configured in environment variables (PAYU_MERCHANT_KEY / PAYU_MERCHANT_SALT).');
  }

  return {
    key,
    salt,
    mode,
    checkoutUrl: mode === 'live' ? 'https://secure.payu.in/_payment' : 'https://test.payu.in/_payment',
    verifyApiUrl: mode === 'live'
      ? 'https://info.payu.in/merchant/postservice?form=2'
      : 'https://test.payu.in/merchant/postservice?form=2',
  };
};
