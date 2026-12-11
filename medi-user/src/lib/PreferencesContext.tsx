import React, { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import i18n from './i18n';

type Language = 'en' | 'te';
type FontSize = 'small' | 'medium' | 'large';

interface Preferences {
  language: Language;
  fontSize: FontSize;
}

interface PreferencesContextType extends Preferences {
  setLanguage: (lang: Language) => void;
  setFontSize: (size: FontSize) => void;
}

const defaultPreferences: Preferences = {
  language: 'en',
  fontSize: 'medium',
};

const PreferencesContext = createContext<PreferencesContextType | undefined>(undefined);

export const PreferencesProvider = ({ children }: { children: ReactNode }) => {
  const [preferences, setPreferencesState] = useState<Preferences>(() => {
    const saved = localStorage.getItem('mediquee_preferences');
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

  useEffect(() => {
    localStorage.setItem('mediquee_preferences', JSON.stringify(preferences));

    // Apply font size
    const html = document.documentElement;
    html.classList.remove('font-sans', 'font-serif', 'font-default');
    if (preferences.fontSize === 'small') {
      html.style.fontSize = '14px';
    } else if (preferences.fontSize === 'large') {
      html.style.fontSize = '18px';
    } else {
      html.style.fontSize = '16px';
    }

    // Sync language with i18next immediately
    if (i18n.language !== preferences.language) {
      void i18n.changeLanguage(preferences.language);
    }

  }, [preferences]);

  const setLanguage = (language: Language) => {
    setPreferencesState(prev => ({ ...prev, language }));
  };
  const setFontSize = (fontSize: FontSize) => setPreferencesState(prev => ({ ...prev, fontSize }));

  return (
    <PreferencesContext.Provider value={{ ...preferences, setLanguage, setFontSize }}>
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
