export type SupportedLanguage = 'en' | 'te';

export type TranslationScope = 'public' | 'patient';

export interface TranslateSingleRequest {
  text: string;
  sourceLanguage: SupportedLanguage;
  targetLanguage: SupportedLanguage;
  scope?: TranslationScope;
  containsPatientData?: boolean;
}

export interface TranslateBatchRequest {
  texts: string[];
  sourceLanguage: SupportedLanguage;
  targetLanguage: SupportedLanguage;
  scope?: TranslationScope;
  containsPatientData?: boolean;
}

export interface TranslatedItemResult {
  originalText: string;
  translatedText: string;
  cached: boolean;
}

export interface TranslateResponsePayload {
  translatedText?: string;
  translations?: TranslatedItemResult[];
  sourceLanguage: SupportedLanguage;
  targetLanguage: SupportedLanguage;
  cached: boolean;
  isMachineTranslated: boolean;
  medicallyVerified: false;
}

export type TranslationFetch = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  }
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<any>;
  text?: () => Promise<string>;
}>;
