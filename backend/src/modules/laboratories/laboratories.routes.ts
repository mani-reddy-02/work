import { Router } from 'express';
import { 
  getLaboratories, 
  getLaboratoryById, 
  getLaboratoryTests, 
  createHospitalLab, 
  uploadLicenseCertificate,
  getLaboratoryAvailability,
  updateLaboratoryAvailability,
  getMyLaboratoryAvailability,
  updateMyLaboratoryAvailability,
  getMyLaboratoryProfile,
  updateMyLaboratoryProfile
} from './laboratories.controller';
import { authenticate, optionalAuthenticate, requireRole } from '../../middleware/auth';
import { Role } from '@prisma/client';
import { validateRequest } from '../../middleware/validate';
import { createHospitalLabSchema } from './laboratories.schema';
import { cachePublicResponse } from '../../utils/responseCache';

const router = Router();
const cacheLabs = cachePublicResponse({ prefix: 'public:laboratories', ttlMs: 30_000 });

// Protected hospital lab routes (explicit RBAC enforced)
const LAB_PROFILE_ROLES: Role[] = [Role.HOSPITAL_ADMIN, Role.LAB_ADMIN, Role.SUPER_ADMIN];
const LAB_CREATE_ROLES: Role[] = [Role.HOSPITAL_ADMIN, Role.SUPER_ADMIN];
const LICENSE_UPLOAD_ROLES: Role[] = [Role.HOSPITAL_ADMIN, Role.LAB_ADMIN, Role.DOCTOR, Role.NURSE, Role.SUPER_ADMIN];

router.post('/upload-license', authenticate, requireRole(LICENSE_UPLOAD_ROLES), uploadLicenseCertificate);
router.post('/', authenticate, requireRole(LAB_CREATE_ROLES), validateRequest(createHospitalLabSchema), createHospitalLab);
router.get('/me/profile', authenticate, requireRole(LAB_PROFILE_ROLES), getMyLaboratoryProfile);
router.put('/me/profile', authenticate, requireRole(LAB_PROFILE_ROLES), updateMyLaboratoryProfile);
router.get('/me/availability', authenticate, requireRole(LAB_PROFILE_ROLES), getMyLaboratoryAvailability);
router.put('/me/availability', authenticate, requireRole(LAB_PROFILE_ROLES), updateMyLaboratoryAvailability);

// Public discovery routes
router.get('/', cacheLabs, getLaboratories);
router.get('/:id', optionalAuthenticate, getLaboratoryById);
router.get('/:id/tests', cacheLabs, getLaboratoryTests);
router.get('/:id/availability', getLaboratoryAvailability);

router.put('/:id/availability', authenticate, requireRole([Role.HOSPITAL_ADMIN, Role.LAB_ADMIN, Role.SUPER_ADMIN]), updateLaboratoryAvailability);

export default router;
