import { BusinessType } from '@prisma/client';

/**
 * Normalizes public consultation query aliases into OP or Video flags.
 */
export function parseConsultationMode(rawType?: unknown): { isVideo: boolean; isOp: boolean } {
  const consultationType = typeof rawType === 'string' ? rawType.trim().toLowerCase() : '';
  const isVideo =
    consultationType === 'video' ||
    consultationType === 'video_consultation' ||
    consultationType === 'video-consult' ||
    consultationType === 'doctor';
  const isOp =
    consultationType === 'op' ||
    consultationType === 'hospital-op' ||
    consultationType === 'normal';
  return { isVideo, isOp };
}

/**
 * Returns a symmetric hospital eligibility filter for OP and Video discovery.
 */
export function buildConsultationHospitalFilter(isVideo: boolean, isOp: boolean) {
  if (isVideo) {
    return {
      OR: [
        { services: { has: 'video_consultation' } },
        { services: { isEmpty: true } },
        { businessType: BusinessType.HOSPITAL },
      ],
    };
  }
  if (isOp) {
    return {
      OR: [
        { services: { has: 'op_consultation' } },
        { services: { isEmpty: true } },
        { businessType: BusinessType.HOSPITAL },
      ],
    };
  }
  return {};
}
