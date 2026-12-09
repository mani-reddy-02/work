import assert from 'node:assert';
import express from 'express';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma';
import appointmentsRouter from '../modules/appointments/appointments.routes';
import homeNursingRouter from '../modules/home-nursing/home-nursing.routes';

async function runTests() {
  console.log('Running Patient View (Lab/Home Sample/Nursing) & Home Nursing Completed Regression Tests...');

  const secret = process.env.JWT_SECRET || 'dummy-test-secret-32-chars-minimum-ok';
  process.env.JWT_SECRET = secret;

  const hospAAdminToken = jwt.sign({ userId: 'hosp-a-admin' }, secret);
  const hospBAdminToken = jwt.sign({ userId: 'hosp-b-admin' }, secret);
  const nurseToken = jwt.sign({ userId: 'nurse-1' }, secret);

  const origUserFindUnique = prisma.user.findUnique;
  const origOpFindUnique = prisma.oPBooking.findUnique;
  const origOpFindFirst = prisma.oPBooking.findFirst;
  const origOpFindMany = prisma.oPBooking.findMany;
  const origLabBookingFindUnique = prisma.labBooking.findUnique;
  const origLabBookingFindFirst = prisma.labBooking.findFirst;
  const origNursingFindUnique = prisma.homeNursingBooking.findUnique;
  const origNursingFindFirst = prisma.homeNursingBooking.findFirst;
  const origNursingFindMany = prisma.homeNursingBooking.findMany;

  const capturedNursingQueries: any[] = [];

  (prisma.user as any).findUnique = async ({ where }: any) => {
    if (where.id === 'hosp-a-admin') {
      return { id: 'hosp-a-admin', role: 'HOSPITAL_ADMIN', active: true, hospitalId: 'hosp-a', hospital: { verificationStatus: 'APPROVED' } };
    }
    if (where.id === 'hosp-b-admin') {
      return { id: 'hosp-b-admin', role: 'HOSPITAL_ADMIN', active: true, hospitalId: 'hosp-b', hospital: { verificationStatus: 'APPROVED' } };
    }
    if (where.id === 'nurse-1') {
      return { id: 'nurse-1', name: 'Nurse Anjali', email: null, role: 'NURSE', active: true, hospitalId: 'hosp-a', hospital: { name: 'MediQuee Clinic A', verificationStatus: 'APPROVED' } };
    }
    return null;
  };

  (prisma.oPBooking as any).findUnique = async () => null;
  (prisma.oPBooking as any).findFirst = async () => null;
  (prisma.oPBooking as any).findMany = async () => [];

  const labUuid = 'ba7af512-dea1-401e-9249-aad1847f4a64';
  const nursingUuid = '59e1183f-4ebf-41de-926b-e466ff10f761';

  const mockLabBooking = {
    id: labUuid,
    hospitalId: 'hosp-a',
    patientId: 'patient-1',
    bookingType: 'HOME_COLLECTION',
    status: 'SAMPLE_COLLECTED',
    collectionAddress: '221B Baker Street',
    collectionDate: new Date('2026-12-08T00:00:00.000+05:30'),
    collectionTimeSlot: '09:00 AM',
    phlebotomistName: 'Ravi Kumar',
    phlebotomistPhone: '9876543210',
    sampleCollectedAt: new Date('2026-12-08T09:15:00.000+05:30'),
    reportUrl: null,
    totalAmount: 799,
    homeCollectionFee: 100,
    completedAt: null,
    createdAt: new Date('2026-12-08T08:00:00.000+05:30'),
    hospital: { id: 'hosp-a', name: 'MediQuee Clinic A', city: 'Hyderabad', addressLine1: 'Road 1', contactPhone: '040123456', registrationNumber: 'REG-1' },
    patient: { id: 'patient-1', name: 'Test Patient', phone: '9000000001', email: null, dob: '1995-05-10', gender: 'Male', avatar: null, address: 'Hyderabad' },
    items: [
      {
        id: 'item-1',
        labTestId: 'lt-1',
        price: 699,
        labTest: {
          price: 699,
          sampleType: 'Blood',
          platformTest: { name: 'Complete Blood Count (CBC)', specimenType: 'EDTA Blood', department: { name: 'Hematology' } }
        }
      }
    ]
  };

  (prisma.labBooking as any).findUnique = async ({ where }: any) => (where.id === labUuid ? mockLabBooking : null);
  (prisma.labBooking as any).findFirst = async () => null;

  const mockNursingBooking = {
    id: nursingUuid,
    bookingNumber: 'MQ-HN-TEST-1001',
    hospitalId: 'hosp-a',
    userId: 'patient-2',
    nurseId: 'nurse-1',
    patientName: 'Nursing Patient',
    patientPhone: '9000000002',
    patientAge: 62,
    patientGender: 'Female',
    serviceDate: new Date('2026-12-08T00:00:00.000+05:30'),
    timeSlot: '11:00 AM',
    duration: '1 Hour',
    address: 'Plot 14, Madhapur',
    city: 'Hyderabad',
    pincode: '500081',
    notes: 'Post-op dressing',
    status: 'COMPLETED',
    paymentStatus: 'PAID',
    totalAmount: 550,
    createdAt: new Date('2026-12-08T07:00:00.000+05:30'),
    hospital: { id: 'hosp-a', name: 'MediQuee Clinic A', city: 'Hyderabad', addressLine1: 'Road 1', contactPhone: '040123456', registrationNumber: 'REG-1' },
    service: { id: 'svc-1', name: 'Wound Dressing', category: 'Post-Op Care', duration: '1 Hour' },
    nurse: { id: 'nurse-1', name: 'Nurse Anjali', phone: '9111111111', email: null, avatar: null },
    user: { id: 'patient-2', name: 'Nursing Patient', phone: '9000000002', email: null, dob: null, gender: 'Female', address: 'Madhapur' }
  };

  const mockAssignedVisit = {
    ...mockNursingBooking,
    id: '22222222-2222-4222-8222-222222222222',
    bookingNumber: 'MQ-HN-TEST-1002',
    serviceDate: new Date(),
    status: 'ASSIGNED',
  };

  (prisma.homeNursingBooking as any).findUnique = async ({ where }: any) => (where.id === nursingUuid ? mockNursingBooking : null);
  (prisma.homeNursingBooking as any).findFirst = async () => null;
  (prisma.homeNursingBooking as any).findMany = async ({ where }: any) => {
    capturedNursingQueries.push(where);
    if (where?.nurseId) {
      return [mockNursingBooking, mockAssignedVisit];
    }
    return [mockNursingBooking];
  };

  const app = express();
  app.use(express.json());
  app.use('/api/v1/appointments', appointmentsRouter);
  app.use('/api/v1/home-nursing', homeNursingRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;
  const reqJson = async (urlPath: string, token: string) => {
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    return { status: res.status, body: await res.json() };
  };

  try {
    // 1. Hospital A Admin views Home Sample Collection patient record via /appointments/:id
    const labRes = await reqJson(`/api/v1/appointments/${labUuid}`, hospAAdminToken);
    assert.strictEqual(labRes.status, 200, `Expected 200 for lab patient view, got ${labRes.status}`);
    assert.strictEqual(labRes.body.data.recordType, 'HOME_SAMPLE');
    assert.strictEqual(labRes.body.data.patientName, 'Test Patient');
    assert.strictEqual(labRes.body.data.labBookingDetails.items[0].name, 'Complete Blood Count (CBC)');

    // 2. Cross-tenant Hospital B Admin blocked with 403 on Hospital A lab booking
    const labCrossTenant = await reqJson(`/api/v1/appointments/${labUuid}`, hospBAdminToken);
    assert.strictEqual(labCrossTenant.status, 403, 'Hospital B must receive 403 on Hospital A lab record');

    // 3. Hospital A Admin views Home Nursing patient record via /appointments/:id
    const nursingDetailRes = await reqJson(`/api/v1/appointments/${nursingUuid}`, hospAAdminToken);
    assert.strictEqual(nursingDetailRes.status, 200, `Expected 200 for nursing patient view, got ${nursingDetailRes.status}`);
    assert.strictEqual(nursingDetailRes.body.data.recordType, 'HOME_NURSING');
    assert.strictEqual(nursingDetailRes.body.data.nursingBookingDetails.serviceName, 'Wound Dressing');

    // 4. Cross-tenant Hospital B Admin blocked with 403 on Hospital A home nursing booking
    const nursingCrossTenant = await reqJson(`/api/v1/appointments/${nursingUuid}`, hospBAdminToken);
    assert.strictEqual(nursingCrossTenant.status, 403, 'Hospital B must receive 403 on Hospital A nursing record');

    // 5. Home Nursing hospital bookings on date=upcoming must NOT exclude COMPLETED
    const upcomingRes = await reqJson(`/api/v1/home-nursing/hospital/bookings?date=upcoming`, hospAAdminToken);
    assert.strictEqual(upcomingRes.status, 200);
    assert.strictEqual(upcomingRes.body.data.length, 1);
    assert.strictEqual(upcomingRes.body.data[0].status, 'COMPLETED');
    const qUpcoming = capturedNursingQueries[0];
    assert.ok(!qUpcoming.status?.notIn?.includes('COMPLETED'), 'date=upcoming must not exclude COMPLETED status');

    // 6. Explicit status=COMPLETED on date=upcoming should not filter out past dates with serviceDate >= todayStart
    const completedRes = await reqJson(`/api/v1/home-nursing/hospital/bookings?date=upcoming&status=COMPLETED`, hospAAdminToken);
    assert.strictEqual(completedRes.status, 200);
    const qCompleted = capturedNursingQueries[1];
    assert.strictEqual(qCompleted.status, 'COMPLETED');
    assert.strictEqual(qCompleted.OR, undefined, 'status=COMPLETED should not restrict serviceDate >= todayISTStart');

    // 7. Nurse endpoints and appointment detail mask patient phone numbers
    const nurseDashRes = await reqJson(`/api/v1/home-nursing/nurse/dashboard`, nurseToken);
    assert.strictEqual(nurseDashRes.status, 200);
    assert.strictEqual(nurseDashRes.body.data.nextVisit?.patientPhone, '•••• ••0002', 'Nurse dashboard nextVisit must mask patientPhone');
    assert.strictEqual(nurseDashRes.body.data.todayVisits[0]?.patientPhone, '•••• ••0002', 'Nurse dashboard todayVisits must mask patientPhone');

    const nurseVisitsRes = await reqJson(`/api/v1/home-nursing/nurse/visits`, nurseToken);
    assert.strictEqual(nurseVisitsRes.status, 200);
    assert.strictEqual(nurseVisitsRes.body.data.all[0].patientPhone, '•••• ••0002', 'Nurse visits must mask patientPhone');

    const nurseApptDetailRes = await reqJson(`/api/v1/appointments/${nursingUuid}`, nurseToken);
    assert.strictEqual(nurseApptDetailRes.status, 200);
    assert.strictEqual(nurseApptDetailRes.body.data.patientPhone, '•••• ••0002', 'Nurse patient detail must mask patientPhone');

    console.log('ALL PATIENT VIEW & HOME NURSING COMPLETED TESTS PASSED!');
  } finally {
    prisma.user.findUnique = origUserFindUnique;
    prisma.oPBooking.findUnique = origOpFindUnique;
    prisma.oPBooking.findFirst = origOpFindFirst;
    prisma.oPBooking.findMany = origOpFindMany;
    prisma.labBooking.findUnique = origLabBookingFindUnique;
    prisma.labBooking.findFirst = origLabBookingFindFirst;
    prisma.homeNursingBooking.findUnique = origNursingFindUnique;
    prisma.homeNursingBooking.findFirst = origNursingFindFirst;
    prisma.homeNursingBooking.findMany = origNursingFindMany;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
