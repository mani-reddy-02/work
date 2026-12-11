import React from 'react';
import { Languages, Loader2 } from 'lucide-react';
import { useDynamicTranslation, type UseDynamicTranslationOptions } from '../hooks/useDynamicTranslation';
import { usePreferences } from '../lib/PreferencesContext';
import { cn } from '../lib/utils';

export interface TranslatableTextProps extends UseDynamicTranslationOptions {
  text?: string | null;
  className?: string;
  as?: 'p' | 'span' | 'div';
  showNotice?: boolean;
}

export const TranslatableText: React.FC<TranslatableTextProps> = ({
  text,
  className,
  as: Component = 'span',
  showNotice = true,
  ...options
}) => {
  const { language } = usePreferences();
  const {
    displayText,
    originalText,
    translatedText,
    isLoading,
    error,
    showOriginal,
    toggleShowOriginal,
  } = useDynamicTranslation(text, options);

  if (!text) return null;

  const hasDistinctTranslation =
    language !== (options.sourceLanguage ?? 'en') &&
    translatedText.trim() !== originalText.trim();

  return (
    <Component className={cn('inline-block', className)} data-no-translate="true">
      <span>{displayText}</span>
      {isLoading && (
        <span className="ml-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>{language === 'te' ? 'అనువదిస్తోంది...' : 'Translating...'}</span>
        </span>
      )}
      {!isLoading && hasDistinctTranslation && showNotice && (
        <span className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
            <Languages className="w-3 h-3 text-blue-600" />
            <span>
              {showOriginal
                ? (language === 'te' ? 'అసలు ఇంగ్లీష్' : 'Original English')
                : (language === 'te' ? 'యాంత్రిక అనువాదం' : 'Auto-translated')}
            </span>
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleShowOriginal();
            }}
            className="font-bold text-blue-600 hover:underline cursor-pointer"
          >
            {showOriginal
              ? (language === 'te' ? 'అనువాదం చూడండి' : 'View translation')
              : (language === 'te' ? 'అసలు చూడండి' : 'View original')}
          </button>
        </span>
      )}
      {!isLoading && error && language !== (options.sourceLanguage ?? 'en') && (
        <span className="sr-only" role="status">
          {error}
        </span>
      )}
    </Component>
  );
};

export default TranslatableText;
