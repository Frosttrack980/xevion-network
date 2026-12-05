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
export const TELEGRAM_BOT_TOKEN_FORMAT = /^\d+:[A-Za-z0-9_-]{20,}$/;
export const TELEGRAM_WEBHOOK_SECRET_FORMAT = /^[A-Za-z0-9_-]{1,256}$/;

export type TelegramVerifiedUser = {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  photo_url?: string;
};

export type TelegramInitDataFailureReason =
  | 'missing_init_data'
  | 'missing_bot_token'
  | 'invalid_bot_token_format'
  | 'missing_hash'
  | 'missing_auth_date'
  | 'expired_or_skewed_auth_date'
  | 'missing_user'
  | 'invalid_user_payload'
  | 'hmac_mismatch';

export type TelegramInitDataVerificationResult =
  | { ok: true; user: TelegramVerifiedUser }
  | { ok: false; reason: TelegramInitDataFailureReason };

export function isValidTelegramBotTokenFormat(botToken: string | null | undefined): boolean {
  const normalized = typeof botToken === 'string' ? botToken.trim() : '';
  return Boolean(normalized) && !isPlaceholderValue(normalized) && TELEGRAM_BOT_TOKEN_FORMAT.test(normalized);
}

export function isValidTelegramWebhookSecret(secret: string | null | undefined): boolean {
  const normalized = typeof secret === 'string' ? secret.trim() : '';
  return Boolean(normalized) && !isPlaceholderValue(normalized) && TELEGRAM_WEBHOOK_SECRET_FORMAT.test(normalized);
}

export function isTelegramAuthDateValid(authDate: number, nowMs = Date.now()): boolean {
  if (!Number.isFinite(authDate) || authDate <= 0) return false;
  const ageSeconds = nowMs / 1000 - authDate;
  return ageSeconds >= -TELEGRAM_INIT_DATA_CLOCK_SKEW_SECONDS && ageSeconds < TELEGRAM_INIT_DATA_MAX_AGE_SECONDS;
}

export async function verifyTelegramInitDataHmacDetailed(
  initData: string,
  botToken: string,
  nowMs = Date.now(),
): Promise<TelegramInitDataVerificationResult> {
  if (typeof initData !== 'string' || !initData.trim()) {
    return { ok: false, reason: 'missing_init_data' };
  }

  const normalizedBotToken = typeof botToken === 'string' ? botToken.trim() : '';
  if (!normalizedBotToken || isPlaceholderValue(normalizedBotToken)) {
    return { ok: false, reason: 'missing_bot_token' };
  }
  if (!TELEGRAM_BOT_TOKEN_FORMAT.test(normalizedBotToken)) {
    return { ok: false, reason: 'invalid_bot_token_format' };
  }

  const params = new URLSearchParams(initData);
  const hash = params.get('hash')?.trim().toLowerCase() ?? '';
  if (!hash) return { ok: false, reason: 'missing_hash' };

  const authDateRaw = params.get('auth_date');
  if (!authDateRaw) return { ok: false, reason: 'missing_auth_date' };
  const authDate = Number(authDateRaw);
  if (!isTelegramAuthDateValid(authDate, nowMs)) {
    return { ok: false, reason: 'expired_or_skewed_auth_date' };
  }

  const userJson = params.get('user');
  if (!userJson) return { ok: false, reason: 'missing_user' };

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

  if (!constantTimeEqual(computedHash, hash)) {
    return { ok: false, reason: 'hmac_mismatch' };
  }

  try {
    const user = JSON.parse(userJson) as {
      id?: unknown;
      username?: string;
      first_name?: string;
      last_name?: string;
      photo_url?: string;
    };
    if (!Number.isSafeInteger(user.id) || (user.id as number) <= 0) {
      return { ok: false, reason: 'invalid_user_payload' };
    }
    return {
      ok: true,
      user: {
        id: user.id as number,
        username: typeof user.username === 'string' ? user.username : undefined,
        first_name: typeof user.first_name === 'string' ? user.first_name : undefined,
        last_name: typeof user.last_name === 'string' ? user.last_name : undefined,
        photo_url: typeof user.photo_url === 'string' ? user.photo_url : undefined,
      },
    };
  } catch {
    return { ok: false, reason: 'invalid_user_payload' };
  }
}

export async function verifyTelegramInitDataHmac(
  initData: string,
  botToken: string,
  nowMs = Date.now(),
): Promise<TelegramVerifiedUser | null> {
  const result = await verifyTelegramInitDataHmacDetailed(initData, botToken, nowMs);
  return result.ok ? result.user : null;
}

export function isAdminSecretMatch(provided: string | null, expected: string | null): boolean {
  if (!expected || !provided) return false;
  return constantTimeEqual(provided, expected);
}

export const TASK_ICON_ALLOWLIST = [
  'check-square',
  'send',
  'youtube',
  'twitter',
  'users',
  'wallet',
  'trophy',
  'repeat-2',
] as const;

export const TASK_VERIFICATION_TYPE_ALLOWLIST = [
  'channel_join',
  'channel_join_request',
  'first_deposit',
  'first_withdrawal',
  'referral_count',
  'referral_deposit_count',
  'swap_count',
] as const;

export const TASK_REWARD_CURRENCY_ALLOWLIST = ['AVX', 'TON'] as const;

export const PLAN_ICON_ALLOWLIST = [
  'pickaxe',
  'rocket',
  'award',
  'star',
  'crown',
  'sparkles',
  'diamond',
  'gem',
  'zap',
  'flame',
  'shield',
  'coins',
] as const;

export type TaskIconName = (typeof TASK_ICON_ALLOWLIST)[number];
export type TaskVerificationType = (typeof TASK_VERIFICATION_TYPE_ALLOWLIST)[number];
export type TaskRewardCurrency = (typeof TASK_REWARD_CURRENCY_ALLOWLIST)[number];
export type PlanIconName = (typeof PLAN_ICON_ALLOWLIST)[number];

export function dailyMiningRateToHourly(dailyRate: number): number {
  if (!Number.isFinite(dailyRate) || dailyRate < 0) return 0;
  return Number((dailyRate / 24).toFixed(9));
}

export function hourlyMiningRateToDaily(hourlyRate: number): number {
  if (!Number.isFinite(hourlyRate) || hourlyRate < 0) return 0;
  return Number((hourlyRate * 24).toFixed(6));
}

function parseFinitePlanNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function validateAdminPlanUpdatePayload(
  body: Record<string, unknown>,
): { ok: true; updates: Record<string, unknown> } | { ok: false; error: string } {
  const updates: Record<string, unknown> = {};

  if (body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') {
      return { ok: false, error: 'Plan status must be true or false.' };
    }
    updates.is_active = body.isActive;
  }

  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 60) {
      return { ok: false, error: 'Plan name must be between 1 and 60 characters.' };
    }
    updates.name = body.name.trim();
  }

  if (body.icon !== undefined) {
    if (typeof body.icon !== 'string' || !(PLAN_ICON_ALLOWLIST as readonly string[]).includes(body.icon.trim())) {
      return { ok: false, error: 'Invalid mining plan icon.' };
    }
    updates.icon = body.icon.trim();
  }

  if (body.price !== undefined) {
    const parsedPrice = parseFinitePlanNumber(body.price);
    if (parsedPrice === null || parsedPrice < 0 || parsedPrice > 1_000_000) {
      return { ok: false, error: 'TON price must be between 0 and 1,000,000.' };
    }
    updates.price = Number(parsedPrice.toFixed(6));
  }

  if (body.dailyMiningRate !== undefined) {
    const parsedDailyRate = parseFinitePlanNumber(body.dailyMiningRate);
    if (parsedDailyRate === null || parsedDailyRate < 0 || parsedDailyRate > 10_000_000) {
      return { ok: false, error: 'Daily mining rate (AVX/day) must be between 0 and 10,000,000.' };
    }
    updates.mining_rate = dailyMiningRateToHourly(parsedDailyRate);
  } else if (body.miningRate !== undefined) {
    const parsedHourlyRate = parseFinitePlanNumber(body.miningRate);
    if (parsedHourlyRate === null || parsedHourlyRate < 0 || parsedHourlyRate > 1_000_000) {
      return { ok: false, error: 'Mining rate must be between 0 and 1,000,000.' };
    }
    updates.mining_rate = Number(parsedHourlyRate.toFixed(9));
  }

  if (body.dailyRoi !== undefined) {
    const parsedDailyRoi = parseFinitePlanNumber(body.dailyRoi);
    if (parsedDailyRoi === null || parsedDailyRoi < 0 || parsedDailyRoi > 1_000) {
      return { ok: false, error: 'Daily ROI (%) must be between 0 and 1,000.' };
    }
    updates.daily_roi = Number(parsedDailyRoi.toFixed(6));
  }

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: 'Nothing to update.' };
  }

  return { ok: true, updates };
}

