#!/usr/bin/env node
/**
 * MediQuee Staged Load & Stress Test Runner
 * Zero-dependency HTTP/HTTPS keep-alive concurrency benchmark with per-stage
 * percentile histograms, per-endpoint breakdowns, and safety circuit breaker.
 *
 * Usage:
 *   node scripts/load-test.mjs --url https://api.mediquee.in --stages 100,300,500 --duration 10
 */

import http from 'node:http';
import https from 'node:https';
import { performance } from 'node:perf_hooks';

function parseArgs(argv) {
  const args = {
    url: 'http://localhost:5000',
    stages: [100, 300, 500],
    durationSec: 10,
    cooldownSec: 2,
    timeoutMs: 10000,
    abortErrorPct: 75,
    endpoints: 'all',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const next = argv[i + 1];
    if (key === '--url' && next) {
      args.url = next.replace(/\/+$/, '');
      i += 1;
    } else if (key === '--stages' && next) {
      args.stages = next
        .split(',')
        .map((n) => Number.parseInt(n.trim(), 10))
        .filter((n) => Number.isFinite(n) && n > 0);
      i += 1;
    } else if (key === '--duration' && next) {
      args.durationSec = Math.max(2, Number.parseInt(next, 10) || 10);
      i += 1;
    } else if (key === '--cooldown' && next) {
      args.cooldownSec = Math.max(0, Number.parseInt(next, 10) || 2);
      i += 1;
    } else if (key === '--timeout' && next) {
      args.timeoutMs = Math.max(1000, Number.parseInt(next, 10) || 10000);
      i += 1;
    } else if (key === '--abort-error-pct' && next) {
      args.abortErrorPct = Math.min(100, Math.max(1, Number.parseFloat(next) || 75));
      i += 1;
    } else if (key === '--endpoints' && next) {
      args.endpoints = next;
      i += 1;
    }
  }
  return args;
}

const DEFAULT_PUBLIC_ENDPOINTS = [
  { name: 'GET /health', path: '/api/v1/health', weight: 1 },
  { name: 'GET /health/db', path: '/api/v1/health/db', weight: 1 },
  { name: 'GET /public/hospitals', path: '/api/v1/public/hospitals', weight: 3 },
  { name: 'GET /public/departments', path: '/api/v1/public/departments', weight: 2 },
  { name: 'GET /public/doctors', path: '/api/v1/public/doctors', weight: 3 },
  { name: 'GET /faqs', path: '/api/v1/faqs', weight: 1 },
  { name: 'GET /diseases', path: '/api/v1/diseases', weight: 2 },
  { name: 'GET /lab-tests', path: '/api/v1/lab-tests', weight: 2 },
];

function buildWeightedPool(endpoints) {
  const pool = [];
  for (const ep of endpoints) {
    const count = Math.max(1, ep.weight || 1);
    for (let i = 0; i < count; i += 1) {
      pool.push(ep);
    }
  }
  return pool;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function requestOnce(targetUrl, agent, timeoutMs) {
  return new Promise((resolve) => {
    const started = performance.now();
    const isHttps = targetUrl.protocol === 'https:';
    const lib = isHttps ? https : http;

    const req = lib.request(
      {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port: targetUrl.port || (isHttps ? 443 : 80),
        path: targetUrl.pathname + targetUrl.search,
        method: 'GET',
        agent,
        timeout: timeoutMs,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'MediQuee-LoadTest/1.0',
        },
      },
      (res) => {
        let bytes = 0;
        res.on('data', (chunk) => {
          bytes += chunk.length;
        });
        res.on('end', () => {
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 400,
            status: res.statusCode || 0,
            ms: performance.now() - started,
            bytes,
            error: null,
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('TIMEOUT'));
    });

    req.on('error', (err) => {
      resolve({
        ok: false,
        status: 0,
        ms: performance.now() - started,
        bytes: 0,
        error: err.code || err.message || 'REQUEST_ERROR',
      });
    });

    req.end();
  });
}

async function runStage({ baseUrl, concurrency, durationSec, timeoutMs, weightedPool, endpoints }) {
  const parsedBase = new URL(baseUrl);
  const isHttps = parsedBase.protocol === 'https:';
  const agent = new (isHttps ? https.Agent : http.Agent)({
    keepAlive: true,
    maxSockets: concurrency,
    maxFreeSockets: Math.min(concurrency, 64),
  });

  const targetUrls = new Map();
  for (const ep of endpoints) {
    targetUrls.set(ep.path, new URL(ep.path, parsedBase));
  }

  const perEndpoint = new Map();
  for (const ep of endpoints) {
    perEndpoint.set(ep.name, {
      count: 0,
      okCount: 0,
      errCount: 0,
      latencies: [],
      statuses: new Map(),
    });
  }

  const allLatencies = [];
  const statusCounts = new Map();
  const errorCounts = new Map();
  let totalBytes = 0;
  let totalRequests = 0;
  let okRequests = 0;
  let failedRequests = 0;

  const stageEndAt = performance.now() + durationSec * 1000;
  let cursor = 0;

  async function worker(workerId) {
    let idx = workerId;
    while (performance.now() < stageEndAt) {
      const ep = weightedPool[(idx + cursor++) % weightedPool.length];
      idx += 1;
      const result = await requestOnce(targetUrls.get(ep.path), agent, timeoutMs);

      totalRequests += 1;
      totalBytes += result.bytes;
      allLatencies.push(result.ms);

      const statusKey = result.status || result.error || 'ERR';
      statusCounts.set(statusKey, (statusCounts.get(statusKey) || 0) + 1);

      const epStats = perEndpoint.get(ep.name);
      epStats.count += 1;
      epStats.latencies.push(result.ms);
      epStats.statuses.set(statusKey, (epStats.statuses.get(statusKey) || 0) + 1);

      if (result.ok) {
        okRequests += 1;
        epStats.okCount += 1;
      } else {
        failedRequests += 1;
        epStats.errCount += 1;
        if (result.error) {
          errorCounts.set(result.error, (errorCounts.get(result.error) || 0) + 1);
        }
      }
    }
  }

  const t0 = performance.now();
  await Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i)));
  const elapsedSec = (performance.now() - t0) / 1000;

  agent.destroy();

  allLatencies.sort((a, b) => a - b);
  const errorPct = totalRequests > 0 ? (failedRequests / totalRequests) * 100 : 100;

  const endpointBreakdown = [];
  for (const [name, st] of perEndpoint.entries()) {
    st.latencies.sort((a, b) => a - b);
    endpointBreakdown.push({
      name,
      count: st.count,
      ok: st.okCount,
      err: st.errCount,
      p50: percentile(st.latencies, 50),
      p95: percentile(st.latencies, 95),
      max: st.latencies[st.latencies.length - 1] || 0,
      statuses: Object.fromEntries(st.statuses),
    });
  }

  return {
    concurrency,
    elapsedSec,
    totalRequests,
    okRequests,
    failedRequests,
    errorPct,
    rps: totalRequests / elapsedSec,
    throughputMbps: (totalBytes * 8) / (elapsedSec * 1_000_000),
    p50: percentile(allLatencies, 50),
    p90: percentile(allLatencies, 90),
    p95: percentile(allLatencies, 95),
    p99: percentile(allLatencies, 99),
    max: allLatencies[allLatencies.length - 1] || 0,
    statuses: Object.fromEntries(statusCounts),
    errors: Object.fromEntries(errorCounts),
    endpointBreakdown,
  };
}

