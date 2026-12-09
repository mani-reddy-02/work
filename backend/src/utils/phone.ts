import { prisma } from '../config/prisma';

/**
 * Generates normalized lookup variants for an Indian or E.164 mobile number.
 */
export function buildPhoneVariants(rawPhone?: string | null): string[] {
  const trimmed = (rawPhone || '').trim();
  if (!trimmed) return [];

  const digits = trimmed.replace(/\D/g, '');
  const variants = new Set<string>([trimmed]);
  if (digits) variants.add(digits);

  if (digits.length >= 10) {
    const last10 = digits.slice(-10);
    variants.add(last10);
    variants.add(`+91${last10}`);
    variants.add(`91${last10}`);
  }

  return Array.from(variants);
}

/**
 * Compares two phone strings across formatting/country-code variants (e.g., 9876543210 vs +91 9876543210).
 */
export function isSamePhoneNumber(a?: string | null, b?: string | null): boolean {
  const ta = (a || '').trim();
  const tb = (b || '').trim();
  if (!ta || !tb) return ta === tb;
  if (ta === tb) return true;

  const da = ta.replace(/\D/g, '');
  const db = tb.replace(/\D/g, '');
  if (!da || !db) return false;
  if (da === db) return true;

  return da.length >= 10 && db.length >= 10 && da.slice(-10) === db.slice(-10);
}

/**
 * Syncs a hospital/lab admin user's login & recovery phone without violating unique constraints.
 */
export async function syncUserPhoneIfAvailable(userId: string, rawPhone?: string | null): Promise<boolean> {
  const trimmed = (rawPhone || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!userId || digits.length < 10) {
    return false;
  }

  const variants = buildPhoneVariants(trimmed);
  const conflict = await prisma.user.findFirst({
    where: {
      id: { not: userId },
      OR: variants.map((p) => ({ phone: p })),
    },
    select: { id: true },
  });

  if (conflict) {
    return false;
  }

  await prisma.user.update({
    where: { id: userId },
    data: { phone: trimmed },
  });

  return true;
}
