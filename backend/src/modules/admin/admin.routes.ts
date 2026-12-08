import { Router } from 'express';
import { authenticate, requireRole } from '../../middleware/auth';
import { Role } from '@prisma/client';
import { getStats, getHospitals, createHospital, updateHospital, getUsers, getAppointments, updateHospitalRevenueShare, getUserById, getHospitalById, getAppointmentById, updateAppointmentStatus, getLabBookings, getLabOrdersAnalytics, getLabBookingById, updateLabBookingStatus, uploadLabReport, getHomeNursingBookings, getHomeNursingBookingById, updateHomeNursingBookingStatus, getPatientFilters, getNurseFilters, getReceptionistFilters, getPendingVerifications, updateVerificationStatus, getVideoConsultations, getVideoConsultationById, updateVideoConsultationStatus } from './admin.controller';
import {
  getAllHospitalRequests,
  updateRequestStatus,
  getActiveCampRequests,
  getCampRequestsHistory
} from '../hospital-requests/hospital-requests.controller';

import {
  getAdminDepartments,
  getDepartmentFilters,
  getAdminDepartmentById,
  createAdminDepartment,
  updateAdminDepartment,
  deleteAdminDepartment,
  createAdminDisease,
  updateAdminDisease,
  deleteAdminDisease
} from './admin-departments.controller';
import {
  getAdminLabDepartments,
  getAdminLabDepartmentById,
  createAdminLabDepartment,
  updateAdminLabDepartment,
  deleteAdminLabDepartment,
  createAdminLabTest,
  updateAdminLabTest,
  deleteAdminLabTest
} from './admin-lab-departments.controller';
import { getLabs, getLabById, createLab } from './admin.lab.controller';
import { getPlatformSettings, updatePlatformSettings } from './admin-settings.controller';

const router = Router();

// Protect all admin routes: must be authenticated and have SUPER_ADMIN role
router.use(authenticate);
router.use(requireRole([Role.SUPER_ADMIN]));

router.get('/stats', getStats);
router.get('/hospitals', getHospitals);
router.post('/hospitals', createHospital);
router.patch('/hospitals/:id', updateHospital);
router.get('/hospitals/:id', getHospitalById);
router.patch('/hospitals/:hospitalId/revenue-share', updateHospitalRevenueShare);
router.get('/patients/filters', getPatientFilters);
router.get('/nurses/filters', getNurseFilters);
router.get('/receptionists/filters', getReceptionistFilters);
router.get('/users', getUsers);
router.get('/users/:id', getUserById);
router.get('/appointments', getAppointments);
router.get('/appointments/:id', getAppointmentById);
router.patch('/appointments/:id/status', updateAppointmentStatus);

router.get('/video-consultations', getVideoConsultations);
router.get('/video-consultations/:id', getVideoConsultationById);
router.patch('/video-consultations/:id/status', updateVideoConsultationStatus);

router.get('/lab-bookings', getLabBookings);
router.get('/lab-bookings/analytics', getLabOrdersAnalytics);
router.get('/lab-orders/analytics', getLabOrdersAnalytics);
router.get('/lab-bookings/:id', getLabBookingById);
router.patch('/lab-bookings/:id/status', updateLabBookingStatus);
router.post('/lab-bookings/:id/report', uploadLabReport);

router.get('/home-nursing', getHomeNursingBookings);
router.get('/home-nursing/:id', getHomeNursingBookingById);
router.patch('/home-nursing/:id/status', updateHomeNursingBookingStatus);
router.get('/labs', getLabs);
router.get('/labs/:id', getLabById);
router.post('/labs', createLab);
router.get('/hospital-requests', getAllHospitalRequests);
router.get('/camp-requests/active', getActiveCampRequests);
router.get('/camp-requests/history', getCampRequestsHistory);
router.patch('/hospital-requests/:type/:id/status', updateRequestStatus);

// Hospital Department & Disease Management Routes
router.post('/departments', createAdminDepartment);
router.patch('/departments/:id', updateAdminDepartment);
router.delete('/departments/:id', deleteAdminDepartment);
router.get('/departments', getAdminDepartments);
router.get('/departments/filters', getDepartmentFilters);
router.get('/departments/:id', getAdminDepartmentById);
router.post('/departments/:id/diseases', createAdminDisease);
router.patch('/diseases/:diseaseId', updateAdminDisease);
router.delete('/diseases/:diseaseId', deleteAdminDisease);

// Lab Department & Test Management Routes
router.get('/lab-departments', getAdminLabDepartments);
router.post('/lab-departments', createAdminLabDepartment);
router.get('/lab-departments/:id', getAdminLabDepartmentById);
router.patch('/lab-departments/:id', updateAdminLabDepartment);
router.delete('/lab-departments/:id', deleteAdminLabDepartment);

router.post('/lab-departments/:id/tests', createAdminLabTest);
router.patch('/lab-tests/:testId', updateAdminLabTest);
router.delete('/lab-tests/:testId', deleteAdminLabTest);


import {
  getAdminNursingStats,
  getAdminNursingServices,
  createAdminNursingService,
  updateAdminNursingService,
  deleteAdminNursingService,
} from '../home-nursing/home-nursing.controller';

// Nursing Services Management Routes
router.get('/nursing-services/stats', getAdminNursingStats);
router.get('/nursing-services', getAdminNursingServices);
router.post('/nursing-services', createAdminNursingService);
router.patch('/nursing-services/:id', updateAdminNursingService);
router.delete('/nursing-services/:id', deleteAdminNursingService);

// Verifications
router.get('/verifications/pending', getPendingVerifications);
router.patch('/verifications/:type/:id', updateVerificationStatus);

// Platform Settings (persisted server-side in PostgreSQL)
router.get('/settings', getPlatformSettings);
router.put('/settings', updatePlatformSettings);

export default router;
