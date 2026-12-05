import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  buildCorsHeadersFromOrigin,
  classifyDepositMonitorOutcome,
  computeSwapQuote,
  constantTimeEqual,
  createTtlCoalescer,
  decodeTonAddress,
  escapeHtml,
  fetchLiveTonMarketPrice,
  fetchWithTimeout,
  formatBonusSpinLocalDeadline,
  formatBonusSpinTelegramMessage,
  getEnvValue,
  isAdminSecretMatch,
  isAlreadyProcessingDepositError,
  isPlaceholderValue,
  isTelegramAuthDateValid,
  isTerminalDepositCreditError,
  isUtcAliasTimeZone,
  isUuid,
  isValidIanaTimeZone,
  isValidTelegramBotTokenFormat,
  isValidTelegramWebhookSecret,
  LEGACY_PLACEHOLDER_TON_ADDRESS,
  normalizeClientTimeZone,
  normalizeTonAddress,
  parseAllowedOrigins,
  parseBonusSpinDeadline,
  parsePublicCatalogRequest,
  parseRetryAfterMs,
  PLAN_ICON_ALLOWLIST,
  PUBLIC_CATALOG_SELECT_FIELDS,
  resolveCorsOrigin,
  resolveDepositRetrySender,
  roundSwapAmount,
  runWithConcurrency,
  sameTonAddress,
  sanitizePostgrestSearch,
  TASK_ICON_ALLOWLIST,
  validateAdminPlanUpdatePayload,
  validateAdminTaskCreatePayload,
  validateAdminTaskUpdatePayload,
  validateMainnetTonAddress,
  validateSafeTaskActionUrl,
  validateSwapSettingsPayload,
  verifyTelegramInitDataHmac,
  verifyTelegramInitDataHmacDetailed,
  buildProfileSearchFilters,
  buildSpinOrFilters,
  buildTransactionOrFilters,
  calculateAllTimeSpinAwarded,
  dailyMiningRateToHourly,
  hourlyMiningRateToDaily,
  validateSpinProbabilityUpdates,
  hasConnectedWalletForReferral,
  isReferralCountedForRequirement,
  isReferralRewardEligible,
  NOTIFICATION_BATCH_SIZE,
  NOTIFICATION_TELEGRAM_PACE_SIZE,
  NOTIFICATION_TELEGRAM_PACE_MS,
  NOTIFICATION_TELEGRAM_CONCURRENCY,
  buildNotificationEventKey,
  buildNotificationBatchKey,
  formatAnnouncementTelegramPayload,
  sliceKeysetBatchPage,
  partitionNotificationBatchRecipients,
  computeRemainingPaceDelayMs,
} from './core.ts';
import {
  buildBonusSpinReplyMarkup,
  buildBonusSpinTelegramPayload,
  editBonusSpinTelegramMessageWithRetry,
  hasRecordedBonusSpinDelivery,
  isTelegramNotModifiedDescription,
  isTelegramPermanentEditDescription,
  recordBonusSpinTelegramDelivery,
  resolveEffectiveBonusSpinTimeZone,
  scheduleBackgroundTask,
  sendBonusSpinTelegramMessageWithRetry,
  syncBonusSpinTelegramMessagesForProfile,
  verifyBonusSpinDeliveryOwnership,
} from './bonusSpinTelegram.ts';

