import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import i18n from './i18n';
import { profileApi } from './profileApi';

export type Language = 'en' | 'te';
export type FontSize = 'small' | 'medium' | 'large';

interface Preferences {
  language: Language;
  fontSize: FontSize;
}

interface PreferencesContextType extends Preferences {
  setLanguage: (lang: Language) => void;
  setFontSize: (size: FontSize) => void;
  isSyncingLanguage: boolean;
}

const defaultPreferences: Preferences = {
  language: 'en',
  fontSize: 'medium',
};

const LANGUAGE_SYNC_EVENT = 'mediquee:sync-language';

export function syncPreferredLanguageFromUser(preferredLanguage?: string | null): void {
  if (preferredLanguage !== 'en' && preferredLanguage !== 'te') return;
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(LANGUAGE_SYNC_EVENT, { detail: { language: preferredLanguage } })
  );
}

const PreferencesContext = createContext<PreferencesContextType | undefined>(undefined);

export const PreferencesProvider = ({ children }: { children: ReactNode }) => {
  const [preferences, setPreferencesState] = useState<Preferences>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('mediquee_preferences') : null;
    if (!saved) return defaultPreferences;
    try {
      const parsed = JSON.parse(saved);
      return {
        language: parsed.language === 'te' ? 'te' : 'en',
        fontSize:
          parsed.fontSize === 'small' || parsed.fontSize === 'large'
            ? parsed.fontSize
            : 'medium',
      };
    } catch {
      return defaultPreferences;
    }
  });
  const [isSyncingLanguage, setIsSyncingLanguage] = useState(false);

  useEffect(() => {
    localStorage.setItem('mediquee_preferences', JSON.stringify(preferences));
    localStorage.setItem('i18nextLng', preferences.language);

    const html = document.documentElement;
    html.lang = preferences.language;
    html.classList.remove('font-sans', 'font-serif', 'font-default');
    if (preferences.fontSize === 'small') {
      html.style.fontSize = '14px';
    } else if (preferences.fontSize === 'large') {
      html.style.fontSize = '18px';
    } else {
      html.style.fontSize = '16px';
    }

    if (i18n.language !== preferences.language) {
      void i18n.changeLanguage(preferences.language);
    }
  }, [preferences]);

  useEffect(() => {
    const handleSyncLanguage = (event: Event) => {
      const nextLang = (event as CustomEvent<{ language?: Language }>)?.detail?.language;
      if (nextLang !== 'en' && nextLang !== 'te') return;
      setPreferencesState((prev) =>
        prev.language === nextLang ? prev : { ...prev, language: nextLang }
      );
    };

    window.addEventListener(LANGUAGE_SYNC_EVENT, handleSyncLanguage);
    return () => {
      window.removeEventListener(LANGUAGE_SYNC_EVENT, handleSyncLanguage);
    };
  }, []);

  const setLanguage = (language: Language) => {
    setPreferencesState((prev) => ({ ...prev, language }));

    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('mediquee_token') : null;
    if (token) {
      setIsSyncingLanguage(true);
      void profileApi
        .updateProfile({ preferredLanguage: language })
        .catch(() => ({ success: false }))
        .finally(() => {
          setIsSyncingLanguage(false);
        });
    }
  };

  const setFontSize = (fontSize: FontSize) =>
    setPreferencesState((prev) => ({ ...prev, fontSize }));

  return (
    <PreferencesContext.Provider value={{ ...preferences, setLanguage, setFontSize, isSyncingLanguage }}>
      {children}
    </PreferencesContext.Provider>
  );
};

export const usePreferences = () => {
  const context = useContext(PreferencesContext);
  if (context === undefined) {
    throw new Error('usePreferences must be used within a PreferencesProvider');
  }
  return context;
};
