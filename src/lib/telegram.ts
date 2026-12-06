// Telegram WebApp SDK loader and helpers

type TGUser = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
};

const TG_INIT_DATA_CACHE_KEY = 'aurevix_tg_init_data';
const TG_SDK_INIT_PARAMS_KEY = '__telegram__initParams';

export type TGWebApp = {
  initData: string;
  initDataUnsafe: {
    user?: TGUser;
    start_param?: string;
  };
  platform?: string;
  version?: string;
  ready: () => void;
  expand: () => void;
  close: () => void;
  MainButton: {
    text: string;
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
  };
  BackButton: {
    show: () => void;
    hide: () => void;
    onClick: (cb: () => void) => void;
  };
  HapticFeedback: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  colorScheme: 'light' | 'dark';
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink: (url: string) => void;
  openLink?: (url: string) => void;
  onEvent?: (eventType: string, callback: () => void) => void;
  offEvent?: (eventType: string, callback: () => void) => void;
  themeParams: Record<string, string>;
};

declare global {
  interface Window {
    Telegram?: {
      WebApp: TGWebApp;
    };
    TelegramWebviewProxy?: unknown;
  }
}

export function getTelegramWebApp(): TGWebApp | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

function getHashQueryParams(hash: string): URLSearchParams | null {
  if (!hash) return null;
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!trimmed) return null;
  const normalized = trimmed.startsWith('/?')
    ? trimmed.slice(2)
    : trimmed.startsWith('?')
      ? trimmed.slice(1)
      : trimmed;
  try {
    return new URLSearchParams(normalized);
  } catch {
    return null;
  }
}

export function parseTelegramInitDataFromHash(hash: string): string {
  return getHashQueryParams(hash)?.get('tgWebAppData')?.trim() ?? '';
}

export function parseTelegramPlatformFromHash(hash: string): string {
  const platform = getHashQueryParams(hash)?.get('tgWebAppPlatform')?.trim() ?? '';
  return platform && platform !== 'unknown' ? platform : '';
}

