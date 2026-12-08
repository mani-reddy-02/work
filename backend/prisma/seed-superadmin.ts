import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_SEED_SUPERADMIN !== 'true') {
    throw new Error('Refusing to run seed-superadmin in production unless ALLOW_SEED_SUPERADMIN=true.');
  }
  const email = (process.env.SEED_ADMIN_EMAIL || 'admin@mediquee.com').trim();
  const plainPassword = process.env.SEED_ADMIN_PASSWORD;
  if (!plainPassword || plainPassword.length < 12) {
    throw new Error('SEED_ADMIN_PASSWORD environment variable (min 12 chars) is required to seed Super Admin.');
  }
  const passwordHash = await bcrypt.hash(plainPassword, 10);

  const admin = await prisma.user.upsert({
    where: { email },
    update: {
      role: Role.SUPER_ADMIN,
      active: true,
      passwordHash,
    },
    create: {
      name: 'Super Admin',
      email,
      phone: '9999999999',
      role: Role.SUPER_ADMIN,
      passwordHash,
      active: true,
      designation: 'System Administrator',
    },
  });

  console.log('Super Admin seeded successfully:');
  console.log(`Email: ${admin.email}`);
  console.log(`Role: ${admin.role}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
