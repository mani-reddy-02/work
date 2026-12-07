import assert from 'node:assert';
import express from 'express';
import http from 'node:http';
import {
  cachePublicResponse,
  clearAllResponseCaches,
  invalidateCachePrefixes,
  withSingleflightCache,
} from '../utils/responseCache';

async function runTests() {
  clearAllResponseCaches();

  // 1. withSingleflightCache coalesces 50 concurrent misses to 1 loader invocation
  let loaderCalls = 0;
  const results = await Promise.all(
    Array.from({ length: 50 }, () =>
      withSingleflightCache('test:singleflight', 5000, async () => {
        loaderCalls += 1;
        await new Promise((r) => setTimeout(r, 25));
        return { ok: true, n: loaderCalls };
      })
    )
  );
  assert.strictEqual(loaderCalls, 1, 'Expected 50 concurrent misses to execute loader exactly once');
  assert.strictEqual(results.filter((r) => r.cacheState === 'MISS').length, 1);
  assert.strictEqual(results.filter((r) => r.cacheState === 'COALESCED').length, 49);

  // Subsequent call should be a cache HIT without invoking loader
  const hitRes = await withSingleflightCache('test:singleflight', 5000, async () => {
    loaderCalls += 1;
    return { ok: true, n: loaderCalls };
  });
  assert.strictEqual(hitRes.cacheState, 'HIT');
  assert.strictEqual(loaderCalls, 1);

  // 2. Express middleware coalesces concurrent GETs, serves HITs, skips errors, and invalidates on prefix
  const app = express();
  let dbHits = 0;
  let shouldFail = false;

  app.get('/catalog', cachePublicResponse({ prefix: 'public:catalog', ttlMs: 10_000 }), (_req, res) => {
    setTimeout(() => {
      dbHits += 1;
      if (shouldFail) {
        return res.status(500).json({ success: false });
      }
      return res.json({ success: true, dbHits });
    }, 20);
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Fire 100 concurrent cold requests -> only 1 controller execution
    const burst1 = await Promise.all(
      Array.from({ length: 100 }, async () => {
        const res = await fetch(`${baseUrl}/catalog`);
        return { status: res.status, xCache: res.headers.get('x-cache'), body: await res.json() };
      })
    );
    assert.strictEqual(dbHits, 1, 'Expected 100 concurrent HTTP requests to hit controller once');
    assert.ok(burst1.every((r) => r.status === 200 && r.body.dbHits === 1));
    assert.strictEqual(burst1.filter((r) => r.xCache === 'MISS').length, 1);
    assert.strictEqual(
      burst1.filter((r) => r.xCache === 'COALESCED' || r.xCache === 'HIT').length,
      99
    );

    // Follow-up request must be HIT
    const hitHttp = await fetch(`${baseUrl}/catalog`);
    assert.strictEqual(hitHttp.headers.get('x-cache'), 'HIT');
    assert.strictEqual(dbHits, 1);

    // Invalidate prefix -> next failure must NOT be cached
    invalidateCachePrefixes('public:catalog');
    shouldFail = true;
    const errRes = await fetch(`${baseUrl}/catalog`);
    assert.strictEqual(errRes.status, 500);
    assert.strictEqual(dbHits, 2);

    shouldFail = false;
    const recoveryRes = await fetch(`${baseUrl}/catalog`);
    assert.strictEqual(recoveryRes.status, 200);
    assert.strictEqual(dbHits, 3);

    console.log('✅ All responseCache unit & singleflight concurrency tests passed!');
  } finally {
    await new Promise<void>((resolve) => (server as http.Server).close(() => resolve()));
    clearAllResponseCaches();
  }
}

runTests().catch((err) => {
  console.error('❌ responseCache test failed:', err);
  process.exit(1);
});
