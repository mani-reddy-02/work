import { Router } from 'express';
import { getPublicHospitals, getPublicDepartments, getPublicDoctors, getLocationConfig, reverseGeocode } from './public.controller';
import { cachePublicResponse } from '../../utils/responseCache';

const router = Router();

router.get('/hospitals', cachePublicResponse({ prefix: 'public:hospitals', ttlMs: 30_000 }), getPublicHospitals);
router.get('/departments', cachePublicResponse({ prefix: 'public:departments', ttlMs: 30_000 }), getPublicDepartments);
router.get('/doctors', cachePublicResponse({ prefix: 'public:doctors', ttlMs: 30_000 }), getPublicDoctors);
router.get('/location-config', cachePublicResponse({ prefix: 'public:location-config', ttlMs: 60_000 }), getLocationConfig);
router.get('/reverse-geocode', cachePublicResponse({ prefix: 'public:reverse-geocode', ttlMs: 300_000 }), reverseGeocode);

export default router;
