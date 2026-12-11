import crypto from 'crypto';
import { env } from '../../config/env';
import { invalidateCachePrefixes, withSingleflightCache } from '../../utils/responseCache';
import type {
  SupportedLanguage,
  TranslateResponsePayload,
  TranslatedItemResult,
  TranslationFetch,
  TranslationScope,
} from './translation.types';

export const GOOGLE_TRANSLATE_V2_ENDPOINT = 'https://translation.googleapis.com/language/translate/v2';

export class TranslationServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = 'TranslationServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface TranslationServiceOptions {
  apiKey?: string;
  timeoutMs?: number;
  cacheTtlMs?: number;
  maxLength?: number;
  fetcher?: TranslationFetch;
}

const NON_TRANSLATABLE_TOKEN_REGEX =
  /^(https?:\/\/\S+|mailto:\S+|tel:\S+|\/[a-z0-9/_.-]+|[^\s@]+@[^\s@]+\.[^\s@]+|(MQ|LB|HN|OP)-[A-Z0-9-]+|[0-9a-f]{8}-[0-9a-f]{4}-[\da-f-]+)$/i;

/**
 * Checks whether an input has no translatable natural-language letters
 * (or is already purely numeric / code / URL / email).
 */
export function isPassThroughText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (NON_TRANSLATABLE_TOKEN_REGEX.test(trimmed)) return true;
  const hasLatin = /[A-Za-z]/.test(trimmed);
  const hasTelugu = /[\u0C00-\u0C7F]/.test(trimmed);
  return !hasLatin && !hasTelugu;
}

function buildCacheKey(
  text: string,
  sourceLanguage: SupportedLanguage,
  targetLanguage: SupportedLanguage
): string {
  const normalized = text.trim().replace(/\s+/g, ' ');
  const digest = crypto
    .createHash('sha256')
    .update(`${sourceLanguage}:${targetLanguage}:${normalized}`)
    .digest('hex');
  return `translation:${sourceLanguage}:${targetLanguage}:${digest}`;
}

function mapGoogleError(status: number, body: any): TranslationServiceError {
  const googleError = body?.error;
  const message = typeof googleError?.message === 'string' ? googleError.message : '';
  const reasons: string[] = Array.isArray(googleError?.errors)
    ? googleError.errors.map((e: any) => String(e?.reason || '').toLowerCase())
    : [];

  const isQuotaOrBilling =
    status === 429 ||
    reasons.some((r) =>
      ['dailylimitexceeded', 'userratelimitexceeded', 'ratelimitexceeded', 'quotaexceeded', 'billingnotenabled'].includes(r)
    ) ||
    /quota|rate limit|billing|resource_exhausted/i.test(message);

  if (isQuotaOrBilling) {
    return new TranslationServiceError(
      'Translation quota temporarily exceeded. Showing original text instead.',
      429,
      'TRANSLATION_QUOTA_EXCEEDED'
    );
  }

  if (status === 401 || status === 403) {
    return new TranslationServiceError(
      'Translation service credentials rejected by provider.',
      503,
      'TRANSLATION_AUTH_ERROR'
    );
  }

  if (status === 400) {
    return new TranslationServiceError(
      'Translation request rejected by provider due to invalid input.',
      400,
      'TRANSLATION_BAD_REQUEST'
    );
  }

  return new TranslationServiceError(
    'Translation provider is temporarily unavailable. Please try again.',
    502,
    'TRANSLATION_PROVIDER_ERROR'
  );
}

export class TranslationService {
  private readonly apiKeyOverride?: string;
  private readonly timeoutMs: number;
  private readonly cacheTtlMs: number;
  private readonly maxLength: number;
  private readonly fetcher: TranslationFetch;

  constructor(options: TranslationServiceOptions = {}) {
    this.apiKeyOverride = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? env.TRANSLATION_TIMEOUT_MS ?? 8000;
    this.cacheTtlMs = options.cacheTtlMs ?? env.TRANSLATION_CACHE_TTL_MS ?? 86400000;
    this.maxLength = options.maxLength ?? env.TRANSLATION_MAX_LENGTH ?? 2000;
    this.fetcher =
      options.fetcher ??
      ((input, init) => (globalThis.fetch as any)(input, init));
  }

  private getApiKey(): string {
    const key =
      this.apiKeyOverride !== undefined
        ? this.apiKeyOverride
        : process.env.GOOGLE_CLOUD_TRANSLATE_API_KEY || env.GOOGLE_CLOUD_TRANSLATE_API_KEY || '';
    return key.trim();
  }

  private async callGoogleTranslateApi(
    texts: string[],
    sourceLanguage: SupportedLanguage,
    targetLanguage: SupportedLanguage
  ): Promise<string[]> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new TranslationServiceError(
        'Translation service is not configured. Please set GOOGLE_CLOUD_TRANSLATE_API_KEY on the backend.',
        503,
        'TRANSLATION_NOT_CONFIGURED'
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetcher(GOOGLE_TRANSLATE_V2_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-Goog-Api-Key': apiKey,
        },
        body: JSON.stringify({
          q: texts,
          source: sourceLanguage,
          target: targetLanguage,
          format: 'text',
          model: 'nmt',
        }),
        signal: controller.signal,
      });

      let payload: any = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        throw mapGoogleError(response.status, payload);
      }

      const translations = payload?.data?.translations;
      if (!Array.isArray(translations) || translations.length !== texts.length) {
        throw new TranslationServiceError(
          'Unexpected response format from translation provider.',
          502,
          'TRANSLATION_PROVIDER_ERROR'
        );
      }

      return translations.map((entry: any, idx: number) =>
        typeof entry?.translatedText === 'string' && entry.translatedText.length > 0
          ? entry.translatedText
          : texts[idx]
      );
    } catch (err: any) {
      if (err instanceof TranslationServiceError) {
        throw err;
      }
      if (err?.name === 'AbortError' || /abort|timeout/i.test(String(err?.message || ''))) {
        throw new TranslationServiceError(
          'Translation request timed out. Please try again.',
          504,
          'TRANSLATION_TIMEOUT'
        );
      }
      throw new TranslationServiceError(
        'Unable to reach Google Cloud Translation service.',
        502,
        'TRANSLATION_PROVIDER_ERROR'
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async translateBatch(params: {
    texts: string[];
    sourceLanguage: SupportedLanguage;
    targetLanguage: SupportedLanguage;
    scope?: TranslationScope;
    containsPatientData?: boolean;
  }): Promise<TranslatedItemResult[]> {
    const { texts, sourceLanguage, targetLanguage, scope = 'public', containsPatientData = false } = params;

    if (!Array.isArray(texts) || texts.length === 0) {
      throw new TranslationServiceError('texts array cannot be empty.', 400, 'VALIDATION_ERROR');
    }

    for (const item of texts) {
      const trimmed = item.trim();
      if (!trimmed) {
        throw new TranslationServiceError('Text to translate cannot be empty.', 400, 'VALIDATION_ERROR');
      }
      if (trimmed.length > this.maxLength) {
        throw new TranslationServiceError(
          `Text exceeds maximum allowed length of ${this.maxLength} characters.`,
          400,
          'PAYLOAD_TOO_LARGE'
        );
      }
    }

    // Same-language or non-translatable tokens short-circuit without billing/API call
    if (sourceLanguage === targetLanguage) {
      return texts.map((originalText) => ({
        originalText,
        translatedText: originalText,
        cached: false,
      }));
    }

    const allowSharedCache = scope !== 'patient' && !containsPatientData;
    const results: Array<TranslatedItemResult | null> = new Array(texts.length).fill(null);

    // Track unique uncached strings to minimize Google API calls and cost
    const uncachedOrder: string[] = [];
    const uncachedIndicesByNorm = new Map<string, number[]>();

    for (let i = 0; i < texts.length; i++) {
      const originalText = texts[i];
      if (isPassThroughText(originalText)) {
        results[i] = {
          originalText,
          translatedText: originalText,
          cached: false,
        };
        continue;
      }

      const norm = originalText.trim();
      if (allowSharedCache) {
        // Check cache first via zero-cost probe if present, otherwise queue for shared batch/singleflight
        const existingIndices = uncachedIndicesByNorm.get(norm);
        if (existingIndices) {
          existingIndices.push(i);
        } else {
          uncachedOrder.push(norm);
          uncachedIndicesByNorm.set(norm, [i]);
        }
      } else {
        const existingIndices = uncachedIndicesByNorm.get(norm);
        if (existingIndices) {
          existingIndices.push(i);
        } else {
          uncachedOrder.push(norm);
          uncachedIndicesByNorm.set(norm, [i]);
        }
      }
    }

    if (uncachedOrder.length === 0) {
      return results as TranslatedItemResult[];
    }

    if (!allowSharedCache) {
      // Patient-specific sensitive text MUST NOT touch shared cache
      const apiTranslations = await this.callGoogleTranslateApi(uncachedOrder, sourceLanguage, targetLanguage);
      uncachedOrder.forEach((norm, uIdx) => {
        const translatedText = apiTranslations[uIdx] ?? norm;
        const targetIndices = uncachedIndicesByNorm.get(norm) || [];
        for (const idx of targetIndices) {
          results[idx] = {
            originalText: texts[idx],
            translatedText,
            cached: false,
          };
        }
      });
      return results as TranslatedItemResult[];
    }

    // For cacheable public/shared text:
    // Use singleflight cache per unique string when size === 1;
    // for multi-item batches, resolve cached entries first, then batch-fetch only cache misses!
    if (uncachedOrder.length === 1) {
      const norm = uncachedOrder[0];
      const key = buildCacheKey(norm, sourceLanguage, targetLanguage);
      const { data: translatedText, cacheState } = await withSingleflightCache<string>(
        key,
        this.cacheTtlMs,
        async () => {
          const [translated] = await this.callGoogleTranslateApi([norm], sourceLanguage, targetLanguage);
          return translated;
        }
      );

      for (const idx of uncachedIndicesByNorm.get(norm) || []) {
        results[idx] = {
          originalText: texts[idx],
          translatedText,
          cached: cacheState === 'HIT' || cacheState === 'COALESCED',
        };
      }
      return results as TranslatedItemResult[];
    }

    // Multi-item public batch: check singleflight cache entries non-destructively via a batch loader
    const misses: string[] = [];
    let batchGoogleResultMap: Map<string, string> | null = null;
    let sharedBatchPromise: Promise<Map<string, string>> | null = null;

    const getBatchTranslations = (): Promise<Map<string, string>> => {
      if (!sharedBatchPromise) {
        sharedBatchPromise = (async () => {
          const uniqueMisses = Array.from(new Set(misses));
          if (uniqueMisses.length === 0) return new Map<string, string>();
          const apiOut = await this.callGoogleTranslateApi(uniqueMisses, sourceLanguage, targetLanguage);
          const map = new Map<string, string>();
          uniqueMisses.forEach((src, i) => {
            map.set(src, apiOut[i] ?? src);
          });
          return map;
        })();
      }
      return sharedBatchPromise;
    };

    // First identify cache hits without calling upstream, collecting misses
    const pendingResolvers = uncachedOrder.map((norm) => {
      const key = buildCacheKey(norm, sourceLanguage, targetLanguage);
      let wasMiss = false;
      return withSingleflightCache<string>(key, this.cacheTtlMs, async () => {
        wasMiss = true;
        misses.push(norm);
        // Yield a microtask so synchronous misses across the batch accumulate before firing 1 HTTP call
        await Promise.resolve();
        batchGoogleResultMap = await getBatchTranslations();
        return batchGoogleResultMap.get(norm) ?? norm;
      }).then(({ data, cacheState }) => ({
        norm,
        translatedText: data,
        cached: !wasMiss && (cacheState === 'HIT' || cacheState === 'COALESCED'),
      }));
    });

    const settled = await Promise.all(pendingResolvers);
    for (const entry of settled) {
      for (const idx of uncachedIndicesByNorm.get(entry.norm) || []) {
        results[idx] = {
          originalText: texts[idx],
          translatedText: entry.translatedText,
          cached: entry.cached,
        };
      }
    }

    return results as TranslatedItemResult[];
  }

  async translate(params: {
    text?: string;
    texts?: string[];
    sourceLanguage: SupportedLanguage;
    targetLanguage: SupportedLanguage;
    scope?: TranslationScope;
    containsPatientData?: boolean;
  }): Promise<TranslateResponsePayload> {
    const { text, texts, sourceLanguage, targetLanguage, scope, containsPatientData } = params;

    if (typeof text === 'string' && !Array.isArray(texts)) {
      const [item] = await this.translateBatch({
        texts: [text],
        sourceLanguage,
        targetLanguage,
        scope,
        containsPatientData,
      });

      return {
        translatedText: item.translatedText,
        sourceLanguage,
        targetLanguage,
        cached: item.cached,
        isMachineTranslated: sourceLanguage !== targetLanguage && item.translatedText !== text,
        medicallyVerified: false,
      };
    }

    const inputList = Array.isArray(texts) ? texts : [String(text || '')];
    const items = await this.translateBatch({
      texts: inputList,
      sourceLanguage,
      targetLanguage,
      scope,
      containsPatientData,
    });

    return {
      ...(typeof text === 'string' && items[0] ? { translatedText: items[0].translatedText } : {}),
      translations: items,
      sourceLanguage,
      targetLanguage,
      cached: items.every((i) => i.cached),
      isMachineTranslated:
        sourceLanguage !== targetLanguage && items.some((i) => i.translatedText !== i.originalText),
      medicallyVerified: false,
    };
  }
}

export function clearTranslationCache(): number {
  return invalidateCachePrefixes('translation:');
}

export const defaultTranslationService = new TranslationService();
