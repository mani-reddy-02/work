import assert from 'node:assert';
import fs from 'node:fs';
import express from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma';
import { viewFileHandler } from '../modules/files/files.controller';
import { ExotelClient } from '../modules/exotel/exotel.client';
import laboratoriesRouter from '../modules/laboratories/laboratories.routes';
import diseasesRouter from '../modules/diseases/diseases.routes';
import videoRouter from '../modules/video/video.routes';
import whatsappRouter from '../modules/whatsapp/whatsapp.routes';
import { changePassword } from '../modules/users/users.controller';
import { updateLabBookingStatus } from '../modules/laboratories/lab-bookings.controller';
import homeNursingRouter from '../modules/home-nursing/home-nursing.routes';
import notificationsRouter from '../modules/notifications/notifications.routes';
import { processIconUpload } from '../utils/iconUpload';

async function runTests() {
  console.log('🛡️ Running IDOR, SSRF & Access Control Regression Tests...');

  const secret = process.env.JWT_SECRET || 'dummy-test-secret-32-chars-minimum-ok';
  process.env.JWT_SECRET = secret;

  const patientBToken = jwt.sign({ userId: 'patient-b' }, secret);
  const hospBAdminToken = jwt.sign({ userId: 'hosp-b-admin' }, secret);
  const recepToken = jwt.sign({ userId: 'hosp-b-recep' }, secret);

  const origUserFindUnique = prisma.user.findUnique;
  const origLabFindUnique = prisma.lab.findUnique;
  const origLabScheduleDeleteMany = prisma.labSchedule.deleteMany;
  const origDeptFindUnique = prisma.department.findUnique;
  const origDiseaseCreate = prisma.disease.create;
  const origVideoFindMany = prisma.videoConsultation.findMany;
  const origLabBookingFindUnique = prisma.labBooking.findUnique;
  const origFetch = global.fetch;
  const origExists = fs.existsSync;

  let deleteLabsCalled = false;
  let diseaseCreated = false;
  let videoWhereClause: any = null;
  let fetchCalled = false;

  (prisma.user as any).findUnique = async ({ where }: any) => {
    if (where.id === 'patient-b') {
      return { id: 'patient-b', role: 'PATIENT', active: true, hospitalId: null, hospital: null };
    }
    if (where.id === 'hosp-b-admin') {
      return { id: 'hosp-b-admin', role: 'HOSPITAL_ADMIN', active: true, hospitalId: 'hosp-b', hospital: { verificationStatus: 'APPROVED' } };
    }
    if (where.id === 'hosp-b-recep') {
      return { id: 'hosp-b-recep', role: 'RECEPTIONIST', active: true, hospitalId: 'hosp-b', hospital: { verificationStatus: 'APPROVED' } };
    }
    return null;
  };
  (prisma.lab as any).findUnique = async ({ where }: any) => {
    if (where.id === 'lab-hosp-a') return { id: 'lab-hosp-a', hospitalId: 'hosp-a' };
    return null;
  };
  (prisma.labSchedule as any).deleteMany = async () => {
    deleteLabsCalled = true;
    return { count: 0 };
  };
  (prisma.department as any).findUnique = async ({ where }: any) => {
    if (where.id === 'dept-hosp-a') return { id: 'dept-hosp-a', hospitalId: 'hosp-a' };
    return null;
  };
  (prisma.disease as any).create = async () => {
    diseaseCreated = true;
    return {};
  };
  (prisma.videoConsultation as any).findMany = async (args: any) => {
    videoWhereClause = args.where;
    return [];
  };
  (prisma.labBooking as any).findUnique = async () => ({
    id: 'booking-1',
    patientId: 'patient-a',
    hospitalId: 'hosp-a',
    bookingType: 'WALK_IN',
    status: 'PENDING',
    hospital: { name: 'Hosp A' },
  });

  const app = express();
  app.use(express.json());
  app.get('/uploads/reports/:filename', viewFileHandler('reports'));
  app.use('/api/v1/laboratories', laboratoriesRouter);
  app.use('/api/v1/diseases', diseasesRouter);
  app.use('/api/v1/video', videoRouter);
  app.use('/api/v1/whatsapp', whatsappRouter);
  app.use('/api/v1/home-nursing', homeNursingRouter);
  app.use('/api/v1/notifications', notificationsRouter);
  app.post('/test/change-password', (req: any, _res, next) => { req.user = { id: 'patient-b' }; next(); }, changePassword);
  app.patch('/test/lab-bookings/:id/status', (req: any, _res, next) => { req.user = { id: 'hosp-a-admin', role: 'HOSPITAL_ADMIN', hospitalId: 'hosp-a' }; next(); }, updateLabBookingStatus);

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => server.once('listening', () => r()));
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Exotel SSRF blocked before fetch
    global.fetch = (async () => { fetchCalled = true; return new Response('{}'); }) as any;
    process.env.EXOTEL_ACCOUNT_SID = 'dummy_sid';
    process.env.EXOTEL_API_KEY = 'dummy_key';
    process.env.EXOTEL_API_TOKEN = 'dummy_token';
    const ssrfRes = await ExotelClient.verifyApiHost('attacker.example.com');
    assert.strictEqual(ssrfRes.statusCode, 400);
    assert.strictEqual(fetchCalled, false);
    global.fetch = origFetch;

    // 2. Private file Bearer-only IDOR blocked
    fs.existsSync = (() => true) as any;
    const fRes = await fetch(`${base}/uploads/reports/patient-a.pdf`, { headers: { Authorization: `Bearer ${patientBToken}` } });
    assert.strictEqual(fRes.status, 401);
    fs.existsSync = origExists;

    // 3. Anonymous upload-license blocked
    const upRes = await fetch(`${base}/api/v1/laboratories/upload-license`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.strictEqual(upRes.status, 401);

    // 4. Cross-tenant lab availability returns uniform 404 without mutating
    const labRes = await fetch(`${base}/api/v1/laboratories/lab-hosp-a/availability`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hospBAdminToken}` },
      body: JSON.stringify({ schedules: [] }),
    });
    assert.strictEqual(labRes.status, 404);
    assert.strictEqual(deleteLabsCalled, false);

    // 5. Cross-tenant disease create returns uniform 404 without mutating
    const disRes = await fetch(`${base}/api/v1/diseases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hospBAdminToken}` },
      body: JSON.stringify({ departmentId: 'dept-hosp-a', name: 'Injected' }),
    });
    assert.strictEqual(disRes.status, 404);
    assert.strictEqual(diseaseCreated, false);

    // 6. Video history scoped by hospitalId for RECEPTIONIST
    const vidRes = await fetch(`${base}/api/v1/video/history`, { headers: { Authorization: `Bearer ${recepToken}` } });
    assert.strictEqual(vidRes.status, 200);
    assert.deepStrictEqual(videoWhereClause, { booking: { hospitalId: 'hosp-b' } });

    // 7. WhatsApp webhook XSS challenge rejected & valid challenge text/plain
    const waBad = await fetch(`${base}/api/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=mediquee_wa_verify_token_secure&hub.challenge=${encodeURIComponent('<svg onload=alert(1)>')}`);
    assert.strictEqual(waBad.status, 400);
    const waOk = await fetch(`${base}/api/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=mediquee_wa_verify_token_secure&hub.challenge=123456`);
    assert.strictEqual(waOk.status, 200);
    assert.ok(waOk.headers.get('content-type')?.startsWith('text/plain'));

    // 8. Short password rejected
    const pwRes = await fetch(`${base}/test/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: 'old', newPassword: '123' }),
    });
    assert.strictEqual(pwRes.status, 400);

    // 9. javascript: reportUrl rejected
    const repRes = await fetch(`${base}/test/lab-bookings/booking-1/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'COMPLETED', reportUrl: 'javascript:alert(1)' }),
    });
    assert.strictEqual(repRes.status, 400);

    // 10. processIconUpload rejects SVG/HTML payloads
    assert.throws(() => processIconUpload('data:image/svg+xml;base64,PHN2Zy8+'), { statusCode: 400 });

    // 11. PATIENT blocked on /home-nursing/nurse/dashboard via router requireRole
    const nurseRes = await fetch(`${base}/api/v1/home-nursing/nurse/dashboard`, {
      headers: { Authorization: `Bearer ${patientBToken}` },
    });
    assert.strictEqual(nurseRes.status, 403);

    // 12. SSE rejects raw ?token=<jwt> and accepts single-use POST /stream-ticket
    const sseTokenRes = await fetch(`${base}/api/v1/notifications/stream?token=${encodeURIComponent(patientBToken)}`);
    assert.strictEqual(sseTokenRes.status, 401);
    const ticketRes = await fetch(`${base}/api/v1/notifications/stream-ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${patientBToken}` },
    });
    assert.strictEqual(ticketRes.status, 200);
    const ticketJson: any = await ticketRes.json();
    assert.ok(ticketJson?.data?.ticket);

    console.log('✅ All IDOR, SSRF & Access Control Regression Tests Passed!');
  } finally {
    server.close();
    (prisma.user as any).findUnique = origUserFindUnique;
    (prisma.lab as any).findUnique = origLabFindUnique;
    (prisma.labSchedule as any).deleteMany = origLabScheduleDeleteMany;
    (prisma.department as any).findUnique = origDeptFindUnique;
    (prisma.disease as any).create = origDiseaseCreate;
    (prisma.videoConsultation as any).findMany = origVideoFindMany;
    (prisma.labBooking as any).findUnique = origLabBookingFindUnique;
    global.fetch = origFetch;
    fs.existsSync = origExists;
  }
}

runTests().catch((err) => {
  console.error('❌ Regression test failed:', err);
  process.exit(1);
});
