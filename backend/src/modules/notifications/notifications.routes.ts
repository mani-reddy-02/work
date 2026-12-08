import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { 
  issueStreamTicket,
  streamNotifications, 
  getNotifications, 
  getUnreadCount, 
  markAsRead, 
  markAllAsRead,
  clearAllNotifications
} from './notifications.controller';

const router = Router();

// Single-use opaque SSE ticket endpoint & real-time SSE event stream
router.post('/stream-ticket', authenticate, issueStreamTicket);
router.get('/stream', streamNotifications);

// Protected REST operations
router.get('/', authenticate, getNotifications);
router.get('/unread-count', authenticate, getUnreadCount);
router.patch('/:id/read', authenticate, markAsRead);
router.post('/read-all', authenticate, markAllAsRead);
router.delete('/', authenticate, clearAllNotifications);

export default router;
