import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { translations, languages, resolveSupportedLang, type LangCode, type Translations } from '@/lib/i18n';

const STORAGE_KEY = 'aurevix_lang';

type LanguageContextValue = {
  lang: LangCode;
  t: Translations;
  setLang: (code: LangCode) => void;
  rtl: boolean;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function detectInitialLang(): LangCode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const resolvedSaved = resolveSupportedLang(saved);
    if (resolvedSaved) return resolvedSaved;
  } catch {
    // ignore storage errors
  }

  const tgLang =
    typeof window !== 'undefined'
      ? (window as unknown as { Telegram?: { WebApp?: { initDataUnsafe?: { user?: { language_code?: string } } } } })
          .Telegram?.WebApp?.initDataUnsafe?.user?.language_code
      : undefined;

  const candidates = [
    ...(typeof navigator !== 'undefined' && Array.isArray(navigator.languages) ? navigator.languages : []),
    typeof navigator !== 'undefined' ? navigator.language : undefined,
    tgLang,
  ];

  for (const candidate of candidates) {
    const resolved = resolveSupportedLang(candidate);
    if (resolved) return resolved;
  }

  return 'en';
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LangCode>(detectInitialLang);

  const setLang = useCallback((code: LangCode) => {
    setLangState(code);
    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // ignore storage errors
    }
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
