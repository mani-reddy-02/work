import assert from 'node:assert';
import http from 'node:http';
import app from '../app';
import { getExotelConfig } from '../modules/exotel/exotel.config';
import {
  signPrivateFileUrl,
  validateUploadedDocument,
  verifyPrivateFileSignature,
} from '../utils/fileSigning';

async function runTests() {
  console.log('🔒 Running Security Checklist Hardening Tests...');

  // 1. Document Magic-Byte & Extension Validation
  const fakeHtmlAsPng = Buffer.from('<script>alert(1)</script>', 'utf8');
  const htmlRejected = validateUploadedDocument(fakeHtmlAsPng, {
    mimeType: 'image/png',
    fileName: 'exploit.png',
  });
  assert.strictEqual(htmlRejected.ok, false, 'HTML disguised as PNG must be rejected');

  const validPdfBuf = Buffer.from('%PDF-1.7\n1 0 obj\n', 'ascii');
  const pdfAccepted = validateUploadedDocument(validPdfBuf, {
    mimeType: 'application/pdf',
    fileName: 'lab-report.pdf',
  });
  assert.strictEqual(pdfAccepted.ok, true, 'Valid PDF magic header must pass');

  const validPngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pngAccepted = validateUploadedDocument(validPngBuf, {
    mimeType: 'image/png',
    fileName: 'scan.png',
  });
  assert.strictEqual(pngAccepted.ok, true, 'Valid PNG magic header must pass');

  const validJpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const jpgAccepted = validateUploadedDocument(validJpgBuf, {
    mimeType: 'image/jpeg',
    fileName: 'rx.jpg',
  });
  assert.strictEqual(jpgAccepted.ok, true, 'Valid JPEG magic header must pass');

  // 2. Signed Private File URL Generation & Verification
  const signedReportUrl = signPrivateFileUrl('/uploads/reports/sample-report.pdf', 300);
  assert.ok(signedReportUrl.includes('exp=') && signedReportUrl.includes('sig='));
  const parsedQs = new URL(`http://127.0.0.1${signedReportUrl}`).searchParams;
  assert.strictEqual(
    verifyPrivateFileSignature('reports', 'sample-report.pdf', parsedQs.get('exp'), parsedQs.get('sig')),
    true
  );
  // Tampered filename or bucket must fail
  assert.strictEqual(
    verifyPrivateFileSignature('reports', 'other-patient.pdf', parsedQs.get('exp'), parsedQs.get('sig')),
    false
  );
  assert.strictEqual(
    verifyPrivateFileSignature('licenses', 'sample-report.pdf', parsedQs.get('exp'), parsedQs.get('sig')),
    false
  );
  // Expired timestamp must fail
  assert.strictEqual(
    verifyPrivateFileSignature('reports', 'sample-report.pdf', '1000', parsedQs.get('sig')),
    false
  );

  // 3. HTTP Access Control on Private File Routes & Fail-Closed Production Webhook Secrets
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  const origNodeEnv = process.env.NODE_ENV;
  const origExotelSecret = process.env.EXOTEL_WEBHOOK_SECRET;
  const origWaToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;

  try {
    // Unauthenticated private bucket access must return 401
    const unauthReport = await fetch(`${baseUrl}/uploads/reports/patient-123.pdf`);
    assert.strictEqual(unauthReport.status, 401, 'Unauthenticated report access must be rejected with 401');

    const unauthLicense = await fetch(`${baseUrl}/uploads/licenses/hosp-123.pdf`);
    assert.strictEqual(unauthLicense.status, 401, 'Unauthenticated license access must be rejected with 401');

    const unauthProxy = await fetch(`${baseUrl}/api/v1/files/preview?url=${encodeURIComponent('/uploads/reports/patient-123.pdf')}`);
    assert.strictEqual(unauthProxy.status, 401, 'Unauthenticated file preview proxy must be rejected with 401');

    // Valid signature for nonexistent file must return 404 (not fake verified HTML)
    const missingSigned = signPrivateFileUrl('/uploads/reports/does-not-exist-999.pdf', 300);
    const missingRes = await fetch(`${baseUrl}${missingSigned}`);
    assert.strictEqual(missingRes.status, 404, 'Missing private file with valid signature must return 404');

    // Production mode must NOT accept hardcoded default webhook tokens
    process.env.NODE_ENV = 'production';
    delete process.env.EXOTEL_WEBHOOK_SECRET;
    delete process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    if (!origExotelSecret) {
      assert.strictEqual(getExotelConfig().webhookSecret, '', 'Exotel webhook secret must not default in production');
    }
    if (!origWaToken) {
      const waVerifyRes = await fetch(
        `${baseUrl}/api/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=mediquee_wa_verify_token_secure&hub.challenge=123`
      );
      assert.strictEqual(waVerifyRes.status, 403, 'Default WhatsApp verify token must fail closed in production');
    }

    console.log('✅ All Security Checklist Hardening Tests Passed!');
  } finally {
    process.env.NODE_ENV = origNodeEnv;
    if (origExotelSecret !== undefined) process.env.EXOTEL_WEBHOOK_SECRET = origExotelSecret;
    if (origWaToken !== undefined) process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = origWaToken;
    await new Promise<void>((resolve) => (server as http.Server).close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('❌ Security checklist hardening test failed:', err);
  process.exit(1);
});
