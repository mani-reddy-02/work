import dns from 'dns';
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch (e) {
  // ignore
}
import app from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';

import { startDoctorOverrideAutoReactivationJob } from './modules/doctors/doctor-override.service';

const PORT = env.PORT || 5000;

const startServer = async () => {
  try {
    await prisma.$connect();
    console.log('Successfully connected to the database.');

    // Start background auto-reactivation worker for expired doctor overrides
    startDoctorOverrideAutoReactivationJob();

    // Start background reminder & WhatsApp lifecycle drip scheduler (every 5 minutes)
    import('./modules/notifications/reminder-scheduler').then(({ startReminderScheduler }) => {
      startReminderScheduler();
    }).catch(console.error);

    const host = process.env.HOST || (env.NODE_ENV === 'production' ? '127.0.0.1' : '0.0.0.0');
    const server = app.listen(Number(PORT), host, 511, () => {
      console.log(`Server is running on ${host}:${PORT} in ${env.NODE_ENV} mode.`);
    });

    // Align keep-alive timeouts above Nginx default (60s) to prevent upstream reset races under heavy load
    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;
    server.requestTimeout = 30000;
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();
