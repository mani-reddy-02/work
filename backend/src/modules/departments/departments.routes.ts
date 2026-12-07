import { Router } from 'express';
import { authenticate, optionalAuthenticate } from '../../middleware/auth';
import { requirePermission } from '../../middleware/permissions';
import { validateRequest } from '../../middleware/validate';
import { 
  getDepartments, 
  getDepartmentById, 
  getDepartmentDoctors, 
  createDepartment, 
  updateDepartment, 
  deleteDepartment 
} from './departments.controller';
import { createDepartmentSchema, updateDepartmentSchema } from './departments.schema';
import { cachePublicResponse } from '../../utils/responseCache';

const router = Router();
const cacheDepartments = cachePublicResponse({ prefix: 'public:departments', ttlMs: 30_000, skipIfAuthorized: true });

// Public / Discovery routes (optional authentication populates tenant scope when token is provided)
router.get('/', cacheDepartments, optionalAuthenticate, getDepartments);
router.get('/:id', cacheDepartments, getDepartmentById);
router.get('/:id/doctors', cacheDepartments, getDepartmentDoctors);

// Protected hospital admin mutation routes
router.post('/', authenticate, requirePermission('departments.create'), validateRequest(createDepartmentSchema), createDepartment);
router.patch('/:id', authenticate, requirePermission('departments.update'), validateRequest(updateDepartmentSchema), updateDepartment);
router.delete('/:id', authenticate, requirePermission('departments.delete'), deleteDepartment);

export default router;
