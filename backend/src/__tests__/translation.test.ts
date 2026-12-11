import assert from 'assert';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import {
  clearTranslationCache,
  GOOGLE_TRANSLATE_V2_ENDPOINT,
  TranslationService,
} from '../modules/translation/translation.service';
import { createTranslationRouter } from '../modules/translation/translation.routes';
import usersRoutes from '../modules/users/users.routes';
import { errorHandler } from '../middleware/errorHandler';

async function startServer(app: express.Express) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

async function runTests() {
  console.log('Running Google Cloud Translation Module & Preference Tests...');

  const origUserFindUnique = prisma.user.findUnique;
  const origUserUpdate = prisma.user.update;
  const origOpBookingFindFirst = prisma.oPBooking.findFirst;
  const origQueryRaw = (prisma as any).$queryRaw;
  const origExecuteRaw = (prisma as any).$executeRaw;

  const patientId = 'patient-trans-1';
  const patientToken = jwt.sign({ userId: patientId }, env.JWT_SECRET, { expiresIn: '1h' });

  let persistedPrefLang: string | null = 'en';

  (prisma.user as any).findUnique = async ({ where, select }: any) => {
    if (where?.id === patientId) {
      if (select?.hospitalId !== undefined && select?.active !== undefined) {
        return {
          id: patientId,
          name: 'Test Patient',
          phone: '9876543210',
          role: 'PATIENT',
          hospitalId: null,
          active: true,
          hospital: null,
        };
      }
      return {
        id: patientId,
        name: 'Test Patient',
        email: 'patient@mediquee.in',
        phone: '9876543210',
        role: 'PATIENT',
        designation: null,
        avatar: null,
        dob: '1992-05-10',
        gender: 'Male',
        address: 'Hyderabad',
        licenseNumber: null,
        licenseDocumentUrl: null,
        qualification: null,
        specialization: null,
        experienceYears: null,
        consultationFee: null,
        bio: null,
        digitalSignature: null,
        prescriptionSettings: null,
        presenceStatus: 'OFF_DUTY',
        hospitalId: null,
        departmentId: null,
        createdAt: new Date('2026-10-01T00:00:00Z'),
        active: true,
        hospital: null,
        department: null,
      };
    }
    return null;
  };

  (prisma.user as any).update = async ({ where, data }: any) => ({
    id: where.id,
    name: data.name || 'Test Patient',
    email: data.email || 'patient@mediquee.in',
    phone: '9876543210',
    role: 'PATIENT',
    designation: null,
    avatar: null,
    dob: '1992-05-10',
    gender: 'Male',
    address: 'Hyderabad',
    licenseNumber: null,
    licenseDocumentUrl: null,
    qualification: null,
    specialization: null,
    experienceYears: null,
    consultationFee: null,
    bio: null,
    digitalSignature: null,
    prescriptionSettings: null,
    presenceStatus: 'OFF_DUTY',
    hospitalId: null,
    departmentId: null,
    createdAt: new Date('2026-10-01T00:00:00Z'),
    active: true,
    hospital: null,
    department: null,
  });

  (prisma.oPBooking as any).findFirst = async () => null;
  (prisma as any).$queryRaw = async () => [{ preferredLanguage: persistedPrefLang }];
  (prisma as any).$executeRaw = async (_strings: any, ...values: any[]) => {
    if (values[0] === 'te' || values[0] === 'en') {
      persistedPrefLang = values[0];
    }
    return 1;
  };

  const apiCalls: Array<{ url: string; headers: Record<string, string>; body: any }> = [];
  let mockBehavior: 'success' | 'quota' | 'timeout' | 'server_error' = 'success';

  const mockService = new TranslationService({
    apiKey: 'mock-gcp-translate-key',
    timeoutMs: 120,
    maxLength: 50,
    fetcher: async (url, init) => {
      apiCalls.push({
        url,
        headers: init?.headers || {},
        body: init?.body ? JSON.parse(init.body) : null,
      });

      if (mockBehavior === 'timeout') {
        return await new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr: any = new Error('The operation was aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        });
      }

      if (mockBehavior === 'quota') {
        return {
          ok: false,
          status: 429,
          json: async () => ({
            error: {
              code: 429,
              message: 'Quota exceeded for quota metric',
              errors: [{ reason: 'dailyLimitExceeded' }],
            },
          }),
        };
      }

      if (mockBehavior === 'server_error') {
        return {
          ok: false,
          status: 500,
          json: async () => ({ error: { message: 'Internal error' } }),
        };
      }

      const body = init?.body ? JSON.parse(init.body) : {};
      const inputs: string[] = Array.isArray(body.q) ? body.q : [String(body.q || '')];
      const translations = inputs.map((item) => ({
        translatedText:
          body.target === 'te' ? `[TE] ${item}` : `[EN] ${item.replace(/^\[TE\]\s*/, '')}`,
        detectedSourceLanguage: body.source,
      }));

      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { translations } }),
      };
    },
  });

  const app = express();
  app.use(express.json());
  app.use('/api/v1/translation', createTranslationRouter({ service: mockService, maxLength: 50 }));
  app.use('/api/v1/users', usersRoutes);
  app.use(errorHandler);

  const { server, baseUrl } = await startServer(app);

  try {
    clearTranslationCache();

    // 1. Authentication required
    const unauthRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Experienced cardiologist in Hyderabad',
        sourceLanguage: 'en',
        targetLanguage: 'te',
      }),
    });
    assert.strictEqual(unauthRes.status, 401, 'Unauthenticated request must return 401');

    // 2. English -> Telugu translation calls Google Translate v2 REST endpoint with header key & NMT
    const enToTeRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patientToken}`,
      },
      body: JSON.stringify({
        text: 'Senior cardiologist with 12 years experience',
        sourceLanguage: 'en',
        targetLanguage: 'te',
      }),
    });
    assert.strictEqual(enToTeRes.status, 200);
    const enToTeJson = await enToTeRes.json();
    assert.strictEqual(enToTeJson.success, true);
    assert.strictEqual(enToTeJson.data.translatedText, '[TE] Senior cardiologist with 12 years experience');
    assert.strictEqual(enToTeJson.data.sourceLanguage, 'en');
    assert.strictEqual(enToTeJson.data.targetLanguage, 'te');
    assert.strictEqual(enToTeJson.data.cached, false);
    assert.strictEqual(apiCalls.length, 1);
    assert.strictEqual(apiCalls[0].url, GOOGLE_TRANSLATE_V2_ENDPOINT);
    assert.strictEqual(apiCalls[0].headers['X-Goog-Api-Key'], 'mock-gcp-translate-key');
    assert.strictEqual(apiCalls[0].body.model, 'nmt');

    // 3. Translation caching: identical public text reuses backend cache (no 2nd Google call)
    const cachedRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patientToken}`,
      },
      body: JSON.stringify({
        text: 'Senior cardiologist with 12 years experience',
        sourceLanguage: 'en',
        targetLanguage: 'te',
      }),
    });
    const cachedJson = await cachedRes.json();
    assert.strictEqual(cachedRes.status, 200);
    assert.strictEqual(cachedJson.data.cached, true);
    assert.strictEqual(apiCalls.length, 1, 'Repeated public text must hit translation cache');

    // 4. Telugu -> English translation
    const teToEnRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${patientToken}`,
      },
      body: JSON.stringify({
        text: 'డాక్టర్ అపాయింట్‌మెంట్ నిర్ధారించబడింది',
        sourceLanguage: 'te',
        targetLanguage: 'en',
      }),
    });
    const teToEnJson = await teToEnRes.json();
    assert.strictEqual(teToEnRes.status, 200);
    assert.strictEqual(teToEnJson.data.sourceLanguage, 'te');
    assert.strictEqual(teToEnJson.data.targetLanguage, 'en');
    assert.ok(teToEnJson.data.translatedText.startsWith('[EN] '));
    assert.strictEqual(apiCalls.length, 2);

    // 5. Patient-sensitive scope bypasses shared cache
    const callsBeforePatient = apiCalls.length;
    await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({
        text: 'Your appointment slot moved to 4 PM',
        sourceLanguage: 'en',
        targetLanguage: 'te',
        scope: 'patient',
        containsPatientData: true,
      }),
    });
    await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({
        text: 'Your appointment slot moved to 4 PM',
        sourceLanguage: 'en',
        targetLanguage: 'te',
        scope: 'patient',
        containsPatientData: true,
      }),
    });
    assert.strictEqual(
      apiCalls.length,
      callsBeforePatient + 2,
      'Patient-sensitive text must never be stored in shared backend cache'
    );

    // 6. Batch translation deduplicates repeated items in a single API call
    const callsBeforeBatch = apiCalls.length;
    const batchRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({
        texts: ['Batch clinic overview', 'Batch clinic overview', '24x7 trauma care'],
        sourceLanguage: 'en',
        targetLanguage: 'te',
      }),
    });
    const batchJson = await batchRes.json();
    assert.strictEqual(batchRes.status, 200);
    assert.strictEqual(batchJson.data.translations.length, 3);
    assert.strictEqual(apiCalls.length, callsBeforeBatch + 1, 'Batch must issue at most 1 Google API call');
    assert.strictEqual(apiCalls[apiCalls.length - 1].body.q.length, 2, 'Duplicate items must be deduplicated in batch');

    // 7. Validation errors: invalid language code, empty input, oversized input
    const invalidLangRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({ text: 'Hello world', sourceLanguage: 'en', targetLanguage: 'fr' }),
    });
    assert.strictEqual(invalidLangRes.status, 400);

    const emptyRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({ text: '   ', sourceLanguage: 'en', targetLanguage: 'te' }),
    });
    assert.strictEqual(emptyRes.status, 400);

    const oversizedRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({ text: 'A'.repeat(55), sourceLanguage: 'en', targetLanguage: 'te' }),
    });
    assert.strictEqual(oversizedRes.status, 400);

    // 8. Google API quota & upstream errors
    mockBehavior = 'quota';
    const quotaRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({ text: 'Unique quota test line', sourceLanguage: 'en', targetLanguage: 'te' }),
    });
    assert.strictEqual(quotaRes.status, 429);
    const quotaJson = await quotaRes.json();
    assert.strictEqual(quotaJson.error.code, 'TRANSLATION_QUOTA_EXCEEDED');

    mockBehavior = 'server_error';
    const errRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({ text: 'Unique provider err line', sourceLanguage: 'en', targetLanguage: 'te' }),
    });
    assert.strictEqual(errRes.status, 502);

    // 9. Timeout handling
    mockBehavior = 'timeout';
    const timeoutRes = await fetch(`${baseUrl}/api/v1/translation/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({ text: 'Unique timeout test line', sourceLanguage: 'en', targetLanguage: 'te' }),
    });
    assert.strictEqual(timeoutRes.status, 504);
    const timeoutJson = await timeoutRes.json();
    assert.strictEqual(timeoutJson.error.code, 'TRANSLATION_TIMEOUT');

    // 10. Missing API credentials & Rate Limiting
    const noKeyService = new TranslationService({ apiKey: '' });
    const rateLimitedApp = express();
    rateLimitedApp.use(express.json());
    rateLimitedApp.use(
      '/api/v1/translation',
      createTranslationRouter({ service: noKeyService, maxRequestsPerMinute: 2, skipRateLimit: false })
    );
    rateLimitedApp.use(errorHandler);
    const rlSrv = await startServer(rateLimitedApp);
    try {
      const r1 = await fetch(`${rlSrv.baseUrl}/api/v1/translation/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
        body: JSON.stringify({ text: 'Missing key check 1', sourceLanguage: 'en', targetLanguage: 'te' }),
      });
      assert.strictEqual(r1.status, 503);
      const r1Json = await r1.json();
      assert.strictEqual(r1Json.error.code, 'TRANSLATION_NOT_CONFIGURED');

      await fetch(`${rlSrv.baseUrl}/api/v1/translation/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
        body: JSON.stringify({ text: 'Missing key check 2', sourceLanguage: 'en', targetLanguage: 'te' }),
      });

      const r3 = await fetch(`${rlSrv.baseUrl}/api/v1/translation/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
        body: JSON.stringify({ text: 'Missing key check 3', sourceLanguage: 'en', targetLanguage: 'te' }),
      });
      assert.strictEqual(r3.status, 429, '3rd request must trigger route rate limiter (429)');
    } finally {
      await new Promise<void>((resolve) => rlSrv.server.close(() => resolve()));
    }

    // 11. User preferredLanguage persistence on /users/me
    const prefUpdateRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({ preferredLanguage: 'te' }),
    });
    assert.strictEqual(prefUpdateRes.status, 200);
    const prefUpdateJson = await prefUpdateRes.json();
    assert.strictEqual(prefUpdateJson.data.preferredLanguage, 'te');

    const getMeRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${patientToken}` },
    });
    const getMeJson = await getMeRes.json();
    assert.strictEqual(getMeRes.status, 200);
    assert.strictEqual(getMeJson.data.preferredLanguage, 'te');

    const invalidPrefRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${patientToken}` },
      body: JSON.stringify({ preferredLanguage: 'es' }),
    });
    assert.strictEqual(invalidPrefRes.status, 400);

    console.log('ALL GOOGLE CLOUD TRANSLATION & PREFERENCE TESTS PASSED!');
  } finally {
    (prisma.user as any).findUnique = origUserFindUnique;
    (prisma.user as any).update = origUserUpdate;
    (prisma.oPBooking as any).findFirst = origOpBookingFindFirst;
    (prisma as any).$queryRaw = origQueryRaw;
    (prisma as any).$executeRaw = origExecuteRaw;
    clearTranslationCache();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('TRANSLATION TEST FAILED:', err);
  process.exit(1);
});
