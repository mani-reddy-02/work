import 'dotenv/config';
import { prisma } from '../config/prisma';
import { storageService, StorageBucket } from '../services/storage.service';
import { supabaseClient } from '../config/supabase';
import fs from 'fs';
import path from 'path';

function findLocalFile(subDir: string, fileName: string): string | null {
  const candidates = [
    path.join(process.cwd(), 'uploads', subDir, fileName),
    path.resolve(__dirname, '../../uploads', subDir, fileName),
    path.resolve(__dirname, '../../../uploads', subDir, fileName),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function migrate() {
  console.log('=== MediQuee Local to Supabase Storage Migration ===\n');

  if (!supabaseClient) {
    console.warn('[Warning] Supabase client is not configured. Please set SUPABASE_SERVICE_ROLE_KEY or SUPABASE_KEY in backend/.env to run cloud sync.');
  }

  // 1. Migrate Patient Reports
  const reports = await prisma.patientReport.findMany({
    where: {
      fileUrl: { startsWith: '/uploads/reports/' }
    }
  });
  console.log(`Found ${reports.length} patient reports to check.`);

  for (const report of reports) {
    const fileName = path.basename(report.fileUrl);
    const localPath = findLocalFile('reports', fileName);

    if (localPath) {
      const buffer = fs.readFileSync(localPath);
      const res = await storageService.uploadFile('reports', fileName, buffer);
      if (res.isSupabase) {
        if (report.fileUrl !== res.fileUrl) {
          await prisma.patientReport.update({
            where: { id: report.id },
            data: { fileUrl: res.fileUrl }
          });
        }
        console.log(`[Synced Report] ${report.title} -> ${res.fileUrl}`);
      }
    }
  }

  // 2. Migrate Lab Bookings
  const labBookings = await prisma.labBooking.findMany({
    where: {
      reportUrl: { startsWith: '/uploads/reports/' }
    }
  });
  console.log(`Found ${labBookings.length} lab bookings to check.`);

  for (const booking of labBookings) {
    if (!booking.reportUrl) continue;
    const fileName = path.basename(booking.reportUrl);
    const localPath = findLocalFile('reports', fileName);

    if (localPath) {
      const buffer = fs.readFileSync(localPath);
      const res = await storageService.uploadFile('reports', fileName, buffer);
      if (res.isSupabase) {
        if (booking.reportUrl !== res.fileUrl) {
          await prisma.labBooking.update({
            where: { id: booking.id },
            data: { reportUrl: res.fileUrl }
          });
        }
        console.log(`[Synced Lab Booking] ${booking.id} -> ${res.fileUrl}`);
      }
    }
  }

  // 3. Migrate Doctor Licenses
  const doctors = await prisma.user.findMany({
    where: {
      licenseDocumentUrl: { startsWith: '/uploads/licenses/' }
    }
  });
  console.log(`Found ${doctors.length} doctor licenses to check.`);

  for (const doc of doctors) {
    if (!doc.licenseDocumentUrl) continue;
    const fileName = path.basename(doc.licenseDocumentUrl);
    const localPath = findLocalFile('licenses', fileName);

    if (localPath) {
      const buffer = fs.readFileSync(localPath);
      const res = await storageService.uploadFile('licenses', fileName, buffer);
      if (res.isSupabase) {
        if (doc.licenseDocumentUrl !== res.fileUrl) {
          await prisma.user.update({
            where: { id: doc.id },
            data: { licenseDocumentUrl: res.fileUrl }
          });
        }
        console.log(`[Synced Doctor License] Dr. ${doc.name} -> ${res.fileUrl}`);
      }
    }
  }

  // 4. Migrate Lab Licenses
  const labs = await prisma.lab.findMany({
    where: {
      labLicenseDocumentUrl: { startsWith: '/uploads/licenses/' }
    }
  });
  console.log(`Found ${labs.length} lab licenses to check.`);

  for (const lab of labs) {
    if (!lab.labLicenseDocumentUrl) continue;
    const fileName = path.basename(lab.labLicenseDocumentUrl);
    const localPath = findLocalFile('licenses', fileName);

    if (localPath) {
      const buffer = fs.readFileSync(localPath);
      const res = await storageService.uploadFile('licenses', fileName, buffer);
      if (res.isSupabase) {
        if (lab.labLicenseDocumentUrl !== res.fileUrl) {
          await prisma.lab.update({
            where: { id: lab.id },
            data: { labLicenseDocumentUrl: res.fileUrl }
          });
        }
        console.log(`[Synced Lab License] ${lab.name} -> ${res.fileUrl}`);
      }
    }
  }

  // 5. Migrate Hospital Verification Documents
  const verifications = await prisma.hospitalVerification.findMany({
    where: {
      fileUrl: { startsWith: '/uploads/licenses/' }
    }
  });
  console.log(`Found ${verifications.length} hospital verification documents to check.`);

  for (const v of verifications) {
    const fileName = path.basename(v.fileUrl);
    const localPath = findLocalFile('licenses', fileName);

    if (localPath) {
      const buffer = fs.readFileSync(localPath);
      const res = await storageService.uploadFile('licenses', fileName, buffer);
      if (res.isSupabase) {
        if (v.fileUrl !== res.fileUrl) {
          await prisma.hospitalVerification.update({
            where: { id: v.id },
            data: { fileUrl: res.fileUrl }
          });
        }
        console.log(`[Synced Verification Doc] ${v.documentType} -> ${res.fileUrl}`);
      }
    }
  }

  // 6. Migrate Settlement Attachments
  const attachments = await prisma.settlementAttachment.findMany({
    where: {
      fileUrl: { startsWith: '/uploads/attachments/' }
    }
  });
  console.log(`Found ${attachments.length} settlement attachments to check.`);

  for (const att of attachments) {
    const fileName = path.basename(att.fileUrl);
    const localPath = findLocalFile('attachments', fileName);

    if (localPath) {
      const buffer = fs.readFileSync(localPath);
      const res = await storageService.uploadFile('attachments', fileName, buffer);
      if (res.isSupabase) {
        if (att.fileUrl !== res.fileUrl) {
          await prisma.settlementAttachment.update({
            where: { id: att.id },
            data: { fileUrl: res.fileUrl }
          });
        }
        console.log(`[Synced Settlement Attachment] ${att.fileName} -> ${res.fileUrl}`);
      }
    }
  }

  console.log('\nMigration complete.');
  await prisma.$disconnect();
  process.exit(0);
}

migrate()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });

