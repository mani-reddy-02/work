/**
 * Masks a phone number for safe patient-facing display.
 * Mirrors backend maskPhoneNumber:
 * "+919876543210" -> "+91 98*** ***10"
 * "8309188159"    -> "83*** ***59"
 * "08047290980"   -> "080-***-0980"
 */
export function maskPhoneNumber(phone?: string | null): string {
  if (!phone) return 'Unavailable';
  const clean = phone.replace(/[\s-]/g, '').trim();

  if (clean.includes('***') || clean.includes('••') || clean.length < 5) {
    return phone.trim() || 'Unavailable';
  }

  if (clean.length === 11 && clean.startsWith('0')) {
    return `${clean.slice(0, 3)}-***-${clean.slice(-4)}`;
  }

  if (clean.startsWith('+')) {
    const prefix = clean.slice(0, 3);
    const national = clean.slice(3);
    if (national.length >= 6) {
      return `${prefix} ${national.slice(0, 2)}*** ***${national.slice(-2)}`;
    }
    return `${prefix} ***${national.slice(-2)}`;
  }

  if (clean.length === 10) {
    return `${clean.slice(0, 2)}*** ***${clean.slice(-2)}`;
  }

  if (clean.length > 4) {
    return `${clean.slice(0, 2)}****${clean.slice(-2)}`;
  }

  return '****';
}