export {
  classifyDepositMonitorOutcome,
  computeSwapQuote,
  constantTimeEqual,
  createTtlCoalescer,
  decodeTonAddress,
  escapeHtml,
  fetchLiveTonMarketPrice,
  fetchWithTimeout,
  formatBonusSpinLocalDeadline,
  formatBonusSpinTelegramMessage,
  isAlreadyProcessingDepositError,
  isPlaceholderValue,
  isTelegramAuthDateValid,
  isTerminalDepositCreditError,
  isUtcAliasTimeZone,
  isUuid,
  isValidIanaTimeZone,
  isValidTelegramBotTokenFormat,
  isValidTelegramWebhookSecret,
  LEGACY_PLACEHOLDER_TON_ADDRESS,
  normalizeClientTimeZone,
  normalizeTonAddress,
  parseBonusSpinDeadline,
  parsePublicCatalogRequest,
  parseRetryAfterMs,
  PLAN_ICON_ALLOWLIST,
  PUBLIC_CATALOG_SELECT_FIELDS,
  resolveDepositRetrySender,
  roundSwapAmount,
  runWithConcurrency,
  sameTonAddress,
  sanitizePostgrestSearch,
  TASK_ICON_ALLOWLIST,
  validateAdminPlanUpdatePayload,
  validateAdminTaskCreatePayload,
  validateAdminTaskUpdatePayload,
  validateMainnetTonAddress,
  validateSafeTaskActionUrl,
  validateSwapSettingsPayload,
  verifyTelegramInitDataHmac,
  verifyTelegramInitDataHmacDetailed,
  buildProfileSearchFilters,
  buildSpinOrFilters,
  buildTransactionOrFilters,
  calculateAllTimeSpinAwarded,
  dailyMiningRateToHourly,
  hourlyMiningRateToDaily,
  validateSpinProbabilityUpdates,
  hasConnectedWalletForReferral,
  isReferralCountedForRequirement,
  isReferralRewardEligible,
  NOTIFICATION_BATCH_SIZE,
  NOTIFICATION_TELEGRAM_PACE_SIZE,
  NOTIFICATION_TELEGRAM_PACE_MS,
  NOTIFICATION_TELEGRAM_CONCURRENCY,
  buildNotificationEventKey,
  buildNotificationBatchKey,
  formatAnnouncementTelegramPayload,
  sliceKeysetBatchPage,
  partitionNotificationBatchRecipients,
  computeRemainingPaceDelayMs,
  buildBonusSpinReplyMarkup,
  buildBonusSpinTelegramPayload,
  editBonusSpinTelegramMessageWithRetry,
  hasRecordedBonusSpinDelivery,
  isTelegramNotModifiedDescription,
  isTelegramPermanentEditDescription,
  recordBonusSpinTelegramDelivery,
  resolveEffectiveBonusSpinTimeZone,
  scheduleBackgroundTask,
  sendBonusSpinTelegramMessageWithRetry,
  syncBonusSpinTelegramMessagesForProfile,
  verifyBonusSpinDeliveryOwnership,
};

const serviceClientPool = new Map<string, SupabaseClient>();

export function getServiceSupabaseClient(supabaseUrl: string, serviceRoleKey: string): SupabaseClient {
  const poolKey = `${supabaseUrl}::${serviceRoleKey}`;
  const existing = serviceClientPool.get(poolKey);
  if (existing) return existing;
  const client = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  serviceClientPool.set(poolKey, client);
  return client;
}

export function getEnv(name: string): string | null {
  return getEnvValue((key) => Deno.env.get(key), name);
}

export function isAdminAuthorized(req: Request): boolean {
  return isAdminSecretMatch(req.headers.get('x-admin-secret'), getEnv('ADMIN_SECRET'));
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

export function getConfiguredAllowedOrigins(): string[] {
  return parseAllowedOrigins(getEnv('ALLOWED_ORIGIN'), getAppUrl());
}

export function buildCorsHeadersForRequest(
  req: Request,
  methods = 'GET, POST, PUT, DELETE, OPTIONS',
  extraHeaders = '',
): Record<string, string> {
  const allowedOrigins = getConfiguredAllowedOrigins();
  const resolvedOrigin = resolveCorsOrigin(req.headers.get('origin'), allowedOrigins);
  return buildCorsHeadersFromOrigin(resolvedOrigin, methods, extraHeaders);
}

export function corsPreflightResponse(
  req: Request,
  methods = 'GET, POST, PUT, DELETE, OPTIONS',
  extraHeaders = '',
): Response {
  const headers = buildCorsHeadersForRequest(req, methods, extraHeaders);
  const requestOrigin = req.headers.get('origin');
  if (requestOrigin && !headers['Access-Control-Allow-Origin']) {
    return new Response(null, { status: 403, headers });
  }
  return new Response(null, { status: 200, headers });
}

export function createJsonResponder(
  req: Request,
  methods = 'GET, POST, PUT, DELETE, OPTIONS',
  extraHeaders = '',
) {
  const corsHeaders = buildCorsHeadersForRequest(req, methods, extraHeaders);
  return (body: unknown, status = 200, responseHeaders?: Record<string, string>): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', ...(responseHeaders ?? {}) },
    });
}