export function validateSafeTaskActionUrl(
  value: unknown,
): { ok: true; url: string | null } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, url: null };
  if (typeof value !== 'string') return { ok: false, error: 'Action URL must be a valid web link' };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, url: null };
  if (trimmed.length > 500) return { ok: false, error: 'Action URL is too long' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Action URL must use https:// or http://' };
    }
    return { ok: true, url: trimmed };
  } catch {
    return { ok: false, error: 'Action URL must be a valid https:// or http:// link' };
  }
}

export type AdminTaskCreateValidated = {
  title: string;
  description: string | null;
  reward: number;
  reward_currency: TaskRewardCurrency;
  icon: TaskIconName;
  is_active: boolean;
  sort_order: number;
  verification_type: TaskVerificationType | null;
  verification_requirement: number | null;
  verification_channel_id: string | null;
  verification_channel_username: string | null;
  action_url: string | null;
};

export function validateAdminTaskCreatePayload(
  body: Record<string, unknown>,
): { ok: true; record: AdminTaskCreateValidated } | { ok: false; error: string } {
  if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) {
    return { ok: false, error: 'Title must be between 1 and 120 characters' };
  }
  const title = body.title.trim();

  let description: string | null = null;
  if (body.description !== undefined && body.description !== null) {
    if (typeof body.description !== 'string' || body.description.trim().length > 300) {
      return { ok: false, error: 'Description must be 300 characters or fewer' };
    }
    description = body.description.trim() || null;
  }

  let rewardCurrency: TaskRewardCurrency = 'AVX';
  if (body.rewardCurrency !== undefined && body.rewardCurrency !== null && body.rewardCurrency !== '') {
    if (typeof body.rewardCurrency !== 'string') {
      return { ok: false, error: 'Reward currency must be AVX or TON' };
    }
    const normalizedCurrency = body.rewardCurrency.trim().toUpperCase();
    if (!(TASK_REWARD_CURRENCY_ALLOWLIST as readonly string[]).includes(normalizedCurrency)) {
      return { ok: false, error: 'Reward currency must be AVX or TON' };
    }
    rewardCurrency = normalizedCurrency as TaskRewardCurrency;
  }

  if (typeof body.reward !== 'number' || !Number.isFinite(body.reward) || body.reward <= 0 || body.reward > 1000) {
    return { ok: false, error: `Reward must be greater than 0 and up to 1000 ${rewardCurrency}` };
  }
  const reward = body.reward;

  let icon: TaskIconName = 'check-square';
  if (body.icon !== undefined && body.icon !== null && body.icon !== '') {
    if (typeof body.icon !== 'string' || !(TASK_ICON_ALLOWLIST as readonly string[]).includes(body.icon)) {
      return { ok: false, error: 'Invalid task icon' };
    }
    icon = body.icon as TaskIconName;
  }

  let isActive = true;
  if (body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') {
      return { ok: false, error: 'isActive must be true or false' };
    }
    isActive = body.isActive;
  }

  let sortOrder = 100;
  if (body.sortOrder !== undefined && body.sortOrder !== null && body.sortOrder !== '') {
    if (typeof body.sortOrder !== 'number' || !Number.isInteger(body.sortOrder) || body.sortOrder < 0 || body.sortOrder > 10000) {
      return { ok: false, error: 'Sort order must be a whole number between 0 and 10000' };
    }
    sortOrder = body.sortOrder;
  }

  let verificationType: TaskVerificationType | null = null;
  if (body.verificationType !== undefined && body.verificationType !== null && body.verificationType !== '') {
    if (
      typeof body.verificationType !== 'string'
      || !(TASK_VERIFICATION_TYPE_ALLOWLIST as readonly string[]).includes(body.verificationType)
    ) {
      return { ok: false, error: 'Invalid verification type' };
    }
    verificationType = body.verificationType as TaskVerificationType;
  }

  let verificationRequirement: number | null = null;
  if (
    verificationType === 'referral_count'
    || verificationType === 'referral_deposit_count'
    || verificationType === 'swap_count'
  ) {
    if (
      typeof body.verificationRequirement !== 'number'
      || !Number.isInteger(body.verificationRequirement)
      || body.verificationRequirement < 1
      || body.verificationRequirement > 10000
    ) {
      return { ok: false, error: 'Verification requirement must be a whole number between 1 and 10000' };
    }
    verificationRequirement = body.verificationRequirement;
  } else if (verificationType === 'first_deposit' || verificationType === 'first_withdrawal') {
    verificationRequirement = 1;
  }

  let verificationChannelId: string | null = null;
  let verificationChannelUsername: string | null = null;
  if (verificationType === 'channel_join' || verificationType === 'channel_join_request') {
    if (
      typeof body.verificationChannelId !== 'string'
      || !/^-?\d{5,20}$/.test(body.verificationChannelId.trim())
    ) {
      return { ok: false, error: 'Channel ID must be a numeric Telegram chat ID such as -1001234567890' };
    }
    verificationChannelId = body.verificationChannelId.trim();

    if (
      verificationType === 'channel_join'
      && body.verificationChannelUsername !== undefined
      && body.verificationChannelUsername !== null
      && body.verificationChannelUsername !== ''
    ) {
      if (
        typeof body.verificationChannelUsername !== 'string'
        || !/^@?[A-Za-z0-9_]{3,64}$/.test(body.verificationChannelUsername.trim())
      ) {
        return { ok: false, error: 'Channel username must be a valid Telegram username' };
      }
      verificationChannelUsername = body.verificationChannelUsername.trim().replace(/^@/, '');
    }
  }

  const urlCheck = validateSafeTaskActionUrl(body.actionUrl);
  if (!urlCheck.ok) return urlCheck;
  let actionUrl = urlCheck.url;
  if (verificationType === 'channel_join' && !actionUrl && verificationChannelUsername) {
    actionUrl = `https://t.me/${verificationChannelUsername}`;
  }

  return {
    ok: true,
    record: {
      title,
      description,
      reward,
      reward_currency: rewardCurrency,
      icon,
      is_active: isActive,
      sort_order: sortOrder,
      verification_type: verificationType,
      verification_requirement: verificationRequirement,
      verification_channel_id: verificationChannelId,
      verification_channel_username: verificationChannelUsername,
      action_url: actionUrl,
    },
  };
}

export type ExistingTaskForUpdate = {
  title: string;
  reward_currency?: string | null;
  verification_type: string | null;
  verification_requirement?: number | null;
  verification_channel_id: string | null;
  verification_channel_username: string | null;
  action_url: string | null;
};

export function validateAdminTaskUpdatePayload(
  body: Record<string, unknown>,
  current: ExistingTaskForUpdate,
): { ok: true; updates: Record<string, unknown>; effectiveVerificationType: TaskVerificationType | null; newChannelId: string | null } | { ok: false; error: string } {
  const updates: Record<string, unknown> = {};

  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) {
      return { ok: false, error: 'Title must be between 1 and 120 characters' };
    }
    updates.title = body.title.trim();
  }

  if (body.description !== undefined) {
    if (body.description === null) {
      updates.description = null;
    } else if (typeof body.description !== 'string' || body.description.trim().length > 300) {
      return { ok: false, error: 'Description must be 300 characters or fewer' };
    } else {
      updates.description = body.description.trim() || null;
    }
  }

  if (body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') {
      return { ok: false, error: 'isActive must be true or false' };
    }
    updates.is_active = body.isActive;
  }

  let effectiveRewardCurrency: TaskRewardCurrency =
    typeof current.reward_currency === 'string' && current.reward_currency.trim().toUpperCase() === 'TON'
      ? 'TON'
      : 'AVX';

  if (body.rewardCurrency !== undefined) {
    if (typeof body.rewardCurrency !== 'string') {
      return { ok: false, error: 'Reward currency must be AVX or TON' };
    }
    const normalizedCurrency = body.rewardCurrency.trim().toUpperCase();
    if (!(TASK_REWARD_CURRENCY_ALLOWLIST as readonly string[]).includes(normalizedCurrency)) {
      return { ok: false, error: 'Reward currency must be AVX or TON' };
    }
    effectiveRewardCurrency = normalizedCurrency as TaskRewardCurrency;
    updates.reward_currency = effectiveRewardCurrency;
  }

  if (body.reward !== undefined) {
    if (typeof body.reward !== 'number' || !Number.isFinite(body.reward) || body.reward <= 0 || body.reward > 1000) {
      return { ok: false, error: `Reward must be greater than 0 and up to 1000 ${effectiveRewardCurrency}` };
    }
    updates.reward = body.reward;
  }

  if (body.icon !== undefined) {
    if (typeof body.icon !== 'string' || !(TASK_ICON_ALLOWLIST as readonly string[]).includes(body.icon)) {
      return { ok: false, error: 'Invalid task icon' };
    }
    updates.icon = body.icon;
  }

  if (body.sortOrder !== undefined) {
    if (typeof body.sortOrder !== 'number' || !Number.isInteger(body.sortOrder) || body.sortOrder < 0 || body.sortOrder > 10000) {
      return { ok: false, error: 'Sort order must be a whole number between 0 and 10000' };
    }
    updates.sort_order = body.sortOrder;
  }

  if (body.actionUrl !== undefined) {
    const urlCheck = validateSafeTaskActionUrl(body.actionUrl);
    if (!urlCheck.ok) {
      return { ok: false, error: urlCheck.error };
    }
    updates.action_url = urlCheck.url;
  }

  let effectiveVerificationType = (current.verification_type ?? null) as TaskVerificationType | null;
  if (body.verificationType !== undefined) {
    if (body.verificationType === null || body.verificationType === '') {
      effectiveVerificationType = null;
    } else if (
      typeof body.verificationType !== 'string'
      || !(TASK_VERIFICATION_TYPE_ALLOWLIST as readonly string[]).includes(body.verificationType)
    ) {
      return { ok: false, error: 'Invalid verification type' };
    } else {
      effectiveVerificationType = body.verificationType as TaskVerificationType;
    }
    if (effectiveVerificationType !== (current.verification_type ?? null)) {
      updates.verification_type = effectiveVerificationType;
    }
  }

  const isCountTask =
    effectiveVerificationType === 'referral_count'
    || effectiveVerificationType === 'referral_deposit_count'
    || effectiveVerificationType === 'swap_count';
  const isSingleMilestoneTask =
    effectiveVerificationType === 'first_deposit'
    || effectiveVerificationType === 'first_withdrawal';
  const isChannelTask =
    effectiveVerificationType === 'channel_join'
    || effectiveVerificationType === 'channel_join_request';

  if (isCountTask) {
    if (body.verificationRequirement !== undefined) {
      if (
        typeof body.verificationRequirement !== 'number'
        || !Number.isInteger(body.verificationRequirement)
        || body.verificationRequirement < 1
        || body.verificationRequirement > 10000
      ) {
        return { ok: false, error: 'Required count must be a whole number between 1 and 10000' };
      }
      updates.verification_requirement = body.verificationRequirement;
    } else if (updates.verification_type !== undefined) {
      const existingReq = current.verification_requirement;
      if (typeof existingReq !== 'number' || !Number.isInteger(existingReq) || existingReq < 1 || existingReq > 10000) {
        return { ok: false, error: 'Required count must be a whole number between 1 and 10000' };
      }
    }
  } else if (isSingleMilestoneTask) {
    if (updates.verification_type !== undefined && current.verification_requirement !== 1) {
      updates.verification_requirement = 1;
    }
  } else {
    if (body.verificationRequirement !== undefined && body.verificationRequirement !== null) {
      return { ok: false, error: 'This task type does not support editing a required count' };
    }
    if (updates.verification_type !== undefined && current.verification_requirement !== null) {
      updates.verification_requirement = null;
    }
  }

  let newChannelId: string | null = null;
  if (isChannelTask) {
    if (body.verificationChannelId !== undefined) {
      if (typeof body.verificationChannelId !== 'string' || !/^-?\d{5,20}$/.test(body.verificationChannelId.trim())) {
        return { ok: false, error: 'Channel ID must be a numeric Telegram chat ID such as -1001234567890' };
      }
      newChannelId = body.verificationChannelId.trim();
      updates.verification_channel_id = newChannelId;
    } else if (
      updates.verification_type !== undefined
      && (!current.verification_channel_id || !/^-?\d{5,20}$/.test(current.verification_channel_id))
    ) {
      return { ok: false, error: 'Channel ID must be a numeric Telegram chat ID such as -1001234567890' };
    }

    if (effectiveVerificationType === 'channel_join') {
      if (body.verificationChannelUsername !== undefined) {
        if (body.verificationChannelUsername === null || body.verificationChannelUsername === '') {
          updates.verification_channel_username = null;
          if (body.actionUrl === undefined) {
            updates.action_url = null;
          }
        } else {
          if (
            typeof body.verificationChannelUsername !== 'string'
            || !/^@?[A-Za-z0-9_]{3,64}$/.test(body.verificationChannelUsername.trim())
          ) {
            return { ok: false, error: 'Channel username must be a valid Telegram username' };
          }
          const username = body.verificationChannelUsername.trim().replace(/^@/, '');
          updates.verification_channel_username = username;
          if (body.actionUrl === undefined) {
            updates.action_url = `https://t.me/${username}`;
          }
        }
      } else if (
        updates.verification_type === 'channel_join'
        && body.actionUrl === undefined
        && !current.verification_channel_username
      ) {
        updates.action_url = null;
      }
    } else if (updates.verification_type !== undefined && current.verification_channel_username !== null) {
      updates.verification_channel_username = null;
    }
  } else if (updates.verification_type !== undefined) {
    if (current.verification_channel_id !== null) updates.verification_channel_id = null;
    if (current.verification_channel_username !== null) updates.verification_channel_username = null;
  }

  return { ok: true, updates, effectiveVerificationType, newChannelId };
}

export const PUBLIC_CATALOG_RESOURCES = [
  'investment_plans',
  'tasks',
  'spin_prizes',
  'deposit_settings',
  'swap_settings',
  'withdrawal_settings',
  'referral_settings',
] as const;

export type PublicCatalogResource = (typeof PUBLIC_CATALOG_RESOURCES)[number];

export const PUBLIC_CATALOG_SELECT_FIELDS: Record<PublicCatalogResource, string> = {
  investment_plans: 'id, name, description, icon, mining_rate, price, daily_roi, duration_days, is_active, sort_order, created_at',
  tasks: 'id, title, description, reward, reward_currency, action_url, icon, is_active, verification_type, verification_channel_id, verification_channel_username, verification_requirement, sort_order',
  spin_prizes: 'id, prize_value, label, prize_order, color, is_active',
  deposit_settings: 'id, ton_receiving_address, updated_at',
  swap_settings: 'avx_reference_price_usd, mnx_to_ton_rate, ton_to_mnx_rate, rate_mode, swap_fee_mnx, swap_fee_ton, fee_type, fee_percentage, min_swap_amount, max_swap_amount, swaps_enabled',
  withdrawal_settings: 'id, minimum_withdrawal_ton, free_withdrawal_enabled, show_next_plan_upgrade_requirement, task_completion_requirement_enabled, minimum_completed_tasks, task_upgrade_requirement_enabled',
  referral_settings: 'id, wallet_connection_required',
};

export function parsePublicCatalogRequest(
  body: unknown,
): { ok: true; initData: string; resource: PublicCatalogResource; planId: string | null } | { ok: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Invalid request' };
  }
  const payload = body as Record<string, unknown>;
  if (typeof payload.initData !== 'string' || !payload.initData.trim()) {
    return { ok: false, error: 'Missing Telegram session data' };
  }
  if (
    typeof payload.resource !== 'string'
    || !(PUBLIC_CATALOG_RESOURCES as readonly string[]).includes(payload.resource)
  ) {
    return { ok: false, error: 'Unsupported catalog resource' };
  }
  let planId: string | null = null;
  if (payload.planId !== undefined && payload.planId !== null && payload.planId !== '') {
    if (payload.resource !== 'investment_plans' || !isUuid(payload.planId)) {
      return { ok: false, error: 'Invalid plan identifier' };
    }
    planId = (payload.planId as string).trim();
  }
  return {
    ok: true,
    initData: payload.initData.trim(),
    resource: payload.resource as PublicCatalogResource,
    planId,
  };
}

function isValidTonUsdPrice(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1_000_000;
}

