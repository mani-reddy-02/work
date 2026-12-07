import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/permissions';
import { getDiseases, getDiseaseById, createDisease, updateDisease, deleteDisease } from './diseases.controller';
import { cachePublicResponse } from '../../utils/responseCache';

const router = Router();
const cacheDiseases = cachePublicResponse({ prefix: 'public:diseases', ttlMs: 30_000 });

router.get('/', cacheDiseases, getDiseases);
router.get('/:id', cacheDiseases, getDiseaseById);
router.post('/', authenticate, requirePermission('departments.create'), createDisease);
router.patch('/:id', authenticate, requirePermission('departments.update'), updateDisease);
router.delete('/:id', authenticate, requirePermission('departments.delete'), deleteDisease);

export default router;
