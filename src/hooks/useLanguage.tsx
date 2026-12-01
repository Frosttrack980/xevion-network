import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { translations, languages, type LangCode, type Translations } from '@/lib/i18n';

const STORAGE_KEY = 'aurevix_lang';

type LanguageContextValue = {
  lang: LangCode;
  t: Translations;
  setLang: (code: LangCode) => void;
  rtl: boolean;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LangCode>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && translations[saved as LangCode]) return saved as LangCode;
    // Auto-detect from browser/Telegram locale
    const browserLang = navigator.language.split('-')[0];
    if (translations[browserLang as LangCode]) return browserLang as LangCode;
    return 'en';
  });

  const setLang = useCallback((code: LangCode) => {
    setLangState(code);
    localStorage.setItem(STORAGE_KEY, code);
  }, []);

  const rtl = languages.find((l) => l.code === lang)?.rtl ?? false;

  useEffect(() => {
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang, rtl]);

  return (
    <LanguageContext.Provider value={{ lang, t: translations[lang], setLang, rtl }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