export async function fetchWithTimeout(
  url: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 8000,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export function createTtlCoalescer<V>(
  ttlMs: number,
  maxEntries = 200,
  nowFn: () => number = () => Date.now(),
) {
  const cache = new Map<string, { value: V; expiresAt: number }>();
  const inFlight = new Map<string, Promise<V>>();

  const prune = (now: number) => {
    for (const [key, entry] of cache.entries()) {
      if (now >= entry.expiresAt) cache.delete(key);
    }
    while (cache.size > maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  };

  return {
    async run(key: string, loader: () => Promise<V>, bypassCache = false): Promise<V> {
      const now = nowFn();
      if (!bypassCache) {
        const cached = cache.get(key);
        if (cached && now < cached.expiresAt) {
          return cached.value;
        }
      }

      const existing = inFlight.get(key);
      if (existing) {
        return existing;
      }

      const promise = (async () => {
        const value = await loader();
        const completedAt = nowFn();
        cache.set(key, { value, expiresAt: completedAt + ttlMs });
        if (cache.size > maxEntries) prune(completedAt);
        return value;
      })().finally(() => {
        if (inFlight.get(key) === promise) {
          inFlight.delete(key);
        }
      });

      inFlight.set(key, promise);
      return promise;
    },
    invalidate(key?: string) {
      if (key === undefined) {
        cache.clear();
      } else {
        cache.delete(key);
      }
    },
  };
}

async function fetchJsonWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  timeoutMs = 3500,
): Promise<unknown | null> {
  try {
    const resp = await fetchWithTimeout(
      url,
      { headers: { Accept: 'application/json' } },
      timeoutMs,
      fetchImpl,
    );
    if (!resp.ok) return null;
    return await resp.json().catch(() => null);
  } catch {
    return null;
  }
}

const TON_PRICE_CACHE_TTL_MS = 15_000;
const TON_PRICE_STALE_FALLBACK_TTL_MS = 300_000;
let cachedTonPrice: { value: number; expiresAt: number; staleUntil: number } | null = null;
let inFlightTonPrice: Promise<number | null> | null = null;

async function resolveTonUsdFromProviders(fetchImpl: typeof fetch): Promise<number | null> {
  const coingecko = await fetchJsonWithTimeout(
    fetchImpl,
    'https://api.coingecko.com/api/v3/simple/price?ids=the-open-network&vs_currencies=usd',
  ) as { ['the-open-network']?: { usd?: unknown } } | null;
  const cgPrice = coingecko?.['the-open-network']?.usd;
  if (isValidTonUsdPrice(cgPrice)) {
    return cgPrice;
  }

  const tonapi = await fetchJsonWithTimeout(
    fetchImpl,
    'https://tonapi.io/v2/rates?tokens=ton&currencies=usd',
  ) as { rates?: { TON?: { prices?: { USD?: unknown } } } } | null;
  const tonapiPrice = tonapi?.rates?.TON?.prices?.USD;
  if (isValidTonUsdPrice(tonapiPrice)) {
    return tonapiPrice;
  }

  const binance = await fetchJsonWithTimeout(
    fetchImpl,
    'https://api.binance.com/api/v3/ticker/price?symbol=TONUSDT',
  ) as { price?: unknown } | null;
  const binancePrice = typeof binance?.price === 'string' || typeof binance?.price === 'number'
    ? Number(binance.price)
    : NaN;
  if (isValidTonUsdPrice(binancePrice)) {
    return binancePrice;
  }

  const okx = await fetchJsonWithTimeout(
    fetchImpl,
    'https://www.okx.com/api/v5/market/ticker?instId=TON-USDT',
  ) as { data?: Array<{ last?: unknown }> } | null;
  const okxRaw = okx?.data?.[0]?.last;
  const okxPrice = typeof okxRaw === 'string' || typeof okxRaw === 'number' ? Number(okxRaw) : NaN;
  if (isValidTonUsdPrice(okxPrice)) {
    return okxPrice;
  }

  return null;
}

export async function fetchLiveTonMarketPrice(fetchImpl: typeof fetch = fetch): Promise<number | null> {
  const useCache = fetchImpl === fetch;
  const now = Date.now();
  if (useCache && cachedTonPrice && now < cachedTonPrice.expiresAt) {
    return cachedTonPrice.value;
  }

  if (useCache && inFlightTonPrice) {
    return inFlightTonPrice;
  }

  const runLookup = async (): Promise<number | null> => {
    const resolvedPrice = await resolveTonUsdFromProviders(fetchImpl);
    if (resolvedPrice !== null) {
      if (useCache) {
        const ts = Date.now();
        cachedTonPrice = {
          value: resolvedPrice,
          expiresAt: ts + TON_PRICE_CACHE_TTL_MS,
          staleUntil: ts + TON_PRICE_STALE_FALLBACK_TTL_MS,
        };
      }
      return resolvedPrice;
    }

    if (useCache && cachedTonPrice && Date.now() < cachedTonPrice.staleUntil) {
      return cachedTonPrice.value;
    }

    return null;
  };

  if (!useCache) {
    return runLookup();
  }

  const pending = runLookup().finally(() => {
    if (inFlightTonPrice === pending) {
      inFlightTonPrice = null;
    }
  });
  inFlightTonPrice = pending;
  return pending;
}

export const LEGACY_PLACEHOLDER_TON_ADDRESS = 'UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E';

export type DecodedTonAddress = {
  workchain: number;
  hash: string;
  isBounceable: boolean;
  isTestnet: boolean;
};

export type MainnetTonValidationResult =
  | {
    valid: true;
    normalized: string;
    details: {
      workchain: number;
      isBounceable: boolean;
      isTestnet: boolean;
      raw: string;
    };
  }
  | {
    valid: false;
    error: string;
  };

export function crc16xmodem(data: Uint8Array): Uint8Array {
  let crc = 0;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      if (crc & 0x8000) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc <<= 1;
      }
      crc &= 0xffff;
    }
  }
  return new Uint8Array([(crc >> 8) & 0xff, crc & 0xff]);
}

export function decodeTonAddress(address: string): DecodedTonAddress | null {
  const trimmed = address.trim();
  if (!/^[A-Za-z0-9_-]{48}$/.test(trimmed)) return null;

  let base64 = trimmed.replace(/-/g, '+').replace(/_/g, '/');
  base64 += '='.repeat((4 - (base64.length % 4)) % 4);

  let bytes: Uint8Array;
  try {
    const binary = atob(base64);
    bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }

  if (bytes.length !== 36) return null;

  const data = bytes.slice(0, 34);
  const crc = bytes.slice(34, 36);
  const computedCrc = crc16xmodem(data);
  if (computedCrc[0] !== crc[0] || computedCrc[1] !== crc[1]) return null;

  const tag = bytes[0];
  const isBounceable = (tag & 0x40) === 0;
  const isTestnet = (tag & 0x80) !== 0;
  const workchain = bytes[1] >= 128 ? bytes[1] - 256 : bytes[1];
  const hash = Array.from(bytes.slice(2, 34)).map((b) => b.toString(16).padStart(2, '0')).join('');

  return { workchain, hash, isBounceable, isTestnet };
}

export function validateMainnetTonAddress(address: unknown): MainnetTonValidationResult {
  if (typeof address !== 'string' || !address.trim()) {
    return { valid: false, error: 'Address cannot be empty.' };
  }
  const trimmed = address.trim();
  if (isPlaceholderValue(trimmed) || trimmed === LEGACY_PLACEHOLDER_TON_ADDRESS) {
    return { valid: false, error: 'Invalid TON address. Placeholder addresses are not allowed.' };
  }
  if (!/^[A-Za-z0-9_-]{48}$/.test(trimmed)) {
    return { valid: false, error: 'Address must be exactly 48 characters in base64url format.' };
  }
  if (!/^[UEk0]/i.test(trimmed)) {
    return { valid: false, error: 'Address must start with U, E, k, or 0.' };
  }

  const decoded = decodeTonAddress(trimmed);
  if (!decoded) {
    return { valid: false, error: 'Address failed checksum verification. The address may be corrupted or invalid.' };
  }
  if (decoded.isTestnet) {
    return { valid: false, error: 'Testnet addresses are not supported. Use a TON mainnet address.' };
  }
  if (decoded.workchain !== 0 && decoded.workchain !== -1) {
    return { valid: false, error: 'Unsupported TON workchain in address.' };
  }

  return {
    valid: true,
    normalized: trimmed,
    details: {
      workchain: decoded.workchain,
      isBounceable: decoded.isBounceable,
      isTestnet: decoded.isTestnet,
      raw: `${decoded.workchain}:${decoded.hash}`,
    },
  };
}

export function normalizeTonAddress(address: string): string | null {
  if (typeof address !== 'string') return null;
  const value = address.trim();
  const rawMatch = value.toLowerCase().match(/^(-?1|0):([0-9a-f]{64})$/);
  if (rawMatch) return `${rawMatch[1]}:${rawMatch[2]}`;

  const decoded = decodeTonAddress(value);
  if (!decoded || decoded.isTestnet) return null;
  return `${decoded.workchain}:${decoded.hash}`;
}

export function sameTonAddress(a: string, b: string): boolean {
  const normalizedA = normalizeTonAddress(a);
  const normalizedB = normalizeTonAddress(b);
  return normalizedA !== null && normalizedA === normalizedB;
}

