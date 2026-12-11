import { useState, useEffect, useCallback } from 'react';
import { usePreferences } from '../lib/PreferencesContext';
import { translateTextToTelugu } from '../lib/translationLookup';
import {
  translateDynamicText,
  type SupportedLanguage,
  type TranslationScope,
} from '../lib/translationService';

export interface UseDynamicTranslationOptions {
  sourceLanguage?: SupportedLanguage;
  scope?: TranslationScope;
  containsPatientData?: boolean;
  enabled?: boolean;
}

export interface UseDynamicTranslationState {
  displayText: string;
  translatedText: string;
  originalText: string;
  isTranslated: boolean;
  isLoading: boolean;
  error: string | null;
  showOriginal: boolean;
  setShowOriginal: (value: boolean) => void;
  toggleShowOriginal: () => void;
}

export function useDynamicTranslation(
  text?: string | null,
  options: UseDynamicTranslationOptions = {}
): UseDynamicTranslationState {
  const { language } = usePreferences();
  const sourceLanguage = options.sourceLanguage ?? 'en';
  const enabled = options.enabled ?? true;
  const scope: TranslationScope =
    options.scope ?? (options.containsPatientData ? 'patient' : 'public');
  const rawText = text || '';

  const [translatedText, setTranslatedText] = useState<string>(rawText);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isMachineTranslated, setIsMachineTranslated] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState<boolean>(false);

  useEffect(() => {
    setShowOriginal(false);
    setError(null);

    if (!enabled || !rawText.trim() || language === sourceLanguage) {
      setTranslatedText(rawText);
      setIsMachineTranslated(false);
      setIsLoading(false);
      return;
    }

    // 1. Try local static dictionary lookup first (zero API cost)
    if (sourceLanguage === 'en' && language === 'te') {
      const staticMatch = translateTextToTelugu(rawText);
      if (staticMatch && staticMatch.trim() !== rawText.trim()) {
        setTranslatedText(staticMatch);
        setIsMachineTranslated(false);
        setIsLoading(false);
        return;
      }
    }

    // 2. Skip network calls when unauthenticated (public dictionary handles static content)
    const hasToken =
      typeof localStorage !== 'undefined' && Boolean(localStorage.getItem('mediquee_token'));
    if (!hasToken) {
      setTranslatedText(rawText);
      setIsMachineTranslated(false);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    translateDynamicText(rawText, {
      sourceLanguage,
      targetLanguage: language,
      scope,
      containsPatientData: options.containsPatientData,
    }).then((res) => {
      if (cancelled) return;
      setIsLoading(false);
      if (res.error) {
        setError(res.error);
        setTranslatedText(rawText);
        setIsMachineTranslated(false);
      } else {
        setTranslatedText(res.translatedText);
        setIsMachineTranslated(res.isMachineTranslated);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [rawText, language, sourceLanguage, scope, options.containsPatientData, enabled]);

  const toggleShowOriginal = useCallback(() => {
    setShowOriginal((prev) => !prev);
  }, []);

  const hasTranslatedVersion =
    language !== sourceLanguage &&
    translatedText.trim().length > 0 &&
    translatedText.trim() !== rawText.trim();

  const displayText = showOriginal || !hasTranslatedVersion ? rawText : translatedText;

  return {
    displayText,
    translatedText,
    originalText: rawText,
    isTranslated: isMachineTranslated && hasTranslatedVersion && !showOriginal,
    isLoading,
    error,
    showOriginal,
    setShowOriginal,
    toggleShowOriginal,
  };
}
