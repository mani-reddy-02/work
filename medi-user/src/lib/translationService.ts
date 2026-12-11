import { API_BASE_URL } from './apiConfig';

export type SupportedLanguage = 'en' | 'te';
export type TranslationScope = 'public' | 'patient';

export interface DynamicTranslateOptions {
  sourceLanguage?: SupportedLanguage;
  targetLanguage: SupportedLanguage;
  scope?: TranslationScope;
  containsPatientData?: boolean;
}

export interface DynamicTranslateResult {
  originalText: string;
  translatedText: string;
  cached: boolean;
  isMachineTranslated: boolean;
  error?: string;
}

// Session-only in-memory cache (never persisted to localStorage to protect sensitive patient data)
const sessionCache = new Map<string, string>();
const inFlightMap = new Map<string, Promise<DynamicTranslateResult>>();

interface BatchQueueItem {
  text: string;
  resolve: (result: DynamicTranslateResult) => void;
}

const pendingBatches = new Map<string, { items: BatchQueueItem[]; timer: ReturnType<typeof setTimeout> | null }>();
const BATCH_WINDOW_MS = 20;
const MAX_BATCH_SIZE = 20;

export function clearSessionTranslationCache(): void {
  sessionCache.clear();
  inFlightMap.clear();
}

function buildKey(
  text: string,
  sourceLanguage: SupportedLanguage,
  targetLanguage: SupportedLanguage,
  scope: TranslationScope
): string {
  return `${scope}:${sourceLanguage}:${targetLanguage}:${text.trim()}`;
}

function hasTranslatableLetters(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/^(https?:\/\/\S+|mailto:\S+|tel:\S+|[^\s@]+@[^\s@]+\.[^\s@]+)$/i.test(trimmed)) {
    return false;
  }
  return /[A-Za-z\u0C00-\u0C7F]/.test(trimmed);
}

async function flushBatch(batchKey: string, sourceLanguage: SupportedLanguage, targetLanguage: SupportedLanguage, scope: TranslationScope) {
  const entry = pendingBatches.get(batchKey);
  if (!entry) return;
  pendingBatches.delete(batchKey);

  const items = entry.items;
  if (items.length === 0) return;

  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('mediquee_token') : null;
  if (!token) {
    for (const item of items) {
      item.resolve({
        originalText: item.text,
        translatedText: item.text,
        cached: false,
        isMachineTranslated: false,
      });
    }
    return;
  }

  // Deduplicate texts within the batch
  const uniqueTexts: string[] = [];
  const uniqueSet = new Set<string>();
  for (const item of items) {
    const trimmed = item.text.trim();
    if (!uniqueSet.has(trimmed)) {
      uniqueSet.add(trimmed);
      uniqueTexts.push(trimmed);
    }
  }

  try {
    const res = await fetch(`${API_BASE_URL}/translation/translate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        texts: uniqueTexts,
        sourceLanguage,
        targetLanguage,
        scope,
        containsPatientData: scope === 'patient',
      }),
    });

    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      const errMsg = json?.error?.message || `Translation failed (${res.status})`;
      for (const item of items) {
        item.resolve({
          originalText: item.text,
          translatedText: item.text,
          cached: false,
          isMachineTranslated: false,
          error: errMsg,
        });
      }
      return;
    }

    const returnedList: Array<{ originalText: string; translatedText: string; cached?: boolean }> =
      Array.isArray(json.data?.translations)
        ? json.data.translations
        : [{ originalText: uniqueTexts[0], translatedText: json.data?.translatedText || uniqueTexts[0], cached: json.data?.cached }];

    const translatedByTrimmed = new Map<string, string>();
    returnedList.forEach((row, idx) => {
      const key = (row.originalText || uniqueTexts[idx] || '').trim();
      const val = row.translatedText || key;
      translatedByTrimmed.set(key, val);
      sessionCache.set(buildKey(key, sourceLanguage, targetLanguage, scope), val);
    });

    for (const item of items) {
      const trimmed = item.text.trim();
      const translatedText = translatedByTrimmed.get(trimmed) || item.text;
      item.resolve({
        originalText: item.text,
        translatedText,
        cached: false,
        isMachineTranslated: translatedText !== item.text,
      });
    }
  } catch (err: any) {
    const errMsg = err?.message || 'Unable to translate dynamic content right now.';
    for (const item of items) {
      item.resolve({
        originalText: item.text,
        translatedText: item.text,
        cached: false,
        isMachineTranslated: false,
        error: errMsg,
      });
    }
  }
}

export async function translateDynamicText(
  text: string,
  options: DynamicTranslateOptions
): Promise<DynamicTranslateResult> {
  const {
    sourceLanguage = 'en',
    targetLanguage,
    scope = options.containsPatientData ? 'patient' : 'public',
  } = options;

  if (!text || !text.trim() || sourceLanguage === targetLanguage || !hasTranslatableLetters(text)) {
    return {
      originalText: text,
      translatedText: text,
      cached: false,
      isMachineTranslated: false,
    };
  }

  const trimmed = text.trim();
  const cacheKey = buildKey(trimmed, sourceLanguage, targetLanguage, scope);
  const cached = sessionCache.get(cacheKey);
  if (cached !== undefined) {
    return {
      originalText: text,
      translatedText: cached,
      cached: true,
      isMachineTranslated: cached !== text,
    };
  }

  const existingInFlight = inFlightMap.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const promise = new Promise<DynamicTranslateResult>((resolve) => {
    const batchKey = `${scope}:${sourceLanguage}:${targetLanguage}`;
    let batch = pendingBatches.get(batchKey);
    if (!batch) {
      batch = { items: [], timer: null };
      pendingBatches.set(batchKey, batch);
    }

    batch.items.push({ text, resolve });

    if (batch.items.length >= MAX_BATCH_SIZE) {
      if (batch.timer) clearTimeout(batch.timer);
      void flushBatch(batchKey, sourceLanguage, targetLanguage, scope);
    } else if (!batch.timer) {
      batch.timer = setTimeout(() => {
        void flushBatch(batchKey, sourceLanguage, targetLanguage, scope);
      }, BATCH_WINDOW_MS);
    }
  }).finally(() => {
    inFlightMap.delete(cacheKey);
  });

  inFlightMap.set(cacheKey, promise);
  return promise;
}