export function resolveDepositRetrySender(
  storedSenderAddress: string | null | undefined,
  profileWalletAddress: string | null | undefined,
): string | null {
  const stored = typeof storedSenderAddress === 'string' ? storedSenderAddress.trim() : '';
  if (stored && !isPlaceholderValue(stored)) return stored;

  const current = typeof profileWalletAddress === 'string' ? profileWalletAddress.trim() : '';
  if (current && !isPlaceholderValue(current)) return current;

  return null;
}

export function isAlreadyProcessingDepositError(rawMessage: string): boolean {
  return rawMessage.includes('ALREADY_PROCESSING');
}

export function isTerminalDepositCreditError(rawMessage: string): boolean {
  return (
    rawMessage.includes('DEPOSIT_BELOW_MINIMUM')
    || rawMessage.includes('PLAN_AMOUNT_TOO_LOW')
    || rawMessage.includes('PLAN_DOWNGRADE_BLOCKED')
  );
}

export type DepositVerifierResultPayload = {
  status?: unknown;
  error?: unknown;
  message?: unknown;
} | null;

export function classifyDepositMonitorOutcome(
  responseOk: boolean,
  statusCode: number,
  result: DepositVerifierResultPayload,
): { outcome: 'confirmed' | 'pending' | 'failed'; message: string } {
  const status = typeof result?.status === 'string' ? result.status : null;
  if (status === 'confirmed') {
    return {
      outcome: 'confirmed',
      message: typeof result?.message === 'string' ? result.message : 'Confirmed',
    };
  }

  const rawError = typeof result?.error === 'string' ? result.error : '';
  const rawMessage = typeof result?.message === 'string' ? result.message : '';
  if (
    isAlreadyProcessingDepositError(rawError)
    || isAlreadyProcessingDepositError(rawMessage)
    || rawMessage.includes('This transaction is already being processed')
  ) {
    return {
      outcome: 'pending',
      message: 'This transaction is already being processed',
    };
  }

  const fallbackMessage = rawMessage
    || rawError
    || `Verifier returned HTTP ${statusCode}`;

  if (responseOk && status !== 'failed') {
    return {
      outcome: 'pending',
      message: fallbackMessage,
    };
  }

  return {
    outcome: 'failed',
    message: fallbackMessage,
  };
}

export function parseRetryAfterMs(headerValue: string | null | undefined, fallbackMs = 3000): number {
  const seconds = typeof headerValue === 'string' ? Number(headerValue.trim()) : NaN;
  if (!Number.isFinite(seconds) || seconds <= 0) return fallbackMs;
  return Math.min(Math.max(Math.round(seconds * 1000), 1000), 10_000);
}

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const workerCount = Math.max(1, Math.min(Math.floor(concurrency), items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  const runWorker = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current], current);
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

export type SwapRateMode = 'market' | 'fixed';
export type SwapFeeType = 'fixed' | 'percentage';
export type SwapDirection = 'mnx_to_ton' | 'ton_to_mnx';

export type SwapSettingsConfig = {
  swaps_enabled: boolean;
  rate_mode: SwapRateMode;
  avx_reference_price_usd: number;
  mnx_to_ton_rate: number;
  ton_to_mnx_rate: number;
  fee_type: SwapFeeType;
  swap_fee_mnx: number;
  swap_fee_ton: number;
  fee_percentage: number;
  min_swap_amount: number;
  max_swap_amount: number | null;
};

export function roundSwapAmount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 1_000_000 + 1e-9)) / 1_000_000;
}

function parseFiniteSwapNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function validateSwapSettingsPayload(
  body: Record<string, unknown>,
  current?: Partial<SwapSettingsConfig> | null,
): { ok: true; record: SwapSettingsConfig } | { ok: false; error: string } {
  const swapsEnabledRaw = body.swapsEnabled !== undefined ? body.swapsEnabled : (current?.swaps_enabled ?? true);
  if (typeof swapsEnabledRaw !== 'boolean') {
    return { ok: false, error: 'Swaps enabled flag must be true or false.' };
  }

  const rateModeRaw = body.rateMode !== undefined ? body.rateMode : (current?.rate_mode ?? 'market');
  if (rateModeRaw !== 'market' && rateModeRaw !== 'fixed') {
    return { ok: false, error: 'Rate mode must be either market or fixed.' };
  }

  const avxReferenceRaw = body.avxReferencePriceUsd !== undefined
    ? body.avxReferencePriceUsd
    : (current?.avx_reference_price_usd ?? 1);
  const avxReferencePriceUsd = parseFiniteSwapNumber(avxReferenceRaw);
  if (avxReferencePriceUsd === null || avxReferencePriceUsd < 0.000001 || avxReferencePriceUsd > 1_000_000) {
    return { ok: false, error: 'AVX Reference Price (USD) must be between 0.000001 and 1,000,000.' };
  }

  const mnxToTonRaw = body.mnxToTonRate !== undefined ? body.mnxToTonRate : (current?.mnx_to_ton_rate ?? 1);
  const mnxToTonRate = parseFiniteSwapNumber(mnxToTonRaw);
  if (mnxToTonRate === null || mnxToTonRate < 0.000001 || mnxToTonRate > 1_000_000) {
    return { ok: false, error: 'AVX to TON exchange rate must be between 0.000001 and 1,000,000.' };
  }

  const tonToMnxRaw = body.tonToMnxRate !== undefined ? body.tonToMnxRate : (current?.ton_to_mnx_rate ?? 1);
  const tonToMnxRate = parseFiniteSwapNumber(tonToMnxRaw);
  if (tonToMnxRate === null || tonToMnxRate < 0.000001 || tonToMnxRate > 1_000_000) {
    return { ok: false, error: 'TON to AVX exchange rate must be between 0.000001 and 1,000,000.' };
  }

  const feeTypeRaw = body.feeType !== undefined ? body.feeType : (current?.fee_type ?? 'fixed');
  if (feeTypeRaw !== 'fixed' && feeTypeRaw !== 'percentage') {
    return { ok: false, error: 'Swap fee type must be either fixed or percentage.' };
  }

  const feeMnxRaw = body.swapFeeMnx !== undefined ? body.swapFeeMnx : (current?.swap_fee_mnx ?? 0.1);
  const swapFeeMnx = parseFiniteSwapNumber(feeMnxRaw);
  if (swapFeeMnx === null || swapFeeMnx < 0 || swapFeeMnx > 100_000) {
    return { ok: false, error: 'AVX swap fee must be between 0 and 100,000.' };
  }

  const feeTonRaw = body.swapFeeTon !== undefined ? body.swapFeeTon : (current?.swap_fee_ton ?? 0.1);
  const swapFeeTon = parseFiniteSwapNumber(feeTonRaw);
  if (swapFeeTon === null || swapFeeTon < 0 || swapFeeTon > 100_000) {
    return { ok: false, error: 'TON swap fee must be between 0 and 100,000.' };
  }

  const feePctRaw = body.feePercentage !== undefined ? body.feePercentage : (current?.fee_percentage ?? 0);
  const feePercentage = parseFiniteSwapNumber(feePctRaw);
  if (feePercentage === null || feePercentage < 0 || feePercentage >= 100) {
    return { ok: false, error: 'Percentage swap fee must be at least 0% and less than 100%.' };
  }

  const minSwapRaw = body.minSwapAmount !== undefined ? body.minSwapAmount : (current?.min_swap_amount ?? 1);
  const minSwapAmount = parseFiniteSwapNumber(minSwapRaw);
  if (minSwapAmount === null || minSwapAmount < 0.000001 || minSwapAmount > 1_000_000) {
    return { ok: false, error: 'Minimum swap amount must be between 0.000001 and 1,000,000.' };
  }

  const maxSwapRaw = body.maxSwapAmount !== undefined ? body.maxSwapAmount : (current?.max_swap_amount ?? null);
  let maxSwapAmount: number | null = null;
  if (maxSwapRaw !== null && maxSwapRaw !== '' && maxSwapRaw !== undefined) {
    const parsedMax = parseFiniteSwapNumber(maxSwapRaw);
    if (parsedMax === null || parsedMax <= 0 || parsedMax > 1_000_000_000) {
      return { ok: false, error: 'Maximum swap amount must be greater than 0 and up to 1,000,000,000.' };
    }
    if (parsedMax < minSwapAmount) {
      return { ok: false, error: 'Maximum swap amount must be greater than or equal to the minimum swap amount.' };
    }
    maxSwapAmount = roundSwapAmount(parsedMax);
  }

  return {
    ok: true,
    record: {
      swaps_enabled: swapsEnabledRaw,
      rate_mode: rateModeRaw,
      avx_reference_price_usd: roundSwapAmount(avxReferencePriceUsd),
      mnx_to_ton_rate: roundSwapAmount(mnxToTonRate),
      ton_to_mnx_rate: roundSwapAmount(tonToMnxRate),
      fee_type: feeTypeRaw,
      swap_fee_mnx: roundSwapAmount(swapFeeMnx),
      swap_fee_ton: roundSwapAmount(swapFeeTon),
      fee_percentage: roundSwapAmount(feePercentage),
      min_swap_amount: roundSwapAmount(minSwapAmount),
      max_swap_amount: maxSwapAmount,
    },
  };
}