function fmtMs(v) {
  return `${v.toFixed(1)}ms`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const endpoints =
    args.endpoints === 'health'
      ? DEFAULT_PUBLIC_ENDPOINTS.slice(0, 2)
      : DEFAULT_PUBLIC_ENDPOINTS;
  const weightedPool = buildWeightedPool(endpoints);

  console.log('===============================================================');
  console.log(`MediQuee Staged Load Test`);
  console.log(`Target URL      : ${args.url}`);
  console.log(`Stages          : ${args.stages.join(' -> ')} concurrent connections`);
  console.log(`Stage Duration  : ${args.durationSec}s (+${args.cooldownSec}s cooldown)`);
  console.log(`Request Timeout : ${args.timeoutMs}ms | Abort threshold: ${args.abortErrorPct}% errors`);
  console.log(`Endpoints       : ${endpoints.map((e) => e.path).join(', ')}`);
  console.log('===============================================================\n');

  const results = [];

  for (let i = 0; i < args.stages.length; i += 1) {
    const concurrency = args.stages[i];
    console.log(`>>> Running Stage ${i + 1}/${args.stages.length}: ${concurrency} concurrent users (${args.durationSec}s)...`);

    const summary = await runStage({
      baseUrl: args.url,
      concurrency,
      durationSec: args.durationSec,
      timeoutMs: args.timeoutMs,
      weightedPool,
      endpoints,
    });
    results.push(summary);

    console.log(
      `    Requests: ${summary.totalRequests} | OK: ${summary.okRequests} | Errors: ${summary.failedRequests} (${summary.errorPct.toFixed(2)}%)`
    );
    console.log(
      `    RPS: ${summary.rps.toFixed(1)} req/s | Bandwidth: ${summary.throughputMbps.toFixed(2)} Mbps`
    );
    console.log(
      `    Latency -> p50: ${fmtMs(summary.p50)} | p90: ${fmtMs(summary.p90)} | p95: ${fmtMs(summary.p95)} | p99: ${fmtMs(summary.p99)} | max: ${fmtMs(summary.max)}`
    );
    console.log(`    Status/Error Map: ${JSON.stringify(summary.statuses)}`);

    console.log('    Per-Endpoint Breakdown:');
    for (const ep of summary.endpointBreakdown) {
      console.log(
        `      - ${ep.name.padEnd(26)} count=${String(ep.count).padStart(5)} err=${String(ep.err).padStart(4)} p50=${fmtMs(ep.p50).padStart(8)} p95=${fmtMs(ep.p95).padStart(8)} max=${fmtMs(ep.max).padStart(8)} statuses=${JSON.stringify(ep.statuses)}`
      );
    }
    console.log('');

    if (summary.errorPct >= args.abortErrorPct) {
      console.log(
        `[ABORT] Error rate ${summary.errorPct.toFixed(1)}% reached safety threshold (${args.abortErrorPct}%). Stopping before higher stages to protect server stability.\n`
      );
      break;
    }

    if (i < args.stages.length - 1 && args.cooldownSec > 0) {
      await new Promise((r) => setTimeout(r, args.cooldownSec * 1000));
    }
  }

  console.log('=== SUMMARY ===');
  for (const r of results) {
    console.log(
      `Concurrency ${String(r.concurrency).padStart(3)}: ${r.rps.toFixed(1).padStart(7)} req/s | err=${r.errorPct.toFixed(2).padStart(6)}% | p50=${fmtMs(r.p50).padStart(8)} | p95=${fmtMs(r.p95).padStart(8)} | p99=${fmtMs(r.p99).padStart(8)}`
    );
  }
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
