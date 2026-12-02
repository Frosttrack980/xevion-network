const PLACEHOLDER_PATTERN = /^(REPLACE_WITH_|YOUR_)|example\.com$|\.example$/i;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOCAL_DEV_ORIGIN_PATTERN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

export type EnvGetter = (name: string) => string | undefined;

export function isPlaceholderValue(value: string | null | undefined): boolean {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed) return true;
  return PLACEHOLDER_PATTERN.test(trimmed);
}

export function getEnvValue(getRaw: EnvGetter, name: string): string | null {
  const raw = getRaw(name);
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

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

export function sanitizePostgrestSearch(value: string): string {
  return value.replace(/[%_,().*"'\\]/g, '').trim();
}

export function normalizeOriginUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '*' || isPlaceholderValue(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function parseAllowedOrigins(allowedOriginEnv: string | null, appUrlEnv: string | null): string[] {
  const origins = new Set<string>();
  if (allowedOriginEnv) {
    for (const part of allowedOriginEnv.split(',')) {
      const origin = normalizeOriginUrl(part);
      if (origin) origins.add(origin);
    }
  }
  const appOrigin = normalizeOriginUrl(appUrlEnv);
  if (appOrigin) origins.add(appOrigin);
  return [...origins];
}

export function resolveCorsOrigin(
  requestOrigin: string | null,
  allowedOrigins: string[],
  allowLocalDevFallback = true,
): string | null {
  const normalizedRequestOrigin = normalizeOriginUrl(requestOrigin);
  if (normalizedRequestOrigin) {
    if (allowedOrigins.includes(normalizedRequestOrigin)) {
      return normalizedRequestOrigin;
    }
    if (
      allowedOrigins.length === 0
      && allowLocalDevFallback
      && LOCAL_DEV_ORIGIN_PATTERN.test(normalizedRequestOrigin)
    ) {
      return normalizedRequestOrigin;
    }
    return null;
  }
  return allowedOrigins[0] ?? null;
}

export function buildCorsHeadersFromOrigin(
  allowedOrigin: string | null,
  methods = 'GET, POST, PUT, DELETE, OPTIONS',
  extraHeaders = '',
): Record<string, string> {
  const baseHeaders = 'Content-Type, Authorization, X-Client-Info, Apikey';
  const allowHeaders = extraHeaders ? `${baseHeaders}, ${extraHeaders}` : baseHeaders;
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': allowHeaders,
    Vary: 'Origin',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }
  return headers;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const TELEGRAM_INIT_DATA_MAX_AGE_SECONDS = 86400;
export const TELEGRAM_INIT_DATA_CLOCK_SKEW_SECONDS = 300;

export function isTelegramAuthDateValid(authDate: number, nowMs = Date.now()): boolean {
  if (!Number.isFinite(authDate) || authDate <= 0) return false;
  const ageSeconds = nowMs / 1000 - authDate;
  return ageSeconds >= -TELEGRAM_INIT_DATA_CLOCK_SKEW_SECONDS && ageSeconds < TELEGRAM_INIT_DATA_MAX_AGE_SECONDS;
}

export async function verifyTelegramInitDataHmac(
  initData: string,
  botToken: string,
  nowMs = Date.now(),
): Promise<{ id: number; username?: string; first_name?: string; last_name?: string; photo_url?: string } | null> {
  const normalizedBotToken = typeof botToken === 'string' ? botToken.trim() : '';
  if (!initData || !normalizedBotToken || isPlaceholderValue(normalizedBotToken)) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash')?.trim().toLowerCase() ?? '';
  const authDate = Number(params.get('auth_date'));
  const userJson = params.get('user');
  if (!hash || !userJson || !isTelegramAuthDateValid(authDate, nowMs)) return null;

  params.delete('hash');
  const dataCheckString = Array.from(params.entries())
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const encoder = new TextEncoder();
  const secretKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode('WebAppData'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const secret = await crypto.subtle.sign('HMAC', secretKey, encoder.encode(normalizedBotToken));
  const validationKey = await crypto.subtle.importKey(
    'raw',
    secret,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const computed = await crypto.subtle.sign('HMAC', validationKey, encoder.encode(dataCheckString));
  const computedHash = Array.from(new Uint8Array(computed))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

  if (!constantTimeEqual(computedHash, hash)) return null;

  try {
    const user = JSON.parse(userJson) as {
      id?: unknown;
      username?: string;
      first_name?: string;
      last_name?: string;
      photo_url?: string;
    };
    if (!Number.isSafeInteger(user.id) || (user.id as number) <= 0) return null;
    return {
      id: user.id as number,
      username: typeof user.username === 'string' ? user.username : undefined,
      first_name: typeof user.first_name === 'string' ? user.first_name : undefined,
      last_name: typeof user.last_name === 'string' ? user.last_name : undefined,
      photo_url: typeof user.photo_url === 'string' ? user.photo_url : undefined,
    };
  } catch {
    return null;
  }
}

export function isAdminSecretMatch(provided: string | null, expected: string | null): boolean {
  if (!expected || !provided) return false;
  return constantTimeEqual(provided, expected);
}