export type SwapQuoteResult =
  | {
    ok: true;
    direction: SwapDirection;
    rateMode: SwapRateMode;
    feeType: SwapFeeType;
    rate: number;
    displayRate: number;
    fee: number;
    feeToken: 'AVX' | 'TON';
    amountOut: number;
    totalDeduct: number;
  }
  | {
    ok: false;
    error: string;
    message: string;
  };

export function computeSwapQuote(input: {
  direction: SwapDirection;
  amountIn: number;
  settings: SwapSettingsConfig;
  tonMarketPriceUsd?: number | null;
}): SwapQuoteResult {
  const { direction, amountIn, settings, tonMarketPriceUsd } = input;
  if (!settings.swaps_enabled) {
    return { ok: false, error: 'SWAPS_DISABLED', message: 'Swaps are temporarily disabled.' };
  }
  if (!Number.isFinite(amountIn) || amountIn <= 0) {
    return { ok: false, error: 'AMOUNT_INVALID', message: 'Amount must be positive' };
  }
  if (amountIn < settings.min_swap_amount) {
    return { ok: false, error: 'MINIMUM_AMOUNT', message: `Minimum swap amount is ${settings.min_swap_amount}` };
  }
  if (settings.max_swap_amount !== null && amountIn > settings.max_swap_amount) {
    return { ok: false, error: 'MAXIMUM_AMOUNT', message: `Maximum swap amount is ${settings.max_swap_amount}` };
  }

  let rate: number;
  let displayRate: number;
  let outputMultiplier: number;
  if (settings.rate_mode === 'fixed') {
    const dirRate = direction === 'mnx_to_ton' ? settings.mnx_to_ton_rate : settings.ton_to_mnx_rate;
    if (!Number.isFinite(dirRate) || dirRate <= 0 || dirRate > 1_000_000) {
      return { ok: false, error: 'INVALID_RATE', message: 'Configured swap rate is invalid' };
    }
    rate = dirRate;
    displayRate = dirRate;
    outputMultiplier = dirRate;
  } else {
    if (!isValidTonUsdPrice(tonMarketPriceUsd)) {
      return { ok: false, error: 'PRICE_UNAVAILABLE', message: 'Live TON market price is invalid or unavailable' };
    }
    const avxRefUsd = settings.avx_reference_price_usd ?? 1;
    if (typeof avxRefUsd !== 'number' || !Number.isFinite(avxRefUsd) || avxRefUsd <= 0 || avxRefUsd > 1_000_000) {
      return { ok: false, error: 'INVALID_RATE', message: 'Configured AVX reference price is invalid' };
    }
    rate = avxRefUsd / tonMarketPriceUsd;
    displayRate = direction === 'mnx_to_ton'
      ? avxRefUsd / tonMarketPriceUsd
      : tonMarketPriceUsd / avxRefUsd;
    outputMultiplier = displayRate;
  }

  const fee = settings.fee_type === 'percentage'
    ? roundSwapAmount(amountIn * (settings.fee_percentage / 100))
    : roundSwapAmount(direction === 'mnx_to_ton' ? settings.swap_fee_mnx : settings.swap_fee_ton);

  const amountOut = roundSwapAmount(amountIn * outputMultiplier);
  if (amountOut <= 0) {
    return { ok: false, error: 'AMOUNT_TOO_SMALL', message: 'Swap amount too small' };
  }

  return {
    ok: true,
    direction,
    rateMode: settings.rate_mode,
    feeType: settings.fee_type,
    rate,
    displayRate,
    fee,
    feeToken: direction === 'mnx_to_ton' ? 'AVX' : 'TON',
    amountOut,
    totalDeduct: roundSwapAmount(amountIn + fee),
  };
}

export type WithdrawalPlanTier = {
  id: string;
  name: string;
  price: number;
  sort_order?: number | null;
  mining_rate?: number | null;
  is_active?: boolean | null;
};

export type WithdrawalPlanUpgradeEvaluation = {
  allowed: boolean;
  currentPlan: WithdrawalPlanTier | null;
  nextPlan: WithdrawalPlanTier | null;
};

export function evaluateWithdrawalPlanUpgradeRequirement(
  requireNextPlanUpgrade: boolean,
  plans: readonly WithdrawalPlanTier[],
  currentPlanId: string | null | undefined,
): WithdrawalPlanUpgradeEvaluation {
  if (!requireNextPlanUpgrade) {
    return { allowed: true, currentPlan: null, nextPlan: null };
  }

  const orderedActivePlans = plans
    .filter((plan) => plan.is_active !== false)
    .slice()
    .sort((a, b) => {
      const orderDiff = (a.sort_order ?? 0) - (b.sort_order ?? 0);
      if (orderDiff !== 0) return orderDiff;
      const priceDiff = Number(a.price) - Number(b.price);
      if (priceDiff !== 0) return priceDiff;
      const rateDiff = Number(a.mining_rate ?? 0) - Number(b.mining_rate ?? 0);
      if (rateDiff !== 0) return rateDiff;
      return a.id.localeCompare(b.id);
    });

  if (orderedActivePlans.length === 0) {
    return { allowed: true, currentPlan: null, nextPlan: null };
  }

  let currentPlan: WithdrawalPlanTier | null = currentPlanId
    ? (plans.find((plan) => plan.id === currentPlanId) ?? null)
    : null;

  if (!currentPlan) {
    currentPlan = orderedActivePlans.find((plan) => Number(plan.price) <= 0) ?? null;
  }

  const currentPrice = currentPlan ? Number(currentPlan.price) : 0;
  let nextPlan: WithdrawalPlanTier | null = null;

  if (currentPlan && currentPlan.is_active !== false) {
    const currentIndex = orderedActivePlans.findIndex((plan) => plan.id === currentPlan.id);
    const candidates = currentIndex >= 0 ? orderedActivePlans.slice(currentIndex + 1) : orderedActivePlans;
    nextPlan = candidates.find((plan) => Number(plan.price) > currentPrice) ?? null;
  } else {
    nextPlan = orderedActivePlans.find((plan) => Number(plan.price) > currentPrice) ?? null;
  }

  if (nextPlan) {
    return { allowed: false, currentPlan, nextPlan };
  }

  return { allowed: true, currentPlan, nextPlan: null };
}

export function evaluateWithdrawalTaskCompletionRequirement(
  enabled: boolean,
  minimumCompletedTasks: number,
  completedTasksCount: number,
): { allowed: boolean; requiredTasks: number; completedTasks: number } {
  const requiredTasks = Number.isInteger(minimumCompletedTasks) && minimumCompletedTasks >= 1
    ? minimumCompletedTasks
    : 1;
  const completedTasks = Number.isFinite(completedTasksCount) && completedTasksCount > 0
    ? Math.floor(completedTasksCount)
    : 0;

  if (!enabled) {
    return { allowed: true, requiredTasks, completedTasks };
  }

  return {
    allowed: completedTasks >= requiredTasks,
    requiredTasks,
    completedTasks,
  };
}

export type EligibleTaskForWithdrawal = {
  id: string;
  is_active?: boolean | null;
  verification_type?: string | null;
  verification_channel_id?: string | null;
};

export type TaskCompletionForWithdrawal = {
  task_id?: string | null;
  channel_id?: string | null;
};

export function countEligibleTaskProgress(params: {
  tasks: readonly EligibleTaskForWithdrawal[];
  completions: readonly TaskCompletionForWithdrawal[];
  hasPaidWithdrawal: boolean;
}): { totalEligibleTasks: number; completedEligibleTasks: number } {
  let totalEligibleTasks = 0;
  let completedEligibleTasks = 0;

  for (const task of params.tasks) {
    if (task.is_active === false) continue;

    const isCompleted = params.completions.some(
      (completion) =>
        completion.task_id === task.id
        && (
          task.verification_type !== 'channel_join_request'
          || (completion.channel_id ?? null) === (task.verification_channel_id ?? null)
        ),
    );

    if (task.verification_type === 'first_withdrawal' && !params.hasPaidWithdrawal && !isCompleted) {
      continue;
    }

    totalEligibleTasks += 1;
    if (isCompleted) {
      completedEligibleTasks += 1;
    }
  }

  return { totalEligibleTasks, completedEligibleTasks };
}

