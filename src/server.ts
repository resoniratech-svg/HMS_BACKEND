import { env } from './config/env';
import { logger } from './utils/logger';
import { prisma } from './db/prisma';
import { startJobs } from './jobs';
import { startHospitalJobs } from './jobs/hospital';
import app from './app';
import fs from 'fs';
import path from 'path';

// Ensure upload directories exist
const uploadDirs = ['logos', 'imports', 'tickets'].map((d) => path.join(env.UPLOAD_DIR, d));
for (const dir of uploadDirs) {
  fs.mkdirSync(path.resolve(process.cwd(), dir), { recursive: true });
}

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, 'HMS Super Admin API started');
});

// Start background jobs
startJobs();
startHospitalJobs();

// Graceful shutdown
async function shutdown(signal: string) {
  logger.info({ signal }, 'Received shutdown signal');
  server.close(async () => {
    await prisma.$disconnect();
    logger.info('Graceful shutdown complete');
    process.exit(0);
  });
  // Force exit if graceful shutdown takes too long
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'Unhandled Promise Rejection');
});

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught Exception — shutting down');
  process.exit(1);
});

export default server;
