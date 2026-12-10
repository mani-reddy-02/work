import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

const connectionString = process.env.DATABASE_URL;

function resolvePoolMax(urlString?: string): number {
  const configuredMax = Number(process.env.DB_POOL_MAX);
  if (Number.isFinite(configuredMax) && configuredMax > 0) {
    return configuredMax;
  }

  if (urlString) {
    try {
      const parsed = new URL(urlString);
      // Supabase Session Pooler (:5432 on pooler.supabase.com) caps total active server
      // connections strictly (~15 on smaller tiers). Staying <=10 prevents MaxClientsInSessionMode.
      // Switching to Transaction Pooler (:6543?pgbouncer=true) allows higher concurrency safely.
      if (parsed.hostname.includes('pooler.supabase.com') && parsed.port === '5432') {
        return 10;
      }
    } catch {
      // Fallback to default below
    }
  }

  return 20;
}

const connTimeoutMs = Number(process.env.DB_CONN_TIMEOUT_MS) || 10000;
const queryTimeoutMs = Number(process.env.DB_QUERY_TIMEOUT_MS) || 25000;

const sslCaEnv = process.env.DATABASE_SSL_CA?.trim();
const sslOptions: { rejectUnauthorized: boolean; ca?: string } = sslCaEnv
  ? {
      rejectUnauthorized: true,
      ca: sslCaEnv.includes('BEGIN CERTIFICATE') ? sslCaEnv : require('fs').readFileSync(sslCaEnv, 'utf8'),
    }
  : {
      rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true',
    };

const pool = new Pool({
  connectionString,
  ssl: sslOptions,
  max: resolvePoolMax(connectionString),
  idleTimeoutMillis: 15000,
  connectionTimeoutMillis: connTimeoutMs,
  query_timeout: queryTimeoutMs,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle pg client', err);
});

const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({ adapter });

