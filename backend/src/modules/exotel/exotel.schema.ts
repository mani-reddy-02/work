import { z } from 'zod';

export const initiateCallSchema = z.object({
  body: z.object({
    bookingId: z.string().uuid({ message: 'Valid booking UUID is required' }),
    bookingType: z.enum(['OP', 'VIDEO', 'NURSING', 'LAB_WALK_IN', 'HOME_SAMPLE']).default('OP'),
    direction: z.enum(['PATIENT_TO_HOSPITAL', 'HOSPITAL_TO_PATIENT']).optional(),
  }),
});

export const registerIntentSchema = z.object({
  body: z.object({
    bookingId: z.string().uuid({ message: 'Valid booking UUID is required' }).optional(),
    hospitalId: z.string().uuid({ message: 'Valid hospital UUID is required' }).optional(),
    bookingType: z.enum(['OP', 'VIDEO', 'NURSING', 'LAB_WALK_IN', 'HOME_SAMPLE', 'HOSPITAL_INQUIRY']).default('OP'),
    direction: z.enum(['PATIENT_TO_HOSPITAL', 'HOSPITAL_TO_PATIENT']).optional(),
  }).refine((data) => Boolean(data.bookingId || data.hospitalId), {
    message: 'Either bookingId or hospitalId is required',
  }),
});

export const callStatusParamSchema = z.object({
  params: z.object({
    callSid: z.string().min(5, { message: 'Valid Call SID is required' }),
  }),
});

export const bookingCallHistoryParamSchema = z.object({
  params: z.object({
    bookingId: z.string().uuid({ message: 'Valid booking UUID is required' }),
  }),
});

export const ALLOWED_EXOTEL_HOSTS = ['api.exotel.com', 'api.in.exotel.com'] as const;

export const verifyHostQuerySchema = z.object({
  query: z.object({
    subdomain: z.enum(ALLOWED_EXOTEL_HOSTS).optional(),
  }),
});
