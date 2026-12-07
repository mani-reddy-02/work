import { Router } from 'express';
import { getSpecialties, getLabDepartments, getPlatformLabTests } from './reference.controller';
import { cachePublicResponse } from '../../utils/responseCache';

const router = Router();
const cacheRef = cachePublicResponse({ prefix: 'public:reference', ttlMs: 60_000 });

// Public route to get platform specialties and conditions
router.get('/specialties', cacheRef, getSpecialties);

router.get('/lab-departments', cacheRef, getLabDepartments);
router.get('/lab-tests', cacheRef, getPlatformLabTests);

export default router;
