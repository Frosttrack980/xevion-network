import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';

const THEME_KEY = 'aurevix_theme';

export type ThemeMode = 'dark' | 'light' | 'system';

type ThemeContextValue = {
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  isDark: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getSystemDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(THEME_KEY) as ThemeMode | null;
    return saved || 'dark';
  });
  const [isDark, setIsDark] = useState(true);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    localStorage.setItem(THEME_KEY, m);
  }, []);

  useEffect(() => {
    const dark = mode === 'dark' || (mode === 'system' && getSystemDark());
    setIsDark(dark);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => setIsDark(getSystemDark());
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [mode]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.add('light');
      root.classList.remove('dark');
    }
    root.style.colorScheme = isDark ? 'dark' : 'light';

    const themeBg = isDark ? '#080B10' : '#F4F7FA';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', themeBg);

    const tg = window.Telegram?.WebApp;
    if (tg) {
      try { tg.setHeaderColor?.(themeBg); } catch { /* ignore */ }
      try { tg.setBackgroundColor?.(themeBg); } catch { /* ignore */ }
    }
  }, [isDark]);

  return (
    <ThemeContext.Provider value={{ mode, setMode, isDark }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