export function evaluateWithdrawalTaskUpgradeRequirement(params: {
  enabled: boolean;
  completedEligibleTasks: number;
  totalEligibleTasks: number;
}): {
  allowed: boolean;
  completedTasks: number;
  requiredTasks: number;
  totalEligibleTasks: number;
} {
  const totalEligibleTasks = Number.isFinite(params.totalEligibleTasks) && params.totalEligibleTasks > 0
    ? Math.floor(params.totalEligibleTasks)
    : 0;
  const completedTasks = Number.isFinite(params.completedEligibleTasks) && params.completedEligibleTasks > 0
    ? Math.min(Math.floor(params.completedEligibleTasks), totalEligibleTasks > 0 ? totalEligibleTasks : Math.floor(params.completedEligibleTasks))
    : 0;

  if (!params.enabled || totalEligibleTasks === 0 || completedTasks >= totalEligibleTasks) {
    return {
      allowed: true,
      completedTasks,
      requiredTasks: completedTasks,
      totalEligibleTasks,
    };
  }

  return {
    allowed: false,
    completedTasks,
    requiredTasks: completedTasks + 1,
    totalEligibleTasks,
  };
}

export type SpinPrizeValidationRow = {
  id: string;
  is_active?: boolean | null;
  probability: number | string;
};

export type SpinProbabilityUpdateEntry = {
  id: string;
  probability: number;
};

export function validateSpinProbabilityUpdates(
  prizesInDb: readonly SpinPrizeValidationRow[],
  submittedUpdates: readonly SpinProbabilityUpdateEntry[],
): { ok: true; updates: SpinProbabilityUpdateEntry[]; activeTotal: number } | { ok: false; error: string } {
  if (prizesInDb.length === 0) {
    return { ok: false, error: 'No spin prizes found' };
  }

  const prizeById = new Map(prizesInDb.map((prize) => [prize.id, prize]));
  const updateMap = new Map<string, number>();

  for (const entry of submittedUpdates) {
    const existing = prizeById.get(entry.id);
    if (!existing) {
      return { ok: false, error: 'Unknown spin prize id' };
    }
    if (updateMap.has(entry.id)) {
      return { ok: false, error: 'Duplicate spin prize id in updates' };
    }
    if (typeof entry.probability !== 'number' || !Number.isFinite(entry.probability) || entry.probability < 0 || entry.probability > 100) {
      return { ok: false, error: 'Each probability must be a number between 0 and 100' };
    }
    if (existing.is_active === false) {
      const currentProb = Math.round(Number(existing.probability) * 100) / 100;
      const nextProb = Math.round(entry.probability * 100) / 100;
      if (nextProb !== currentProb) {
        return { ok: false, error: 'Inactive slices cannot be updated. Only active slices can be edited and counted toward 100%.' };
      }
      continue;
    }
    updateMap.set(entry.id, entry.probability);
  }

  const activePrizes = prizesInDb.filter((prize) => prize.is_active !== false);
  if (activePrizes.length === 0) {
    return { ok: false, error: 'No active spin slices found' };
  }

  const total = activePrizes.reduce((sum, prize) => {
    const updated = updateMap.get(prize.id);
    return sum + (updated !== undefined ? updated : Number(prize.probability));
  }, 0);
  const rounded = Math.round(total * 100) / 100;

  if (rounded !== 100) {
    return {
      ok: false,
      error: `Active slice probabilities must total exactly 100%. Current active total: ${rounded.toFixed(2)}%`,
    };
  }

  const activeUpdates: SpinProbabilityUpdateEntry[] = [];
  for (const [id, probability] of updateMap.entries()) {
    activeUpdates.push({ id, probability });
  }

  return { ok: true, updates: activeUpdates, activeTotal: rounded };
}

export function buildProfileSearchFilters(rawSearch: string): string[] {
  const trimmed = rawSearch.trim();
  if (!trimmed) return [];
  const withoutAt = trimmed.replace(/^@+/, '');
  const sanitized = sanitizePostgrestSearch(withoutAt);
  const filters: string[] = [];
  if (sanitized) {
    filters.push(`username.ilike.%${sanitized}%`);
    if (!trimmed.startsWith('@')) {
      filters.push(`first_name.ilike.%${sanitized}%`);
    }
  }
  if (!trimmed.startsWith('@') && /^\d+$/.test(trimmed)) {
    filters.push(`tg_id.eq.${trimmed}`);
  }
  if (isUuid(trimmed)) {
    filters.push(`id.eq.${trimmed}`);
  }
  return filters;
}

export function buildTransactionOrFilters(rawSearch: string, matchingProfileIds: readonly string[]): string[] {
  const trimmed = rawSearch.trim();
  if (!trimmed) return [];
  const filters: string[] = [];
  if (matchingProfileIds.length > 0) {
    filters.push(`profile_id.in.(${matchingProfileIds.join(',')})`);
  }
  if (!trimmed.startsWith('@')) {
    const sanitized = sanitizePostgrestSearch(trimmed);
    if (sanitized) {
      filters.push(
        `type.ilike.%${sanitized}%`,
        `description.ilike.%${sanitized}%`,
        `status.ilike.%${sanitized}%`,
        `tx_hash.ilike.%${sanitized}%`,
        `token.ilike.%${sanitized}%`,
      );
    }
    if (isUuid(trimmed)) {
      filters.push(`id.eq.${trimmed}`, `profile_id.eq.${trimmed}`);
    }
  }
  return filters;
}

export function buildSpinOrFilters(rawSearch: string, matchingProfileIds: readonly string[]): string[] {
  const trimmed = rawSearch.trim();
  if (!trimmed) return [];
  const filters: string[] = [];
  if (matchingProfileIds.length > 0) {
    filters.push(`profile_id.in.(${matchingProfileIds.join(',')})`);
  }
  if (!trimmed.startsWith('@')) {
    const sanitized = sanitizePostgrestSearch(trimmed);
    if (sanitized) {
      filters.push(
        `reward_status.ilike.%${sanitized}%`,
        `prize_label.ilike.%${sanitized}%`,
        `probability_config.ilike.%${sanitized}%`,
      );
    }
    if (isUuid(trimmed)) {
      filters.push(`id.eq.${trimmed}`, `profile_id.eq.${trimmed}`);
    }
  }
  return filters;
}

export function calculateAllTimeSpinAwarded(
  rows: readonly { prize_amount?: number | string | null; reward_status?: string | null }[],
): number {
  let total = 0;
  for (const row of rows) {
    if (row.reward_status === 'failed') continue;
    const value = Number(row.prize_amount ?? 0);
    if (Number.isFinite(value)) total += value;
  }
  return total;
}

export type ReferralWalletProfile = {
  wallet_address?: string | null;
  first_wallet_connected_at?: string | null;
};

export function hasConnectedWalletForReferral(
  profile: ReferralWalletProfile | null | undefined,
): boolean {
  if (!profile) return false;
  if (typeof profile.first_wallet_connected_at === 'string' && profile.first_wallet_connected_at.trim() !== '') {
    return true;
  }
  return typeof profile.wallet_address === 'string' && profile.wallet_address.trim() !== '';
}

export function isReferralCountedForRequirement(
  referredProfile: ReferralWalletProfile | null | undefined,
  walletConnectionRequired: boolean,
): boolean {
  if (!walletConnectionRequired) return true;
  return hasConnectedWalletForReferral(referredProfile);
}

export function isReferralRewardEligible(
  referredProfile: ReferralWalletProfile | null | undefined,
  walletConnectionRequired: boolean,
): boolean {
  if (!walletConnectionRequired) return true;
  return hasConnectedWalletForReferral(referredProfile);
}

const UTC_ALIAS_TIMEZONES = new Set([
  'utc',
  'etc/utc',
  'gmt',
  'etc/gmt',
  'etc/gmt+0',
  'etc/gmt-0',
  'gmt+0',
  'gmt-0',
  'uct',
  'etc/uct',
  'greenwich',
  'universal',
  'zulu',
]);

const FRACTIONAL_OFFSET_IANA_ZONES: Record<number, string> = {
  [-570]: 'Pacific/Marquesas',
  [-210]: 'America/St_Johns',
  [-150]: 'America/St_Johns',
  [210]: 'Asia/Tehran',
  [270]: 'Asia/Kabul',
  [330]: 'Asia/Kolkata',
  [345]: 'Asia/Kathmandu',
  [390]: 'Asia/Yangon',
  [525]: 'Australia/Eucla',
  [570]: 'Australia/Darwin',
  [630]: 'Australia/Lord_Howe',
  [765]: 'Pacific/Chatham',
  [825]: 'Pacific/Chatham',
};

export function isUtcAliasTimeZone(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return UTC_ALIAS_TIMEZONES.has(value.trim().toLowerCase());
}

