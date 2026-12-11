import { z } from 'zod';
import { env } from '../../config/env';

export const SUPPORTED_TRANSLATION_LANGUAGES = ['en', 'te'] as const;

const languageCodeSchema = z.enum(SUPPORTED_TRANSLATION_LANGUAGES, {
  message: 'Supported language codes are restricted to "en" and "te".',
});

export function buildTranslateRequestSchema(maxLength = env.TRANSLATION_MAX_LENGTH || 2000) {
  const safeMaxBatchChars = Math.max(maxLength * 3, 5000);

  return z.object({
    body: z
      .object({
        text: z.string({ message: 'text must be a string' }).optional(),
        texts: z
          .array(z.string({ message: 'Each item in texts must be a string' }))
          .max(25, 'At most 25 text items may be translated in a single batch')
          .optional(),
        sourceLanguage: languageCodeSchema,
        targetLanguage: languageCodeSchema,
        scope: z.enum(['public', 'patient']).optional(),
        containsPatientData: z.boolean().optional(),
      })
      .superRefine((body, ctx) => {
        const hasText = body.text !== undefined;
        const hasTexts = body.texts !== undefined;

        if (!hasText && !hasTexts) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['text'],
            message: 'Either text or texts must be provided.',
          });
          return;
        }

        if (hasText) {
          const trimmed = body.text!.trim();
          if (!trimmed) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['text'],
              message: 'Text to translate cannot be empty.',
            });
          } else if (trimmed.length > maxLength) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['text'],
              message: `Text exceeds maximum allowed length of ${maxLength} characters.`,
            });
          }
        }

        if (hasTexts) {
          if (body.texts!.length === 0) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['texts'],
              message: 'texts array cannot be empty.',
            });
            return;
          }

          let totalChars = 0;
          for (let i = 0; i < body.texts!.length; i++) {
            const trimmed = body.texts![i].trim();
            if (!trimmed) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['texts', i],
                message: 'Batch items cannot contain empty strings.',
              });
              break;
            }
            if (trimmed.length > maxLength) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['texts', i],
                message: `Item exceeds maximum allowed length of ${maxLength} characters.`,
              });
              break;
            }
            totalChars += trimmed.length;
          }

          if (totalChars > safeMaxBatchChars) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['texts'],
              message: `Combined batch length exceeds ${safeMaxBatchChars} characters.`,
            });
          }
        }
      }),
  });
}

export const translateRequestSchema = buildTranslateRequestSchema();
