import { Router } from 'express';
import { getHospitals, getHospitalById, getHospitalDoctors, getHospitalDepartments, getHospitalLaboratories } from './hospitals.controller';
import { cachePublicResponse } from '../../utils/responseCache';

const router = Router();
const cacheHospitals = cachePublicResponse({ prefix: 'public:hospitals', ttlMs: 30_000 });

router.get('/', cacheHospitals, getHospitals);
router.get('/:id', cacheHospitals, getHospitalById);
router.get('/:id/departments', cacheHospitals, getHospitalDepartments);
router.get('/:id/doctors', cacheHospitals, getHospitalDoctors);
router.get('/:id/laboratories', cacheHospitals, getHospitalLaboratories);

export default router;
