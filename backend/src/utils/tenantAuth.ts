import { Request, Response } from 'express';
import { Role } from '@prisma/client';

export interface TenantAccessContext {
  resource: string;
  resourceId?: string;
  label?: string;
}

/**
 * Centralized multi-tenant ownership check.
 * Fails closed, logs cross-tenant access denials, and returns a uniform 404
 * to prevent attackers from probing whether a foreign resource ID exists.
 */
export function enforceHospitalAccess(
  req: Request,
  res: Response,
  targetHospitalId: string | null | undefined,
  context: TenantAccessContext
): boolean {
  const user = req.user;
  if (user?.role === Role.SUPER_ADMIN) {
    return true;
  }

  if (user?.hospitalId && targetHospitalId && user.hospitalId === targetHospitalId) {
    return true;
  }

  console.warn('[SECURITY][IDOR_DENIED]', {
    userId: user?.id ?? null,
    role: user?.role ?? null,
    userHospitalId: user?.hospitalId ?? null,
    targetHospitalId: targetHospitalId ?? null,
    method: req.method,
    path: req.originalUrl,
    resource: context.resource,
    resourceId: context.resourceId ?? null,
  });

  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `${context.label || 'Resource'} not found`,
    },
  });
  return false;
}
