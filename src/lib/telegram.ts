// Telegram WebApp SDK loader and helpers

type TGUser = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
};

type TGWebApp = {
  initData: string;
  initDataUnsafe: {
    user?: TGUser;
    start_param?: string;
  };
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
  themeParams: Record<string, string>;
};

declare global {
  interface Window {
    Telegram?: {
      WebApp: TGWebApp;
    };
  }
}

export function getTelegramWebApp(): TGWebApp | null {
  return window.Telegram?.WebApp ?? null;
}

export function getTGUser(): TGUser | null {
  const tg = getTelegramWebApp();
  const user = tg?.initDataUnsafe?.user ?? null;
  if (user) return user;
  if (tg && tg.initData) return null;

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

  if (typeof window !== 'undefined') {
    return new URLSearchParams(window.location.search).get('startapp') ?? undefined;
  }

  return undefined;
}

export function getInitData(): string {
  const tg = getTelegramWebApp();
  return tg?.initData ?? '';
}

export function isDemoMode(): boolean {
  return !isInsideTelegram();
}

export function isInsideTelegram(): boolean {
  const tg = getTelegramWebApp();
  return Boolean(tg && (tg.initData || tg.initDataUnsafe?.user));
}

export function initTelegram() {
  const tg = getTelegramWebApp();
  if (tg) {
    tg.ready();
    tg.expand();
    if (tg.setHeaderColor) tg.setHeaderColor('#0a0e27');
    if (tg.setBackgroundColor) tg.setBackgroundColor('#0a0e27');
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
