import { Router } from 'express';
import authRoutes from '../modules/auth/auth.routes';
import usersRoutes from '../modules/users/users.routes';
import departmentsRoutes from '../modules/departments/departments.routes';
import staffRoutes from '../modules/staff/staff.routes';
import permissionsRoutes from '../modules/permissions/permissions.routes';
import adminRoutes from '../modules/admin/admin.routes';
import adminFinanceRoutes from '../modules/admin/admin.finance.routes';
import publicRoutes from '../modules/public/public.routes';
import referenceRoutes from '../modules/reference/reference.routes';
import bookingRoutes from '../modules/bookings/bookings.routes';
import dashboardRoutes from '../modules/dashboard/dashboard.routes';
import payoutsRoutes from '../modules/payouts/payouts.routes';
import hospitalProfileRoutes from '../modules/hospital-profile/hospital-profile.routes';
import hospitalRequestsRoutes from '../modules/hospital-requests/hospital-requests.routes';
import diseasesRoutes from '../modules/diseases/diseases.routes';
import hospitalsRoutes from '../modules/hospitals/hospitals.routes';
import doctorsRoutes from '../modules/doctors/doctors.routes';
import appointmentsRoutes from '../modules/appointments/appointments.routes';
import laboratoriesRoutes from '../modules/laboratories/laboratories.routes';
import labTestsRoutes from '../modules/laboratories/lab-tests.routes';
import labBookingsRoutes from '../modules/laboratories/lab-bookings.routes';
import homeNursingRoutes from '../modules/home-nursing/home-nursing.routes';
import homeSampleRoutes from '../modules/home-sample-collection/home-sample.routes';
import reportsRoutes from '../modules/reports/reports.routes';
import clinicalRoutes from '../modules/clinical/clinical.routes';
import notificationsRoutes from '../modules/notifications/notifications.routes';
import userBookingsRoutes from '../modules/bookings/user-bookings.routes';
import homePostersRoutes from '../modules/home-posters/home-posters.routes';
import faqsRoutes from '../modules/faqs/faqs.routes';
import whatsappRoutes from '../modules/whatsapp/whatsapp.routes';
import healthAiRoutes from '../modules/health-ai/health-ai.routes';
import videoRoutes from '../modules/video/video.routes';
import insuranceRoutes from '../modules/insurance/insurance.routes';
import reviewsRoutes from '../modules/reviews/reviews.routes';
import callsRoutes from '../modules/exotel/exotel.routes';
import paymentsRoutes from '../modules/payments/payments.routes';
import translationRoutes from '../modules/translation/translation.routes';
import { prisma } from '../config/prisma';
import { authenticate, requireRole } from '../middleware/auth';
import { invalidateCatalogOnMutation, withSingleflightCache } from '../utils/responseCache';

const router = Router();

// Health Checks
router.get('/health', (req, res) => {
  res.json({ success: true, message: 'Server is healthy' });
});

router.get('/health/db', async (req, res) => {
  try {
    const { data, cacheState } = await withSingleflightCache('health:db', 5000, async () => {
      await prisma.$queryRaw`SELECT 1`;
      return { success: true, message: 'Database is healthy' };
    });
    res.setHeader('X-Cache', cacheState);
    res.json(data);
  } catch (error) {
    res.status(503).json({ success: false, message: 'Database connection failed' });
  }
});

// Invalidate public catalog caches automatically when admin/hospital/catalog resources mutate
const invalidatePublicCatalog = invalidateCatalogOnMutation('public:');

// API Routes
router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/departments', invalidatePublicCatalog, departmentsRoutes);
router.use('/staff', invalidatePublicCatalog, staffRoutes);
router.use('/permissions', permissionsRoutes);
router.use('/admin/finance', adminFinanceRoutes);
router.use('/admin', invalidatePublicCatalog, adminRoutes);
router.use('/public', publicRoutes);
router.use('/reference', referenceRoutes);
router.use('/hospital/bookings', bookingRoutes);
router.use('/hospital/dashboard', dashboardRoutes);
router.use('/hospital/analytics', dashboardRoutes);
router.use('/hospital/payouts', payoutsRoutes);
router.use('/hospital/profile', invalidatePublicCatalog, hospitalProfileRoutes);
router.use('/hospital/lab-tests', authenticate, requireRole(['HOSPITAL_ADMIN', 'LAB_ADMIN', 'SUPER_ADMIN']), invalidatePublicCatalog, labTestsRoutes);
router.use('/hospital', hospitalRequestsRoutes);
router.use('/diseases', invalidatePublicCatalog, diseasesRoutes);
router.use('/hospitals', hospitalsRoutes);
router.use('/doctors', invalidatePublicCatalog, doctorsRoutes);
router.use('/doctor', invalidatePublicCatalog, doctorsRoutes);
router.use('/appointments', appointmentsRoutes);
router.use('/user/bookings/op', appointmentsRoutes);
router.use('/user/bookings', userBookingsRoutes);
router.use('/laboratories', invalidatePublicCatalog, laboratoriesRoutes);
router.use('/lab-tests', require('./../modules/laboratories/public-user-labs.routes').default);
router.use('/lab-bookings', labBookingsRoutes);
router.use('/home-nursing', homeNursingRoutes);
router.use('/home-sample-collection/tests', require('./../modules/laboratories/public-user-labs.routes').default); 
router.use('/home-sample-collection/bookings', labBookingsRoutes);
router.use('/home-sample-collection', require('./../modules/laboratories/public-user-labs.routes').default); // Fallback for /laboratories/:id/availability
router.use('/home-sample-collection', homeSampleRoutes); // Requests endpoints (matches /requests, etc)
router.use('/reports', reportsRoutes);
router.use('/clinical', clinicalRoutes);
router.use('/notifications', notificationsRoutes);
router.use('/home-posters', invalidatePublicCatalog, homePostersRoutes);
router.use('/faqs', invalidatePublicCatalog, faqsRoutes);
router.use('/whatsapp', whatsappRoutes);
router.use('/health-ai', healthAiRoutes);
router.use('/video', videoRoutes);
router.use('/insurance', invalidatePublicCatalog, insuranceRoutes);
router.use('/insurances', invalidatePublicCatalog, insuranceRoutes);
router.use('/reviews', reviewsRoutes);
router.use('/exotel', callsRoutes);
router.use('/calls', callsRoutes);
router.use('/payments', paymentsRoutes);
router.use('/translation', translationRoutes);

export default router;
