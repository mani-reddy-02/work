import type { NextFunction, Request, RequestHandler, Response } from 'express';

export interface CachedHttpPayload {
  statusCode: number;
  body: string;
  expiresAt: number;
}

interface InternalValueEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 1000;

const httpCache = new Map<string, CachedHttpPayload>();
const httpInFlight = new Map<string, Promise<{ statusCode: number; body: string } | null>>();

const valueCache = new Map<string, InternalValueEntry<unknown>>();
const valueInFlight = new Map<string, Promise<unknown>>();

function touchLru<K, V>(map: Map<K, V>, key: K, val: V, maxEntries: number): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, val);
  while (map.size > maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

/**
 * Removes cached HTTP and value entries whose key starts with any given prefix.
 */
export function invalidateCachePrefixes(...prefixes: string[]): number {
  if (prefixes.length === 0) return 0;
  let removed = 0;

  for (const key of Array.from(httpCache.keys())) {
    if (prefixes.some((p) => key.startsWith(p))) {
      httpCache.delete(key);
      removed += 1;
    }
  }

  for (const key of Array.from(valueCache.keys())) {
    if (prefixes.some((p) => key.startsWith(p))) {
      valueCache.delete(key);
      removed += 1;
    }
  }

  return removed;
}

/**
 * Clears all in-memory response and value cache entries (used mainly in tests).
 */
export function clearAllResponseCaches(): void {
  httpCache.clear();
  httpInFlight.clear();
  valueCache.clear();
  valueInFlight.clear();
}

/**
 * Returns live cache size stats for diagnostics.
 */
export function getResponseCacheStats() {
  return {
    httpEntries: httpCache.size,
    httpInFlight: httpInFlight.size,
    valueEntries: valueCache.size,
    valueInFlight: valueInFlight.size,
  };
}

/**
 * Coalesces concurrent calls for an async computation and caches successful results for ttlMs.
 */
export async function withSingleflightCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<{ data: T; cacheState: 'HIT' | 'COALESCED' | 'MISS' }> {
  const now = Date.now();
  const cached = valueCache.get(key) as InternalValueEntry<T> | undefined;
  if (cached && cached.expiresAt > now) {
    touchLru(valueCache, key, cached, MAX_CACHE_ENTRIES);
    return { data: cached.value, cacheState: 'HIT' };
  }
  if (cached) {
    valueCache.delete(key);
  }

  const pending = valueInFlight.get(key) as Promise<T> | undefined;
  if (pending) {
    const data = await pending;
    return { data, cacheState: 'COALESCED' };
  }

  const promise = loader()
    .then((result) => {
      touchLru(valueCache, key, { value: result, expiresAt: Date.now() + ttlMs }, MAX_CACHE_ENTRIES);
      return result;
    })
    .finally(() => {
      valueInFlight.delete(key);
    });

  valueInFlight.set(key, promise);
  const data = await promise;
  return { data, cacheState: 'MISS' };
}

export interface CachePublicOptions {
  /** Key prefix used for targeted invalidation (e.g. 'public:hospitals'). */
  prefix: string;
  /** Time-to-live in milliseconds for 200 JSON responses. Defaults to 30000ms. */
  ttlMs?: number;
  /** Bypass cache when an Authorization header is present (for tenant-scoped requests). */
  skipIfAuthorized?: boolean;
}

/**
 * Express middleware providing bounded short-TTL caching + singleflight request coalescing
 * for public catalog GET endpoints. Prevents cache stampedes and DB pool exhaustion under spike load.
 */
export function cachePublicResponse(options: CachePublicOptions): RequestHandler {
  const ttlMs = Math.max(1000, options.ttlMs ?? 30_000);
  const ttlSec = Math.max(1, Math.floor(ttlMs / 1000));
  const skipIfAuthorized = options.skipIfAuthorized ?? false;

  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET') {
      return next();
    }
    if (skipIfAuthorized && req.headers.authorization) {
      return next();
    }

    const cacheKey = `${options.prefix}:${req.originalUrl || req.url}`;
    const now = Date.now();

    const cached = httpCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      touchLru(httpCache, cacheKey, cached, MAX_CACHE_ENTRIES);
      res.setHeader('Cache-Control', `public, max-age=${ttlSec}, stale-while-revalidate=${ttlSec * 2}`);
      res.setHeader('X-Cache', 'HIT');
      res.status(cached.statusCode).type('application/json').send(cached.body);
      return;
    }
    if (cached) {
      httpCache.delete(cacheKey);
    }

    // Coalesce concurrent cache misses onto the single active DB query
    const activePromise = httpInFlight.get(cacheKey);
    if (activePromise) {
      try {
        const result = await activePromise;
        if (result) {
          if (result.statusCode === 200) {
            res.setHeader('Cache-Control', `public, max-age=${ttlSec}, stale-while-revalidate=${ttlSec * 2}`);
          }
          res.setHeader('X-Cache', 'COALESCED');
          res.status(result.statusCode).type('application/json').send(result.body);
          return;
        }
      } catch {
        // Fall through to handler if coalesced request errored unexpectedly
      }
      return next();
    }

    let resolveInFlight!: (val: { statusCode: number; body: string } | null) => void;
    const inFlightPromise = new Promise<{ statusCode: number; body: string } | null>((resolve) => {
      resolveInFlight = resolve;
    });
    httpInFlight.set(cacheKey, inFlightPromise);

    let settled = false;
    const settle = (payload: { statusCode: number; body: string } | null) => {
      if (settled) return;
      settled = true;
      httpInFlight.delete(cacheKey);
      resolveInFlight(payload);
    };

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      const statusCode = res.statusCode || 200;
      const serialized = JSON.stringify(body);

      if (statusCode === 200) {
        touchLru(
          httpCache,
          cacheKey,
          { statusCode: 200, body: serialized, expiresAt: Date.now() + ttlMs },
          MAX_CACHE_ENTRIES
        );
        if (!res.headersSent) {
          res.setHeader('Cache-Control', `public, max-age=${ttlSec}, stale-while-revalidate=${ttlSec * 2}`);
          res.setHeader('X-Cache', 'MISS');
        }
      }

      settle({ statusCode, body: serialized });
      return originalJson(body);
    }) as typeof res.json;

    res.once('finish', () => settle(null));
    res.once('close', () => settle(null));

    return next();
  };
}

/**
 * Middleware that invalidates specified public cache prefixes after successful mutations.
 */
export function invalidateCatalogOnMutation(...prefixes: string[]): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next();
    }

    res.once('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        invalidateCachePrefixes(...prefixes);
      }
    });

    return next();
  };
}
