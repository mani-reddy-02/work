import { Router } from 'express';
import {
  getPublicLabTests,
  getPublicLabCategories,
  getEligibleLaboratories,
  getLaboratoryAvailability,
  getPublicLabTestById
} from './public-user-labs.controller';
import { cachePublicResponse } from '../../utils/responseCache';

const router = Router();
const cacheLabCatalog = cachePublicResponse({ prefix: 'public:lab-tests', ttlMs: 30_000 });

router.get('/', cacheLabCatalog, getPublicLabTests);
router.get('/categories', cacheLabCatalog, getPublicLabCategories);
router.get('/health-concerns', cacheLabCatalog, getPublicLabCategories); // Reusing for now
router.get('/laboratories/:laboratoryId/availability', getLaboratoryAvailability);
router.get('/:id', cacheLabCatalog, getPublicLabTestById);
router.get('/:id/laboratories', cacheLabCatalog, getEligibleLaboratories);

export default router;
