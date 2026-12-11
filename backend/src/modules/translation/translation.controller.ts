import { Request, Response, NextFunction } from 'express';
import {
  defaultTranslationService,
  TranslationService,
  TranslationServiceError,
} from './translation.service';

export function createTranslateHandler(service: TranslationService = defaultTranslationService) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { text, texts, sourceLanguage, targetLanguage, scope, containsPatientData } = req.body;

      const result = await service.translate({
        text,
        texts,
        sourceLanguage,
        targetLanguage,
        scope,
        containsPatientData,
      });

      return res.json({
        success: true,
        data: result,
      });
    } catch (error: any) {
      if (error instanceof TranslationServiceError) {
        // Log non-sensitive metadata only (no keys, no user text payloads)
        console.error('[Translation Error]', {
          code: error.code,
          statusCode: error.statusCode,
        });
        return res.status(error.statusCode).json({
          success: false,
          error: {
            code: error.code,
            message: error.message,
          },
        });
      }
      return next(error);
    }
  };
}

export const translateText = createTranslateHandler(defaultTranslationService);
