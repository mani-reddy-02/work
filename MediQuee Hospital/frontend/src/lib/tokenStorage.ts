export const HOSPITAL_TOKEN_KEY = 'mediquee_hospital_token';

const ALLOWED_HOSPITAL_ROLES = new Set([
  'HOSPITAL_ADMIN',
  'LAB_ADMIN',
  'DOCTOR',
  'NURSE',
  'RECEPTIONIST',
]);

/**
 * Returns true if the backend DB role belongs to a Hospital/Lab staff portal account.
 * Rejects PATIENT and SUPER_ADMIN roles so portal sessions stay strictly isolated.
 */
export function isHospitalPortalRole(backendRole?: string | null): boolean {
  if (!backendRole) return false;
  return ALLOWED_HOSPITAL_ROLES.has(backendRole.toUpperCase());
}

/**
 * Reads the isolated Hospital portal JWT from localStorage.
 */
export function getHospitalToken(): string | null {
  return localStorage.getItem(HOSPITAL_TOKEN_KEY);
}

/**
 * Persists the isolated Hospital portal JWT in localStorage.
 */
export function setHospitalToken(token: string): void {
  localStorage.setItem(HOSPITAL_TOKEN_KEY, token);
}

/**
 * Clears the isolated Hospital portal JWT from localStorage.
 */
export function clearHospitalToken(): void {
  localStorage.removeItem(HOSPITAL_TOKEN_KEY);
}
