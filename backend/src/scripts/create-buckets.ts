import { prisma } from '../config/prisma';

async function main() {
  try {
    const bucketsToCreate = [
      { id: 'reports', name: 'reports', public: false, limit: 10485760, mimes: ['application/pdf', 'image/jpeg', 'image/png', 'text/html'] },
      { id: 'licenses', name: 'licenses', public: false, limit: 10485760, mimes: ['application/pdf', 'image/jpeg', 'image/png'] },
      { id: 'avatars', name: 'avatars', public: true, limit: 5242880, mimes: ['image/jpeg', 'image/png', 'image/webp'] },
      { id: 'icons', name: 'icons', public: true, limit: 5242880, mimes: ['image/jpeg', 'image/png', 'image/webp'] },
      { id: 'attachments', name: 'attachments', public: false, limit: 10485760, mimes: ['application/pdf', 'image/jpeg', 'image/png'] },
    ];

    for (const b of bucketsToCreate) {
      await prisma.$executeRaw`
        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (${b.id}, ${b.name}, ${b.public}, ${b.limit}, ${b.mimes})
        ON CONFLICT (id) DO UPDATE SET
          public = EXCLUDED.public,
          file_size_limit = EXCLUDED.file_size_limit,
          allowed_mime_types = EXCLUDED.allowed_mime_types;
      `;
      console.log(`Bucket ${b.id} created / updated.`);
    }

    const currentBuckets: any = await prisma.$queryRaw`
      SELECT id, name, public, file_size_limit FROM storage.buckets;
    `;
    console.log('Current Supabase Storage Buckets:', currentBuckets);

  } catch (err) {
    console.error('Error managing storage buckets:', err);
  } finally {
    await prisma.$disconnect();
    process.exit(0);
  }
}

main();

