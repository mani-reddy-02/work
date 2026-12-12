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
    // 1. Default behavior: prioritizes `mediquee_auth_otp` with body + Copy Code button
    env.META_WA_OTP_TEMPLATE_NAME = undefined;
    env.META_WA_TEMPLATE_NAME = undefined;
    calls.length = 0;

    WhatsAppClient.sendTemplateMessage = async (params) => {
      calls.push({
        templateName: params.templateName,
        languageCode: params.languageCode,
        components: params.components,
      });
      return { success: true, configured: true, providerMessageId: 'wamid.auth1' };
    };

    const res1 = await WhatsAppOtpService.requestOtp('9123456780');
    assert.strictEqual(res1.success, true);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].templateName, 'mediquee_auth_otp');
    assert.strictEqual(calls[0].languageCode, 'en');
    assert.strictEqual(calls[0].components.length, 2);
    assert.strictEqual(calls[0].components[0].type, 'body');
    assert.strictEqual(calls[0].components[1].type, 'button');

    // 2. Retries body-only when Meta reports 132012 parameter mismatch on button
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

    const res2 = await WhatsAppOtpService.requestOtp('9123456781');
    assert.strictEqual(res2.success, true);
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(calls[1].templateName, 'mediquee_auth_otp');
    assert.strictEqual(calls[1].components.length, 1);
    assert.strictEqual(calls[1].components[0].type, 'body');

    // 3. Falls back to approved UTILITY `mediquee_service_confirmed` (before MARKETING) if `mediquee_auth_otp` is missing (132001)
    calls.length = 0;
    WhatsAppClient.sendTemplateMessage = async (params) => {
      calls.push({
        templateName: params.templateName,
        languageCode: params.languageCode,
        components: params.components,
      });
      if (params.templateName === 'mediquee_auth_otp') {
        return {
          success: false,
          configured: true,
          error: 'Meta API Error (132001): Template name does not exist',
        };
      }
      return { success: true, configured: true, providerMessageId: 'wamid.fallback' };
    };

    const res3 = await WhatsAppOtpService.requestOtp('9123456782');
    assert.strictEqual(res3.success, true);
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(calls[0].templateName, 'mediquee_auth_otp');
    assert.strictEqual(calls[1].templateName, 'mediquee_service_confirmed');
    assert.strictEqual(calls[1].components[0].parameters.length, 8);

    // 4. Honors explicit META_WA_OTP_TEMPLATE_NAME override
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
