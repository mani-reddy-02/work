import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { enToTe } from './translations';
import enLocale from '../locales/en.json';
import teLocale from '../locales/te.json';

function getInitialSavedLanguage(): 'en' | 'te' {
  if (typeof localStorage === 'undefined') return 'en';
  try {
    const saved = localStorage.getItem('mediquee_preferences');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed?.language === 'te') return 'te';
      if (parsed?.language === 'en') return 'en';
    }
    const i18nLng = localStorage.getItem('i18nextLng');
    if (i18nLng?.startsWith('te')) return 'te';
  } catch {
    // Ignore storage read errors
  }
  return 'en';
}

const resources = {
  en: {
    translation: enLocale,
  },
  te: {
    translation: {
      ...enToTe,
      ...teLocale,
    },
  },
};

const initialLanguage = getInitialSavedLanguage();

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    lng: initialLanguage,
    fallbackLng: 'en',
    supportedLngs: ['en', 'te'],

    // Keys match English UI copy directly, so disable nested key/namespace separators
    keySeparator: false,
    nsSeparator: false,

    interpolation: {
      escapeValue: false, // React handles XSS escaping
    },

    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: 'i18nextLng',
    },
  });

export default i18n;
