/**
 * MediQuee — Staged 500-VU k6 Load Test (Safe Read-Only by Default)
 *
 * Covers:
 *   - Public health & discovery endpoints (default, zero mutations)
 *   - Optional authenticated read endpoints when AUTH_TOKEN is passed via -e
 *
 * Safety guardrails:
 *   - NEVER sends OTP, WhatsApp, payments, Exotel calls, or LiveKit video sessions.
 *   - Refuses non-local targets unless -e ALLOW_NON_LOCAL=true is explicitly set.
 *   - Do NOT run against production without explicit authorization.
 *
 * Usage (staging example):
 *   k6 run -e BASE_URL=https://staging.mediquee.in -e ALLOW_NON_LOCAL=true \
 *     --summary-export=k6-500vu-summary.json scripts/k6-staged-500vu.js
 *
 * Optional authenticated reads (test account JWT only):
 *   k6 run -e BASE_URL=http://localhost:5000 -e AUTH_TOKEN=<staging_jwt> \
 *     scripts/k6-staged-500vu.js
 */

import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:5000').replace(/\/+$/, '');
const ALLOW_NON_LOCAL = (__ENV.ALLOW_NON_LOCAL || '').toLowerCase() === 'true';
const AUTH_TOKEN = (__ENV.AUTH_TOKEN || '').trim();
const MAX_VUS = Number.parseInt(__ENV.MAX_VUS || '500', 10);

const isLocalTarget = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(BASE_URL);
if (!isLocalTarget && !ALLOW_NON_LOCAL) {
  throw new Error(
    `Refusing to load-test non-local target "${BASE_URL}". Pass -e ALLOW_NON_LOCAL=true for an authorized staging environment.`
  );
}

const discoveryDuration = new Trend('mediquee_discovery_ms', true);
const authReadDuration = new Trend('mediquee_auth_read_ms', true);
const endpointErrorRate = new Rate('mediquee_endpoint_errors');

export const options = {
  stages: [
    { duration: '30s', target: Math.min(50, MAX_VUS) },
    { duration: '1m', target: Math.min(150, MAX_VUS) },
    { duration: '1m', target: Math.min(300, MAX_VUS) },
    { duration: '1m30s', target: MAX_VUS },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<800', 'p(99)<1500'],
    mediquee_endpoint_errors: ['rate<0.01'],
    mediquee_discovery_ms: ['p(95)<800'],
  },
  noConnectionReuse: false,
  userAgent: 'MediQuee-k6-LoadTest/1.0',
};

const PUBLIC_ENDPOINTS = [
  { name: 'health', path: '/api/v1/health' },
  { name: 'health_db', path: '/api/v1/health/db' },
  { name: 'public_hospitals', path: '/api/v1/public/hospitals' },
  { name: 'public_departments', path: '/api/v1/public/departments' },
  { name: 'public_doctors', path: '/api/v1/public/doctors' },
  { name: 'faqs', path: '/api/v1/faqs' },
  { name: 'diseases', path: '/api/v1/diseases' },
  { name: 'lab_tests', path: '/api/v1/lab-tests' },
];

const AUTH_READ_ENDPOINTS = [
  { name: 'my_appointments', path: '/api/v1/appointments/my' },
  { name: 'my_lab_bookings', path: '/api/v1/lab-bookings/my' },
  { name: 'my_notifications', path: '/api/v1/notifications' },
];

function hit(ep, headers, trend) {
  const res = http.get(`${BASE_URL}${ep.path}`, {
    headers,
    tags: { endpoint: ep.name },
    timeout: '10s',
  });
  trend.add(res.timings.duration);
  const ok = check(res, {
    [`${ep.name} status 2xx/3xx`]: (r) => r.status >= 200 && r.status < 400,
    [`${ep.name} no 5xx`]: (r) => r.status < 500,
  });
  endpointErrorRate.add(!ok);
}

export default function () {
  const publicHeaders = { Accept: 'application/json' };

  group('public_discovery', () => {
    const pickA = PUBLIC_ENDPOINTS[Math.floor(Math.random() * PUBLIC_ENDPOINTS.length)];
    const pickB = PUBLIC_ENDPOINTS[Math.floor(Math.random() * PUBLIC_ENDPOINTS.length)];
    hit(pickA, publicHeaders, discoveryDuration);
    hit(pickB, publicHeaders, discoveryDuration);
  });

  if (AUTH_TOKEN) {
    group('authenticated_reads', () => {
      const authHeaders = {
        Accept: 'application/json',
        Authorization: `Bearer ${AUTH_TOKEN}`,
      };
      const ep = AUTH_READ_ENDPOINTS[Math.floor(Math.random() * AUTH_READ_ENDPOINTS.length)];
      hit(ep, authHeaders, authReadDuration);
    });
  }

  sleep(0.5 + Math.random() * 1.0);
}
