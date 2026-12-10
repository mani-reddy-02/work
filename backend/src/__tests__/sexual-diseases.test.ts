import assert from 'assert';
import { getDiseases, isSexualDiseaseCondition } from '../modules/diseases/diseases.controller';
import { prisma } from '../config/prisma';

function createMockRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

async function runTests() {
  // 1. Predicate classification tests
  assert.strictEqual(isSexualDiseaseCondition({ name: 'Male Infertility', specialtyName: 'Andrology' }), true);
  assert.strictEqual(isSexualDiseaseCondition({ name: 'Erectile Dysfunction', specialtyName: 'Urology' }), true);
  assert.strictEqual(isSexualDiseaseCondition({ name: 'Vaginal Infections', specialtyName: 'Gynecology' }), true);
  assert.strictEqual(isSexualDiseaseCondition({ name: 'Headache', specialtyName: 'General Medicine' }), false);
  assert.strictEqual(isSexualDiseaseCondition({ name: 'Chest Pain', specialtyName: 'Cardiology' }), false);

  // Stub prisma queries for location + OP/Video consultation filtering test
  // Tirupati coords: ~13.6288, 79.4192 | Hyderabad coords: ~17.3850, 78.4867
  const doctors = [
    {
      id: 'doc-op-tirupati',
      name: 'Dr. OP Andro',
      specialization: 'Andrology',
      designation: 'Andrologist',
      departmentId: 'dept-andro',
      department: {
        id: 'dept-andro',
        name: 'Andrology',
        specialtyId: 'spec-andro',
        specialty: { id: 'spec-andro', name: 'Andrology', description: 'Male reproductive care' },
        diseases: [],
      },
      hospital: {
        id: 'hosp-tirupati',
        name: 'SM HOSPITAL',
        city: 'Tirupati',
        latitude: 13.6288,
        longitude: 79.4192,
        addressLine1: 'Plot 42',
      },
      supportsVideo: false,
    },
    {
      id: 'doc-video-tirupati',
      name: 'Dr. Video GM',
      specialization: 'General Medicine',
      designation: 'Physician',
      departmentId: 'dept-gm',
      department: {
        id: 'dept-gm',
        name: 'General Medicine',
        specialtyId: 'spec-gm',
        specialty: { id: 'spec-gm', name: 'General Medicine', description: 'Primary care' },
        diseases: [],
      },
      hospital: {
        id: 'hosp-tirupati',
        name: 'SM HOSPITAL',
        city: 'Tirupati',
        latitude: 13.6288,
        longitude: 79.4192,
        addressLine1: 'Plot 42',
      },
      supportsVideo: true,
    },
  ];

  (prisma as any).user = {
    async findMany({ where }: any) {
      const orFilters: any[] = where?.hospital?.OR || [];
      const wantsVideo = orFilters.some((clause) => clause?.services?.has === 'video_consultation');
      const wantsOp = orFilters.some((clause) => clause?.services?.has === 'op_consultation');
      return doctors.filter((d) => {
        if (wantsVideo && d.id === 'doc-op-only') return false;
        if (wantsOp && d.id === 'doc-video-only') return false;
        return true;
      });
    },
  };

  (prisma as any).platformSpecialty = {
    async findMany() {
      return [
        { id: 'spec-andro', name: 'Andrology', description: 'Male health', icon: null },
        { id: 'spec-gm', name: 'General Medicine', description: 'Primary care', icon: null },
      ];
    },
  };

  (prisma as any).platformCondition = {
    async findMany() {
      return [
        {
          id: 'cond-1',
          name: 'Male Infertility',
          description: 'Fertility care',
          specialtyId: 'spec-andro',
          specialty: { id: 'spec-andro', name: 'Andrology' },
          icon: null,
          classification: 'GENERAL',
          isActive: true,
        },
        {
          id: 'cond-2',
          name: 'Sexual Dysfunction',
          description: 'Sexual health care',
          specialtyId: 'spec-andro',
          specialty: { id: 'spec-andro', name: 'Andrology' },
          icon: null,
          classification: 'GENERAL',
          isActive: true,
        },
        {
          id: 'cond-3',
          name: 'Headache',
          description: 'General headache',
          specialtyId: 'spec-gm',
          specialty: { id: 'spec-gm', name: 'General Medicine' },
          icon: null,
          classification: 'GENERAL',
          isActive: true,
        },
      ];
    },
  };

  // 2. OP Consultation near Tirupati returns both sexual diseases in data.sexual and excludes them from data.general
  const resOpTirupati = createMockRes();
  await getDiseases(
    {
      query: { consultationType: 'hospital-op', lat: '13.63', lng: '79.42', radius: '25', nearbyOnly: 'true' },
    } as any,
    resOpTirupati,
    (err) => {
      throw err;
    }
  );
  assert.strictEqual(resOpTirupati.body.success, true);
  assert.deepStrictEqual(
    resOpTirupati.body.data.sexual.map((c: any) => c.name),
    ['Male Infertility', 'Sexual Dysfunction']
  );
  assert.deepStrictEqual(
    resOpTirupati.body.data.general.map((c: any) => c.name),
    ['Headache']
  );

  // 3. Video Consultation near Tirupati matches the same nearby department doctors identically to OP
  const resVideoTirupati = createMockRes();
  await getDiseases(
    {
      query: { consultationType: 'doctor', lat: '13.63', lng: '79.42', radius: '25', nearbyOnly: 'true' },
    } as any,
    resVideoTirupati,
    (err) => {
      throw err;
    }
  );
  assert.deepStrictEqual(
    resVideoTirupati.body.data.sexual.map((c: any) => c.name),
    ['Male Infertility', 'Sexual Dysfunction']
  );
  assert.deepStrictEqual(
    resVideoTirupati.body.data.general.map((c: any) => c.name),
    ['Headache']
  );

  // 4. Far away location (Hyderabad, >400 km from Tirupati) returns empty sexual & general
  const resFar = createMockRes();
  await getDiseases(
    {
      query: { consultationType: 'hospital-op', lat: '17.385', lng: '78.486', radius: '25', nearbyOnly: 'true' },
    } as any,
    resFar,
    (err) => {
      throw err;
    }
  );
  assert.deepStrictEqual(resFar.body.data.sexual, []);
  assert.deepStrictEqual(resFar.body.data.general, []);

  console.log('ALL SEXUAL DISEASES BACKEND TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
