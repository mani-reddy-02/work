import { Request, Response, NextFunction } from 'express';
import { z, ZodObject, ZodError } from 'zod';

export const validateRequest = (schema: ZodObject<any, any>) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      });
      if (parsed.body !== undefined) {
        req.body = parsed.body;
      }
      next();
    } catch (error: any) {
      if (error instanceof ZodError) {
        const isProd = process.env.NODE_ENV === 'production';
        return res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: error.issues[0]?.message || 'Invalid request data',
            ...(isProd ? {} : { details: (error as any).issues || (error as any).errors }),
          }
        });
      }
      next(error);
    }
  };
};
