import { Router } from 'express';
import { Role } from '@prisma/client';
import { authenticate, requireRole } from '../../middleware/auth';
import { 
  createAppointment, 
  getAppointmentById, 
  getMyAppointments, 
  cancelAppointment, 
  rescheduleAppointment,
  updateAppointmentVitals,
  updateAppointmentStatus
} from './appointments.controller';

const router = Router();
const VITALS_ROLES: Role[] = [Role.DOCTOR, Role.NURSE, Role.RECEPTIONIST, Role.HOSPITAL_ADMIN, Role.SUPER_ADMIN];

// Protected by JWT authentication
router.use(authenticate);

router.post('/', createAppointment);
router.get('/my', getMyAppointments);
router.get('/:id', getAppointmentById);
router.patch('/:id/vitals', requireRole(VITALS_ROLES), updateAppointmentVitals);
router.patch('/:id/status', updateAppointmentStatus);
router.patch('/:id/cancel', cancelAppointment);
router.patch('/:id/reschedule', rescheduleAppointment);

export default router;
