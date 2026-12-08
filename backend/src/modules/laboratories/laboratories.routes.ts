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
import { authenticate, requireRole } from '../../middleware/auth';
import { Role } from '@prisma/client';
import { validateRequest } from '../../middleware/validate';
import { createHospitalLabSchema } from './laboratories.schema';
import { cachePublicResponse } from '../../utils/responseCache';

const router = Router();
const cacheLabs = cachePublicResponse({ prefix: 'public:laboratories', ttlMs: 30_000 });

// Protected hospital lab routes
router.post('/upload-license', authenticate, uploadLicenseCertificate);
router.post('/', authenticate, validateRequest(createHospitalLabSchema), createHospitalLab);
router.get('/me/profile', authenticate, getMyLaboratoryProfile);
router.put('/me/profile', authenticate, updateMyLaboratoryProfile);
router.get('/me/availability', authenticate, getMyLaboratoryAvailability);
router.put('/me/availability', authenticate, updateMyLaboratoryAvailability);

// Public discovery routes
router.get('/', cacheLabs, getLaboratories);
router.get('/:id', cacheLabs, getLaboratoryById);
router.get('/:id/tests', cacheLabs, getLaboratoryTests);
router.get('/:id/availability', getLaboratoryAvailability);

router.put('/:id/availability', authenticate, requireRole([Role.HOSPITAL_ADMIN, Role.LAB_ADMIN, Role.SUPER_ADMIN]), updateLaboratoryAvailability);

export default router;