function readTelegramSessionInitParams(): { tgWebAppData?: string; tgWebAppPlatform?: string; tgWebAppStartParam?: string } | null {
  if (typeof window === 'undefined' || typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(TG_SDK_INIT_PARAMS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed as { tgWebAppData?: string; tgWebAppPlatform?: string; tgWebAppStartParam?: string }
      : null;
  } catch {
    return null;
  }
}

function cacheInitData(initData: string): void {
  if (!initData || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(TG_INIT_DATA_CACHE_KEY, initData);
  } catch {
    // Ignore storage quota or private mode restrictions.
  }
}

export function clearCachedInitData(): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(TG_INIT_DATA_CACHE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function parseTelegramUserFromInitData(initData: string): TGUser | null {
  if (!initData) return null;
  try {
    const rawUser = new URLSearchParams(initData).get('user');
    if (!rawUser) return null;
    const parsed = JSON.parse(rawUser) as Partial<TGUser> | null;
    if (!parsed || typeof parsed.id !== 'number' || !Number.isSafeInteger(parsed.id) || parsed.id <= 0) {
      return null;
    }
    return {
      id: parsed.id,
      first_name: typeof parsed.first_name === 'string' ? parsed.first_name : 'Telegram',
      last_name: typeof parsed.last_name === 'string' ? parsed.last_name : undefined,
      username: typeof parsed.username === 'string' ? parsed.username : undefined,
      photo_url: typeof parsed.photo_url === 'string' ? parsed.photo_url : undefined,
      language_code: typeof parsed.language_code === 'string' ? parsed.language_code : undefined,
    };
  } catch {
    return null;
  }
}

function hasTelegramWebViewEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const tg = getTelegramWebApp();
  if (tg?.platform && tg.platform !== 'unknown') return true;
  if (parseTelegramPlatformFromHash(window.location.hash)) return true;
  const sessionParams = readTelegramSessionInitParams();
  if (sessionParams?.tgWebAppPlatform && sessionParams.tgWebAppPlatform !== 'unknown') return true;
  if (window.TelegramWebviewProxy) return true;
  return false;
}

export function getInitData(): string {
  const tg = getTelegramWebApp();
  const sdkInitData = tg?.initData?.trim() ?? '';
  if (sdkInitData) {
    cacheInitData(sdkInitData);
    return sdkInitData;
  }

  if (typeof window !== 'undefined') {
    const hashInitData = parseTelegramInitDataFromHash(window.location.hash);
    if (hashInitData) {
      cacheInitData(hashInitData);
      return hashInitData;
    }

    const sessionSdkInitData = readTelegramSessionInitParams()?.tgWebAppData?.trim() ?? '';
    if (sessionSdkInitData) {
      cacheInitData(sessionSdkInitData);
      return sessionSdkInitData;
    }

    try {
      const cached = sessionStorage.getItem(TG_INIT_DATA_CACHE_KEY)?.trim() ?? '';
      if (cached) return cached;
    } catch {
      // Ignore storage errors.
    }
  }

  return '';
}

export function getTGUser(): TGUser | null {
  const tg = getTelegramWebApp();
  const user = tg?.initDataUnsafe?.user ?? null;
  if (user) return user;

  const initData = getInitData();
  if (initData) {
    return parseTelegramUserFromInitData(initData);
  }

  if (isInsideTelegram()) return null;

  if (typeof window !== 'undefined') {
    const stored = sessionStorage.getItem('aurevix_demo_user');
    if (stored) {
      try {
        return JSON.parse(stored) as TGUser;
      } catch {
        // fall through
      }
    }
    const demoUser: TGUser = {
      id: 999999999,
      first_name: 'Demo',
      last_name: 'User',
      username: 'demouser',
    };
    sessionStorage.setItem('aurevix_demo_user', JSON.stringify(demoUser));
    return demoUser;
  }
  return null;
}

export function getStartParam(): string | undefined {
  const tg = getTelegramWebApp();
  const telegramParam = tg?.initDataUnsafe?.start_param;
  if (telegramParam) return telegramParam;

  const initData = getInitData();
  if (initData) {
    const initDataStartParam = new URLSearchParams(initData).get('start_param');
    if (initDataStartParam) return initDataStartParam;
  }

  if (typeof window !== 'undefined') {
    const hashStartParam = getHashQueryParams(window.location.hash)?.get('tgWebAppStartParam');
    if (hashStartParam) return hashStartParam;
    return new URLSearchParams(window.location.search).get('startapp') ?? undefined;
  }

  return undefined;
}

export function isDemoMode(): boolean {
  return !isInsideTelegram();
}

export function isInsideTelegram(): boolean {
  const tg = getTelegramWebApp();
  return Boolean(getInitData() || tg?.initDataUnsafe?.user || hasTelegramWebViewEnvironment());
}

function resolveActiveTelegramThemeColor(): string {
  try {
    if (typeof document !== 'undefined' && document.documentElement?.classList) {
      if (document.documentElement.classList.contains('light')) return '#F4F7FA';
      if (document.documentElement.classList.contains('dark')) return '#080B10';
    }
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('aurevix_theme');
      if (saved === 'light') return '#F4F7FA';
      if (saved === 'system' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        return window.matchMedia('(prefers-color-scheme: dark)').matches ? '#080B10' : '#F4F7FA';
      }
    }
  } catch {
    // Fallback to dark background in restricted environments.
  }
  return '#080B10';
}

export function initTelegram() {
  // Capture and cache launch initData early if present in the URL hash.
  getInitData();
  const tg = getTelegramWebApp();
  if (tg) {
    const themeColor = resolveActiveTelegramThemeColor();
    try { tg.ready(); } catch { /* ignore */ }
    try { tg.expand(); } catch { /* ignore */ }
    try { if (tg.setHeaderColor) tg.setHeaderColor(themeColor); } catch { /* ignore */ }
    try { if (tg.setBackgroundColor) tg.setBackgroundColor(themeColor); } catch { /* ignore */ }
  }
}

export function haptic(type: 'light' | 'medium' | 'heavy' | 'soft' | 'rigid' | 'success' | 'error' | 'warning') {
  const tg = getTelegramWebApp();
  if (!tg?.HapticFeedback) return;
  if (type === 'success' || type === 'error' || type === 'warning') {
    tg.HapticFeedback.notificationOccurred(type);
  } else {
    tg.HapticFeedback.impactOccurred(type);
  }
}

export function openTelegramLink(url: string) {
  if (!/^https:\/\/t\.me\//i.test(url)) return;
  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(url);
  } else {
    window.location.assign(url);
  }
}

export function shareOnTelegram(url: string, text: string) {
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
  } else {
    window.open(shareUrl, '_blank', 'noopener,noreferrer');
  }
}

export function openExternalLink(url: string) {
  const tg = getTelegramWebApp();
  if (tg?.openLink) {
    tg.openLink(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
