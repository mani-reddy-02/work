import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AuditLogger } from '../../utils/auditLogger';

export interface PlatformSettingsPayload {
  platformName: string;
  supportEmail: string;
  supportPhone: string;
  emergencyHelpline: string;
  operatingHours: string;
  requireHospitalVerification: boolean;
  requireDoctorVerification: boolean;
  requireLabVerification: boolean;
  defaultNearbyRadiusKm: number;
  strictRadiusFiltering: boolean;
  emailAlertOnHospitalRegistration: boolean;
  emailAlertOnDoctorRegistration: boolean;
  emailAlertOnHighPriorityRequest: boolean;
  dailyFinancialSummary: boolean;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsPayload = {
  platformName: 'MediQuee Healthcare Platform',
  supportEmail: 'support@mediquee.in',
  supportPhone: '+91 800-MEDIQUEE',
  emergencyHelpline: '+91 99999 99999',
  operatingHours: '24/7 Multi-Specialty Support',
  requireHospitalVerification: true,
  requireDoctorVerification: true,
  requireLabVerification: true,
  defaultNearbyRadiusKm: 25,
  strictRadiusFiltering: true,
  emailAlertOnHospitalRegistration: true,
  emailAlertOnDoctorRegistration: true,
  emailAlertOnHighPriorityRequest: true,
  dailyFinancialSummary: false,
};

const platformSettingsSchema = z.object({
  platformName: z.string().min(2).max(120).optional(),
  supportEmail: z.string().email().max(120).optional(),
  supportPhone: z.string().min(4).max(40).optional(),
  emergencyHelpline: z.string().min(4).max(40).optional(),
  operatingHours: z.string().min(2).max(120).optional(),
  requireHospitalVerification: z.boolean().optional(),
  requireDoctorVerification: z.boolean().optional(),
  requireLabVerification: z.boolean().optional(),
  defaultNearbyRadiusKm: z.number().min(1).max(200).optional(),
  strictRadiusFiltering: z.boolean().optional(),
  emailAlertOnHospitalRegistration: z.boolean().optional(),
  emailAlertOnDoctorRegistration: z.boolean().optional(),
  emailAlertOnHighPriorityRequest: z.boolean().optional(),
  dailyFinancialSummary: z.boolean().optional(),
});

const SETTINGS_KEY = 'platform_settings_v1';

async function ensureSettingsTable(): Promise<void> {
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "PlatformSetting" (key TEXT PRIMARY KEY, value JSONB NOT NULL, "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW())`
  );
}

export async function getServerPlatformSettings(): Promise<PlatformSettingsPayload> {
  try {
    await ensureSettingsTable();
    const rows = await prisma.$queryRawUnsafe<Array<{ value: Partial<PlatformSettingsPayload> }>>(
      `SELECT value FROM "PlatformSetting" WHERE key = $1 LIMIT 1`,
      SETTINGS_KEY
    );
    if (rows && rows[0]?.value) {
      return { ...DEFAULT_PLATFORM_SETTINGS, ...rows[0].value };
    }
  } catch {
    // Graceful fallback when running against offline/mocked Prisma
  }
  return DEFAULT_PLATFORM_SETTINGS;
}

export const getPlatformSettings = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const settings = await getServerPlatformSettings();
    res.json({ success: true, data: settings });
  } catch (error) {
    next(error);
  }
};

export const updatePlatformSettings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = platformSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid platform settings payload' },
      });
    }

    await ensureSettingsTable();
    const current = await getServerPlatformSettings();
    const merged: PlatformSettingsPayload = { ...current, ...parsed.data };

    await prisma.$executeRawUnsafe(
      `INSERT INTO "PlatformSetting" (key, value, "updatedAt") VALUES ($1, $2::jsonb, NOW()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = NOW()`,
      SETTINGS_KEY,
      JSON.stringify(merged)
    );

    AuditLogger.log({
      actorId: req.user!.id,
      actorRole: req.user!.role,
      action: 'ADMIN_PLATFORM_SETTINGS_UPDATED',
      targetEntity: 'PlatformSetting',
      targetId: SETTINGS_KEY,
      details: parsed.data,
    });

    res.json({ success: true, data: merged, message: 'Platform configurations saved to server.' });
  } catch (error) {
    next(error);
  }
};
