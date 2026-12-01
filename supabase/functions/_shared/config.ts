const PLACEHOLDER_PATTERN = /^(REPLACE_WITH_|YOUR_)|example\.com$|\.example$/i;

export function isPlaceholderValue(value: string | null | undefined): boolean {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return true;
  return PLACEHOLDER_PATTERN.test(trimmed);
}

export function getEnv(name: string): string | null {
  const raw = Deno.env.get(name);
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || isPlaceholderValue(trimmed)) return null;
  return trimmed;
}

export function constantTimeEqual(left: string, right: string): boolean {
  const maxLength = Math.max(left.length, right.length);
  let difference = left.length ^ right.length;
  for (let index = 0; index < maxLength; index += 1) {
    const leftCode = index < left.length ? left.charCodeAt(index) : 0;
    const rightCode = index < right.length ? right.charCodeAt(index) : 0;
    difference |= leftCode ^ rightCode;
  }
  return difference === 0;
}

export function isAdminAuthorized(req: Request): boolean {
  const expected = getEnv('ADMIN_SECRET');
  const provided = req.headers.get('x-admin-secret');
  if (!expected || !provided) return false;
  return constantTimeEqual(provided, expected);
}

export function getAppUrl(): string | null {
  const url = getEnv('APP_URL');
  if (!url) return null;
  const normalized = url.replace(/\/+$/, '');
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return normalized;
  } catch {
    return null;
  }
}

export function getMiniAppButtonUrl(hash?: string): string | null {
  const appUrl = getAppUrl();
  if (!appUrl) return null;
  if (!hash) return appUrl;
  return `${appUrl}${hash.startsWith('#') ? hash : `#${hash}`}`;
}

export function getTelegramWebhookSecret(): string | null {
  return getEnv('TELEGRAM_WEBHOOK_SECRET');
}

export function getDepositMonitorSecret(): string | null {
  return getEnv('DEPOSIT_MONITOR_SECRET');
}

export function getFallbackTonAddress(): string | null {
  const addr = getEnv('TON_FALLBACK_RECEIVING_ADDRESS');
  if (!addr) return null;
  if (addr === 'UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E') return null;
  if (!/^[A-Za-z0-9_-]{48}$/.test(addr) || !/^[UEk0]/i.test(addr)) return null;
  return addr;
}

export function getAllowedOrigin(): string {
  return getEnv('ALLOWED_ORIGIN') ?? '*';
}

export function buildCorsHeaders(methods = 'GET, POST, PUT, DELETE, OPTIONS', extraHeaders = ''): Record<string, string> {
  const baseHeaders = 'Content-Type, Authorization, X-Client-Info, Apikey';
  const allowHeaders = extraHeaders ? `${baseHeaders}, ${extraHeaders}` : baseHeaders;
  return {
    'Access-Control-Allow-Origin': getAllowedOrigin(),
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': allowHeaders,
  };
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
