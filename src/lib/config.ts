const PLACEHOLDER_PATTERN = /^(REPLACE_WITH_|YOUR_)|example\.com$|\.example$/i;

function cleanPublicEnv(value: string | undefined): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed || PLACEHOLDER_PATTERN.test(trimmed)) return '';
  return trimmed;
}

function cleanHandle(value: string | undefined): string {
  return cleanPublicEnv(value).replace(/^@+/, '');
}

function cleanUrl(value: string | undefined): string {
  const cleaned = cleanPublicEnv(value).replace(/\/+$/, '');
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return cleaned;
  } catch {
    return '';
  }
}

export const APP_CONFIG = {
  brandName: 'XEVION NETWORK',
  tagline: 'Power. Mine. Evolve.',
  ticker: 'AVX',
  appUrl: cleanUrl(import.meta.env.VITE_APP_URL),
  telegramBotUsername: cleanHandle(import.meta.env.VITE_TELEGRAM_BOT_USERNAME),
  officialChannelUsername: cleanHandle(import.meta.env.VITE_OFFICIAL_CHANNEL_USERNAME),
  tonConnectManifestUrl: cleanUrl(import.meta.env.VITE_TON_CONNECT_MANIFEST_URL),
} as const;

export function getBotReferralLink(referralCode: string): string {
  if (!APP_CONFIG.telegramBotUsername) return '';
  return `https://t.me/${APP_CONFIG.telegramBotUsername}?start=${encodeURIComponent(referralCode)}`;
}

export function getBotHandle(): string {
  return APP_CONFIG.telegramBotUsername ? `@${APP_CONFIG.telegramBotUsername}` : '@XevionNetworkBot';
}

export function getOfficialChannelHandle(): string {
  return APP_CONFIG.officialChannelUsername ? `@${APP_CONFIG.officialChannelUsername}` : '@XevionNetwork';
}

export function getOfficialChannelUrl(): string {
  if (!APP_CONFIG.officialChannelUsername) return '';
  return `https://t.me/${APP_CONFIG.officialChannelUsername}`;
}

export function isPlaceholderTonAddress(address: string | null | undefined): boolean {
  const trimmed = typeof address === 'string' ? address.trim() : '';
  if (!trimmed) return true;
  if (/^(REPLACE_WITH_|YOUR_)/i.test(trimmed)) return true;
  return trimmed === 'UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E';
}
