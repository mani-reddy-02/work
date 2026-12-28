import { Router } from 'express';
import { Role } from '@prisma/client';
import { authenticate, requireRole } from '../../middleware/auth';
import {
  createLabBooking,
  getMyLabBookings,
  getHospitalLabBookings,
  getHospitalLabDashboard,
  getLabBookingById,
  cancelLabBooking,
  updateLabBookingStatus
} from './lab-bookings.controller';

const router = Router();
const LAB_STAFF_ROLES: Role[] = [Role.HOSPITAL_ADMIN, Role.LAB_ADMIN, Role.RECEPTIONIST, Role.SUPER_ADMIN];

// Enforce JWT authentication
router.use(authenticate);

router.post('/', createLabBooking);
router.get('/my', getMyLabBookings);
router.get('/hospital/dashboard', requireRole(LAB_STAFF_ROLES), getHospitalLabDashboard);
router.get('/hospital', requireRole(LAB_STAFF_ROLES), getHospitalLabBookings);
router.get('/:id', getLabBookingById);
router.patch('/hospital/:id/status', updateLabBookingStatus);
router.patch('/:id/status', updateLabBookingStatus);
router.patch('/:id/cancel', cancelLabBooking);

export default router;
