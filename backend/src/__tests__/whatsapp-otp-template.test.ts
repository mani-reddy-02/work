import assert from 'node:assert';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { WhatsAppClient } from '../modules/whatsapp/whatsapp.client';
import { WhatsAppOtpService } from '../modules/whatsapp/whatsapp-otp.service';

async function runTests() {
  console.log('Running WhatsAppOtpService template routing tests...');

  const origFindFirst = prisma.whatsAppOtp.findFirst;
  const origUpdateMany = prisma.whatsAppOtp.updateMany;
  const origCreate = prisma.whatsAppOtp.create;
  const origSend = WhatsAppClient.sendTemplateMessage;
  const origOtpTpl = env.META_WA_OTP_TEMPLATE_NAME;
  const origLegacyTpl = env.META_WA_TEMPLATE_NAME;

  const calls: Array<{ templateName: string; languageCode?: string; components: any[] }> = [];

  (prisma.whatsAppOtp as any).findFirst = async () => null;
  (prisma.whatsAppOtp as any).updateMany = async () => ({ count: 0 });
  (prisma.whatsAppOtp as any).create = async () => ({ id: 'test-otp-row' });

  try {
    // 1. Default behavior: prioritizes `mediquee_welcome_update` (clean MediQuee Healthcare OTP format)
    env.META_WA_OTP_TEMPLATE_NAME = undefined;
    env.META_WA_TEMPLATE_NAME = undefined;
    calls.length = 0;

    WhatsAppClient.sendTemplateMessage = async (params) => {
      calls.push({
        templateName: params.templateName,
        languageCode: params.languageCode,
        components: params.components,
      });
      return { success: true, configured: true, providerMessageId: 'wamid.welcome1' };
    };

    const res1 = await WhatsAppOtpService.requestOtp('9123456780');
    assert.strictEqual(res1.success, true);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].templateName, 'mediquee_welcome_update');
    assert.strictEqual(calls[0].languageCode, 'en');
    assert.strictEqual(calls[0].components.length, 1);
    assert.strictEqual(calls[0].components[0].type, 'body');
    assert.strictEqual(calls[0].components[0].parameters[0].text, 'Valued User');
    assert.match(calls[0].components[0].parameters[1].text, /^Verification Code \(OTP\): \d{6}$/);
    assert.strictEqual(
      calls[0].components[0].parameters[2].text,
      'Use this one-time password to sign in securely to MediQuee Healthcare. Valid for 5 minutes — please do not share it with anyone.'
    );

    // 2. Falls back to approved UTILITY `mediquee_service_confirmed` if `mediquee_welcome_update` fails
    calls.length = 0;
    WhatsAppClient.sendTemplateMessage = async (params) => {
      calls.push({
        templateName: params.templateName,
        languageCode: params.languageCode,
        components: params.components,
      });
      if (params.templateName === 'mediquee_welcome_update') {
        return {
          success: false,
          configured: true,
          error: 'Meta API Error (131049): Marketing template frequency cap',
        };
      }
      return { success: true, configured: true, providerMessageId: 'wamid.fallback' };
    };

    const res2 = await WhatsAppOtpService.requestOtp('9123456781');
    assert.strictEqual(res2.success, true);
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(calls[0].templateName, 'mediquee_welcome_update');
    assert.strictEqual(calls[1].templateName, 'mediquee_service_confirmed');
    assert.strictEqual(calls[1].components[0].parameters.length, 8);

    // 3. Explicit META_WA_OTP_TEMPLATE_NAME auth override sends body + Copy Code button and retries body-only on 132012
    env.META_WA_OTP_TEMPLATE_NAME = 'mediquee_auth_otp';
    calls.length = 0;
    WhatsAppClient.sendTemplateMessage = async (params) => {
      calls.push({
        templateName: params.templateName,
        languageCode: params.languageCode,
        components: params.components,
      });
      if (calls.length === 1) {
        return {
          success: false,
          configured: true,
          error: 'Meta API Error (132012): Template parameter format does not match',
        };
      }
      return { success: true, configured: true, providerMessageId: 'wamid.auth2' };
    };

    const res3 = await WhatsAppOtpService.requestOtp('9123456782');
    assert.strictEqual(res3.success, true);
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(calls[1].templateName, 'mediquee_auth_otp');
    assert.strictEqual(calls[1].components.length, 1);
    assert.strictEqual(calls[1].components[0].type, 'body');

    // 4. Honors custom META_WA_OTP_TEMPLATE_NAME override
    env.META_WA_OTP_TEMPLATE_NAME = 'custom_auth_tpl';
    calls.length = 0;
    WhatsAppClient.sendTemplateMessage = async (params) => {
      calls.push({
        templateName: params.templateName,
        languageCode: params.languageCode,
        components: params.components,
      });
      return { success: true, configured: true, providerMessageId: 'wamid.custom' };
    };

    const res4 = await WhatsAppOtpService.requestOtp('9123456783');
    assert.strictEqual(res4.success, true);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].templateName, 'custom_auth_tpl');

    console.log('All WhatsAppOtpService template routing tests passed.');
  } finally {
    (prisma.whatsAppOtp as any).findFirst = origFindFirst;
    (prisma.whatsAppOtp as any).updateMany = origUpdateMany;
    (prisma.whatsAppOtp as any).create = origCreate;
    WhatsAppClient.sendTemplateMessage = origSend;
    env.META_WA_OTP_TEMPLATE_NAME = origOtpTpl;
    env.META_WA_TEMPLATE_NAME = origLegacyTpl;
  }
}

runTests().catch((err) => {
  console.error('WhatsApp OTP template test failed:', err);
  process.exit(1);
});
