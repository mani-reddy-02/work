/**
 * Neutralized legacy script.
 *
 * Previously, this script reset SUPER_ADMIN and NURSE accounts to weak hardcoded
 * passwords and tested user hashes against a dictionary of common passwords.
 * It has been disabled as part of the MediQuee security remediation (CRIT-05).
 *
 * To reset an individual user password safely:
 *   - Use the self-service WhatsApp OTP flow (`POST /api/v1/auth/forgot-password/*`).
 *   - Or run a scoped one-time script reading a high-entropy password from an
 *     environment variable (never hardcoded) for a single target account ID.
 */
console.error(
  'BLOCKED: sync-passwords-file.ts is disabled for security reasons (CRIT-05). ' +
  'Use the WhatsApp OTP password recovery flow or a single-user env-driven admin reset.'
);
process.exit(1);