export function resolveIanaTimeZoneFromOffsetMinutes(offsetMinutes: number): string | null {
  if (!Number.isFinite(offsetMinutes)) return null;
  const rounded = Math.round(offsetMinutes);
  if (rounded < -720 || rounded > 840) return null;
  if (rounded === 0) return 'UTC';
  if (rounded % 60 === 0) {
    const hours = rounded / 60;
    const candidate = hours > 0 ? `Etc/GMT-${hours}` : `Etc/GMT+${Math.abs(hours)}`;
    return isValidIanaTimeZone(candidate) ? candidate : null;
  }
  const mapped = FRACTIONAL_OFFSET_IANA_ZONES[rounded];
  return mapped && isValidIanaTimeZone(mapped) ? mapped : null;
}

export function isValidIanaTimeZone(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 100) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function normalizeClientTimeZone(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 100) return null;
  const offsetMatch = trimmed.match(/^(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i);
  if (offsetMatch) {
    const sign = offsetMatch[1] === '-' ? -1 : 1;
    const hours = Number(offsetMatch[2]);
    const minutes = Number(offsetMatch[3] ?? '0');
    if (hours <= 14 && minutes < 60) {
      return resolveIanaTimeZoneFromOffsetMinutes(sign * (hours * 60 + minutes));
    }
  }
  if (!isValidIanaTimeZone(trimmed)) return null;
  return trimmed;
}

export function parseBonusSpinDeadline(value: string | Date | null | undefined): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const sqlUtcMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[\sT](\d{2}):(\d{2})(?::(\d{2}))?\s*UTC$/i);
  if (sqlUtcMatch) {
    const year = Number(sqlUtcMatch[1]);
    const month = Number(sqlUtcMatch[2]);
    const day = Number(sqlUtcMatch[3]);
    const hour = Number(sqlUtcMatch[4]);
    const minute = Number(sqlUtcMatch[5]);
    const second = Number(sqlUtcMatch[6] ?? '0');
    const ms = Date.UTC(year, month - 1, day, hour, minute, second);
    const parsed = new Date(ms);
    if (
      parsed.getUTCFullYear() === year
      && parsed.getUTCMonth() === month - 1
      && parsed.getUTCDate() === day
      && parsed.getUTCHours() === hour
      && parsed.getUTCMinutes() === minute
      && parsed.getUTCSeconds() === second
    ) {
      return parsed;
    }
    return null;
  }

  const dmyUtcMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4}),\s*(\d{2}):(\d{2})\s*UTC$/i);
  if (dmyUtcMatch) {
    const candidate = new Date(`${dmyUtcMatch[2]} ${dmyUtcMatch[1]}, ${dmyUtcMatch[3]} ${dmyUtcMatch[4]}:${dmyUtcMatch[5]}:00 UTC`);
    return Number.isNaN(candidate.getTime()) ? null : candidate;
  }

  let normalizedIso = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)
    ? trimmed.replace(/\s+/, 'T')
    : trimmed;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?[+-]\d{2}$/.test(normalizedIso)) {
    normalizedIso = `${normalizedIso}:00`;
  }
  const parsed = new Date(normalizedIso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatBonusSpinLocalDeadline(
  value: string | Date | null | undefined,
  timeZone?: string | null,
): string {
  const date = parseBonusSpinDeadline(value);
  if (!date) return '';
  const resolvedZone = normalizeClientTimeZone(timeZone) ?? 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    hourCycle: 'h12',
    timeZone: resolvedZone,
  }).formatToParts(date);
  const partMap = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const month = partMap.month ?? '';
  const day = partMap.day ?? '';
  const year = partMap.year ?? '';
  const hour = (partMap.hour ?? '12').padStart(2, '0');
  const minute = (partMap.minute ?? '00').padStart(2, '0');
  const dayPeriod = (partMap.dayPeriod ?? '').toUpperCase();
  if (!month || !day || !year || !dayPeriod) {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: resolvedZone,
    }).format(date).replace(/\u202f/g, ' ');
  }
  return `${month} ${day}, ${year}, ${hour}:${minute} ${dayPeriod}`;
}

export function formatBonusSpinTelegramMessage(params: {
  amount: number;
  claimDeadline: string | Date | null | undefined;
  recipientTimeZone?: string | null;
}): string {
  const formattedDeadline = params.claimDeadline
    ? formatBonusSpinLocalDeadline(params.claimDeadline, params.recipientTimeZone)
    : '';
  const claimLine = formattedDeadline
    ? `⏳ Claim by <b>${formattedDeadline}</b>.`
    : '♾️ Claim anytime from Spin & Win.';
  return [
    `<b>🎁 Bonus Spins Available</b>`,
    ``,
    `You received <b>${params.amount}</b> bonus spin${params.amount === 1 ? '' : 's'} from AUREVIX.`,
    claimLine,
    ``,
    `Tap below to claim your bonus and use it in Spin & Win.`,
  ].join('\n');
}

export const NOTIFICATION_BATCH_SIZE = 250;
export const NOTIFICATION_TELEGRAM_PACE_SIZE = 25;
export const NOTIFICATION_TELEGRAM_PACE_MS = 1000;
export const NOTIFICATION_TELEGRAM_CONCURRENCY = 10;

export function buildNotificationEventKey(campaignId: string, profileId: string): string {
  return `campaign:${campaignId}:${profileId}`;
}

export function buildNotificationBatchKey(sendId: string, cursor: string | null): string {
  return `${sendId}:all:${cursor ?? 'start'}`;
}

export function formatAnnouncementTelegramPayload(params: {
  title: string;
  message: string;
  appUrl?: string | null;
}): {
  text: string;
  parse_mode: 'HTML';
  reply_markup?: { inline_keyboard: [[{ text: string; web_app: { url: string } }]] };
} {
  return {
    text: `<b>${escapeHtml(params.title)}</b>\n\n${escapeHtml(params.message)}`,
    parse_mode: 'HTML',
    ...(params.appUrl
      ? {
          reply_markup: {
            inline_keyboard: [[
              { text: 'Open AUREVIX', web_app: { url: params.appUrl } },
            ]],
          },
        }
      : {}),
  };
}

export function sliceKeysetBatchPage<T extends { id: string }>(
  fetchedRows: readonly T[],
  batchSize = NOTIFICATION_BATCH_SIZE,
): { rows: T[]; hasMore: boolean; nextCursor: string | null } {
  const safeLimit = Math.max(1, Math.floor(batchSize));
  const hasMore = fetchedRows.length > safeLimit;
  const rows = hasMore ? fetchedRows.slice(0, safeLimit) : [...fetchedRows];
  const nextCursor = hasMore && rows.length > 0 ? rows[rows.length - 1].id : null;
  return { rows, hasMore, nextCursor };
}

export function partitionNotificationBatchRecipients<T extends { id: string; tg_id: number | null }>(
  batchRecipients: readonly T[],
  existingRows: readonly { id: string; profile_id: string; telegram_message_id: number | null }[],
  deliveryChannel: 'both' | 'bot' | 'chat',
): {
  missingProfileIds: string[];
  telegramRecipientsToSend: { recipient: T; notificationId: string }[];
  skippedAlreadyDeliveredCount: number;
  notificationIdByProfileId: Map<string, string>;
} {
  const existingByProfileId = new Map<string, { id: string; profile_id: string; telegram_message_id: number | null }>();
  const notificationIdByProfileId = new Map<string, string>();
  for (const row of existingRows) {
    if (!existingByProfileId.has(row.profile_id)) {
      existingByProfileId.set(row.profile_id, row);
      notificationIdByProfileId.set(row.profile_id, row.id);
    }
  }

  const missingProfileIds: string[] = [];
  const telegramRecipientsToSend: { recipient: T; notificationId: string }[] = [];
  let skippedAlreadyDeliveredCount = 0;

  for (const recipient of batchRecipients) {
    const existing = existingByProfileId.get(recipient.id);
    if (!existing) {
      missingProfileIds.push(recipient.id);
      continue;
    }

    if (deliveryChannel === 'bot') {
      skippedAlreadyDeliveredCount += 1;
      continue;
    }

    if (typeof existing.telegram_message_id === 'number') {
      skippedAlreadyDeliveredCount += 1;
      continue;
    }

    if (recipient.tg_id) {
      telegramRecipientsToSend.push({ recipient, notificationId: existing.id });
    }
  }

  return {
    missingProfileIds,
    telegramRecipientsToSend,
    skippedAlreadyDeliveredCount,
    notificationIdByProfileId,
  };
}

export function computeRemainingPaceDelayMs(
  elapsedMs: number,
  paceMs = NOTIFICATION_TELEGRAM_PACE_MS,
): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return paceMs;
  return Math.max(0, paceMs - elapsedMs);
}


