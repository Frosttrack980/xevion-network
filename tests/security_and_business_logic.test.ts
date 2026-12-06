import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCorsHeadersFromOrigin,
  classifyDepositMonitorOutcome,
  computeSwapQuote as computeBackendSwapQuote,
  buildProfileSearchFilters,
  buildSpinOrFilters,
  buildTransactionOrFilters,
  calculateAllTimeSpinAwarded,
  constantTimeEqual,
  countEligibleTaskProgress,
  crc16xmodem,
  createTtlCoalescer,
  dailyMiningRateToHourly,
  decodeTonAddress,
  escapeHtml,
  evaluateWithdrawalPlanUpgradeRequirement,
  evaluateWithdrawalTaskCompletionRequirement,
  evaluateWithdrawalTaskUpgradeRequirement,
  fetchWithTimeout,
  formatBonusSpinLocalDeadline as formatBackendBonusSpinLocalDeadline,
  formatBonusSpinTelegramMessage,
  getEnvValue,
  hasConnectedWalletForReferral,
  hourlyMiningRateToDaily,
  isAdminSecretMatch,
  isAlreadyProcessingDepositError,
  isPlaceholderValue,
  isReferralCountedForRequirement,
  isReferralRewardEligible,
  isTelegramAuthDateValid,
  isTerminalDepositCreditError,
  isUtcAliasTimeZone,
  isUuid,
  isValidIanaTimeZone as isValidBackendIanaTimeZone,
  isValidTelegramBotTokenFormat,
  isValidTelegramWebhookSecret,
  LEGACY_PLACEHOLDER_TON_ADDRESS,
  normalizeClientTimeZone,
  normalizeTonAddress,
  parseAllowedOrigins,
  parseBonusSpinDeadline as parseBackendBonusSpinDeadline,
  parsePublicCatalogRequest,
  parseRetryAfterMs,
  PLAN_ICON_ALLOWLIST,
  PUBLIC_CATALOG_RESOURCES,
  PUBLIC_CATALOG_SELECT_FIELDS,
  resolveCorsOrigin,
  resolveDepositRetrySender,
  resolveIanaTimeZoneFromOffsetMinutes,
  roundSwapAmount as roundBackendSwapAmount,
  runWithConcurrency,
  sameTonAddress,
  sanitizePostgrestSearch,
  validateAdminPlanUpdatePayload,
  validateAdminTaskCreatePayload,
  validateAdminTaskUpdatePayload,
  validateMainnetTonAddress,
  validateSafeTaskActionUrl,
  validateSpinProbabilityUpdates,
  validateSwapSettingsPayload,
  verifyTelegramInitDataHmac,
  verifyTelegramInitDataHmacDetailed,
  NOTIFICATION_BATCH_SIZE,
  NOTIFICATION_TELEGRAM_PACE_MS,
  buildNotificationBatchKey,
  buildNotificationEventKey,
  computeRemainingPaceDelayMs,
  formatAnnouncementTelegramPayload,
  partitionNotificationBatchRecipients,
  sliceKeysetBatchPage,
} from '../supabase/functions/_shared/core.ts';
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
  type BonusSpinDeliveryRecord,
  type BonusSpinDeliverySupabaseClient,
  type BonusSpinGrantVerificationRow,
} from '../supabase/functions/_shared/bonusSpinTelegram.ts';
import {
  ADMIN_TRANSACTION_TYPE_COLORS,
  computeActiveSpinProbabilitySummary,
  getAdminTransactionTypeColor,
  getAdminTransactionTypeLabel,
  isOfficialChannelVerificationType,
  partitionSpinPrizes,
  resolveNotificationActionNoticeType,
  resolveSupportActionFeedback,
  resolveUserPlanStatus,
  selectOfficialChannelTask,
} from '../src/lib/adminHelpers.ts';
import { buildNotificationSendKey } from '../src/lib/notificationPendingSend.ts';
import {
  computeLiveCounterValue,
  walletMutationProfilePatch,
} from '../src/lib/miningHelpers.ts';
import {
  dailyRateToHourly,
  getPlanCardColors,
  hourlyRateToDaily,
  PLAN_ICON_OPTIONS,
  resolveComputeNodeIcon,
  resolvePlanIconId,
} from '../src/lib/planIcons.ts';
import { getPlanDescription, getPlanName } from '../src/lib/planNames.ts';
import {
  computeMaxSwapInput,
  computeSwapPreview,
  computeSwapQuote as computeFrontendSwapQuote,
  DEFAULT_SWAP_SETTINGS,
  formatSwapTxRef,
  formatUsdPrice,
  normalizeSwapSettings,
  resolveHistoricalSwapRate,
  validateAdminSwapSettingsForm,
} from '../src/lib/swapHelpers.ts';
import {
  createAsyncCoalescer,
  createTrailingCooldown,
  promiseWithTimeout,
} from '../src/lib/requestCache.ts';
import {
  filterDepositsForRetry,
  getPendingDepositSubmissions,
  removePendingDepositSubmission,
  resolveVerifyDepositInvokeResult,
  savePendingDepositSubmission,
  shouldClearPendingDepositRecovery,
} from '../src/lib/depositHelpers.ts';
import { getXevionCopy } from '../src/lib/xevionCopy.ts';
import {
  countEligibleTaskProgressClient,
  formatPlanPrice,
  formatTaskRequirementMessage,
  resolveNextUpgradePlan,
  resolvePrimaryWithdrawalWarning,
  sortPlansByHierarchy,
} from '../src/lib/planUpgradeHelpers.ts';
import {
  faqTranslations,
  languages,
  resolveSupportedLang,
  translations,
  type LangCode,
} from '../src/lib/i18n.ts';
import {
  formatBonusSpinLocalDeadline,
  formatDate,
  formatDateTime,
  formatTime,
  getAppDateKey,
  getClientTimeZone,
  getLocaleTag,
  isSameUtcDay,
  isValidIanaTimeZone,
  parseBonusSpinDeadline,
  timeUntilTomorrow,
} from '../src/lib/format.ts';
import { formatFaqMiningPlansAnswer } from '../src/lib/faqHelpers.ts';
import {
  formatCountdownLocalized,
  normalizeLegacyNotificationMessage,
  normalizeLegacyNotificationTitle,
  translateApiError,
  translateNotificationMessage,
  translateNotificationTitle,
  translateTaskText,
  translateTransactionDescription,
  translateTransactionStatus,
  translateTransactionType,
} from '../src/lib/localizeDynamic.ts';
import {
  buildTonConnectActionsConfiguration,
  hasMatchingPendingWalletConnect,
  resolveWalletErrorMessage,
  serializePendingWalletConnect,
  WALLET_CONNECT_PENDING_TTL_MS,
} from '../src/lib/walletHelpers.ts';
import {
  computeClientReferralStats,
  countReferralTaskProgress,
  filterVisibleReferrals,
  hasProfileConnectedWallet,
  hasReferredConnectedWallet,
  isReferralCountedForSetting,
} from '../src/lib/referralHelpers.ts';
import {
  clearCachedInitData,
  getInitData,
  getStartParam,
  getTGUser,
  initTelegram,
  isDemoMode,
  isInsideTelegram,
  parseTelegramInitDataFromHash,
  parseTelegramUserFromInitData,
} from '../src/lib/telegram.ts';
import {
  countAvailableTasks,
  getChannelTaskUrl,
  getTaskRequirementProgress,
  getTaskRewardCurrency,
  isSafeTaskActionUrl,
  isTaskCompleted,
  isTelegramTaskActionUrl,
} from '../src/lib/tasks.ts';
import {
  miningClaimProfilePatch,
  miningClaimRate,
} from '../src/lib/miningHelpers.ts';
import { formatFaqMiningPlansAnswer } from '../src/lib/faqHelpers.ts';

async function signTelegramInitData(params: Record<string, string>, botToken: string): Promise<string> {
  const search = new URLSearchParams(params);
  const dataCheckString = Array.from(search.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const encoder = new TextEncoder();
  const webAppKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode('WebAppData'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const secret = await crypto.subtle.sign('HMAC', webAppKey, encoder.encode(botToken));
  const dataKey = await crypto.subtle.importKey(
    'raw',
    secret,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', dataKey, encoder.encode(dataCheckString));
  const hash = Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  search.set('hash', hash);
  return search.toString();
}

// Mirror of audited SQL withdrawal eligibility logic (20261202000000_security_and_withdrawal_override_audit_fixes.sql)
function evaluateWithdrawalRequest(input: {
  amount: number;
  isBanned: boolean;
  freeWithdrawalOverride: boolean | null;
  globalFreeWithdrawalEnabled: boolean;
  verifiedDeposit: boolean;
  totalDeposited: number;
  minWithdrawal: number;
  walletConnected: string | null;
  walletProvided: string;
  tonBalance: number;
  eligibleTon: number;
  todayNonRejectedCount: number;
}): { ok: true } | { ok: false; error: string } {
  const {
    amount,
    isBanned,
    freeWithdrawalOverride,
    globalFreeWithdrawalEnabled,
    verifiedDeposit,
    totalDeposited,
    minWithdrawal,
    walletConnected,
    walletProvided,
    tonBalance,
    eligibleTon,
    todayNonRejectedCount,
  } = input;

  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Amount must be positive' };
  }
  if (isBanned) {
    return { ok: false, error: 'Account is restricted' };
  }
  const effectiveFreeWithdrawal = freeWithdrawalOverride ?? globalFreeWithdrawalEnabled;
  if (!effectiveFreeWithdrawal) {
    if (!verifiedDeposit || totalDeposited === 0) {
      return { ok: false, error: 'FREE_MEMBER_BLOCKED' };
    }
  }
  if (amount < minWithdrawal) {
    return { ok: false, error: 'MINIMUM_WITHDRAWAL' };
  }
  const trimmedWallet = walletProvided.trim();
  if (!trimmedWallet) {
    return { ok: false, error: 'Wallet address required' };
  }
  if (!walletConnected || trimmedWallet !== walletConnected) {
    return { ok: false, error: 'Wallet address must match your connected wallet' };
  }
  if (amount > tonBalance || amount > eligibleTon) {
    return { ok: false, error: 'Amount exceeds withdrawable balance' };
  }
  if (todayNonRejectedCount >= 1) {
    return { ok: false, error: 'You can only make one withdrawal request per day' };
  }
  return { ok: true };
}

// Mirror of claim_mining SQL logic (0.05 AVX/day = 0.002083333/hr, capped at 168h)
const FREE_PLAN_HOURLY_RATE = 0.002083333;
function calculateMiningClaim(input: {
  walletAddress: string | null;
  hourlyRate: number;
  lastMineAtIso: string;
  nowIso: string;
}): { earned: number; cappedHours: number } | { error: string } {
  if (!input.walletAddress) return { error: 'WALLET_REQUIRED' };
  const elapsedMs = Date.parse(input.nowIso) - Date.parse(input.lastMineAtIso);
  const rawHours = Math.max(0, elapsedMs / 3_600_000);
  const cappedHours = Math.min(rawHours, 168);
  return { earned: input.hourlyRate * cappedHours, cappedHours };
}

function utcDateString(dateMs: number): string {
  return new Date(dateMs).toISOString().slice(0, 10);
}

// Mirror of claim_daily_reward SQL UTC reset logic
function evaluateDailyClaim(input: {
  lastDailyClaimUtcDate: string | null;
  currentStreak: number;
  nowMs: number;
}): { error: string } | { streak: number; reward: number; claimDate: string } {
  const today = utcDateString(input.nowMs);
  const yesterday = utcDateString(input.nowMs - 86_400_000);
  if (input.lastDailyClaimUtcDate === today) {
    return { error: 'Already claimed today' };
  }
  const streak =
    input.lastDailyClaimUtcDate === yesterday && input.currentStreak < 7
      ? input.currentStreak + 1
      : 1;
  const rewards: Record<number, number> = {
    1: 0.1,
    2: 0.2,
    3: 0.3,
    4: 0.4,
    5: 0.5,
    6: 0.75,
  };
  return { streak, reward: rewards[streak] ?? 1.0, claimDate: today };
}

// Mirror of swap_mnx_ton 5-arg SQL logic
function simulateSwap(input: {
  direction: 'mnx_to_ton' | 'ton_to_mnx';
  amountIn: number;
  tonMarketPriceUsd: number;
  feeMnx: number;
  feeTon: number;
  balance: number;
  eligibleMnx: number;
  tonBalance: number;
  eligibleTon: number;
}): { error: string } | {
  amountOut: number;
  rate: number;
  newBalance: number;
  newEligibleMnx: number;
  newTonBalance: number;
  newEligibleTon: number;
} {
  if (!Number.isFinite(input.tonMarketPriceUsd) || input.tonMarketPriceUsd <= 0 || input.tonMarketPriceUsd > 1_000_000) {
    return { error: 'Live TON market price is invalid or unavailable' };
  }
  if (!Number.isFinite(input.amountIn) || input.amountIn <= 0) {
    return { error: 'Amount must be positive' };
  }
  const rate = 1 / input.tonMarketPriceUsd;
  if (input.direction === 'mnx_to_ton') {
    const totalDeductMnx = input.amountIn + input.feeMnx;
    if (input.balance < totalDeductMnx) return { error: 'INSUFFICIENT_BALANCE' };
    const amountOut = input.amountIn * rate;
    if (amountOut <= 0) return { error: 'AMOUNT_TOO_SMALL' };
    const ineligibleMnxAvailable = Math.max(input.balance - input.eligibleMnx, 0);
    const eligibleUsed = Math.min(Math.max(totalDeductMnx - ineligibleMnxAvailable, 0), input.eligibleMnx);
    const eligiblePrincipalUsed = Math.min(
      Math.max(input.amountIn - Math.max(ineligibleMnxAvailable - input.feeMnx, 0), 0),
      eligibleUsed,
    );
    const eligibleTonPrincipal = eligiblePrincipalUsed * rate;
    return {
      amountOut,
      rate,
      newBalance: input.balance - totalDeductMnx,
      newEligibleMnx: Math.max(input.eligibleMnx - eligibleUsed, 0),
      newTonBalance: input.tonBalance + amountOut,
      newEligibleTon: input.eligibleTon + eligibleTonPrincipal,
    };
  }
  const totalDeductTon = input.amountIn + input.feeTon;
  if (input.tonBalance < totalDeductTon) return { error: 'INSUFFICIENT_TON_BALANCE' };
  const amountOut = input.amountIn / rate;
  if (amountOut <= 0) return { error: 'AMOUNT_TOO_SMALL' };
  const ineligibleTonAvailable = Math.max(input.tonBalance - input.eligibleTon, 0);
  const eligibleTonBurned = Math.max(totalDeductTon - ineligibleTonAvailable, 0);
  const eligibleTonPrincipal = Math.max(input.amountIn - ineligibleTonAvailable, 0);
  const eligibleMnxOut = Math.min(eligibleTonPrincipal / rate, amountOut);
  return {
    amountOut,
    rate,
    newBalance: input.balance + amountOut,
    newEligibleMnx: input.eligibleMnx + eligibleMnxOut,
    newTonBalance: input.tonBalance - totalDeductTon,
    newEligibleTon: Math.max(input.eligibleTon - eligibleTonBurned, 0),
  };
}

// Mirror of duplicate deposit guard + 15% referral reward in credit_verified_deposit
type DepositRecord = { profileId: string; txHash: string; onChainTxHash: string | null; credited: boolean };
function simulateDepositCredit(
  records: DepositRecord[],
  bonusPaidTxHashes: Set<string>,
  input: {
    profileId: string;
    txHash: string;
    onChainTxHash: string;
    amount: number;
    hasReferrer: boolean;
  },
): { error: string } | { creditedAmount: number; referralBonus: number; referralEligibleTonIncrease: number } {
  const sameUser = records.find((r) => r.profileId === input.profileId && r.txHash === input.txHash);
  if (sameUser?.credited) return { error: 'ALREADY_CREDITED' };

  const sameOnChain = records.find((r) => r.onChainTxHash === input.onChainTxHash);
  if (sameOnChain) {
    return { error: sameOnChain.credited ? 'ALREADY_CREDITED' : 'ALREADY_PROCESSING' };
  }

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { error: 'Invalid deposit' };
  }
  if (input.amount < 5) {
    return { error: 'DEPOSIT_BELOW_MINIMUM' };
  }

  records.push({
    profileId: input.profileId,
    txHash: input.txHash,
    onChainTxHash: input.onChainTxHash,
    credited: true,
  });

  let referralBonus = 0;
  if (input.hasReferrer && !bonusPaidTxHashes.has(input.txHash)) {
    referralBonus = input.amount * 0.15;
    bonusPaidTxHashes.add(input.txHash);
  }

  return {
    creditedAmount: input.amount,
    referralBonus,
    referralEligibleTonIncrease: 0,
  };
}

describe('Admin authorization & secret handling', () => {
  test('constantTimeEqual and isAdminSecretMatch enforce exact matches and reject empty/missing secrets', () => {
    expect(constantTimeEqual('super-secret-token', 'super-secret-token')).toBe(true);
    expect(constantTimeEqual('super-secret-token', 'super-secret-tokeN')).toBe(false);
    expect(constantTimeEqual('short', 'much-longer-secret')).toBe(false);

    expect(isAdminSecretMatch('admin-pass-123', 'admin-pass-123')).toBe(true);
    expect(isAdminSecretMatch('wrong-pass', 'admin-pass-123')).toBe(false);
    expect(isAdminSecretMatch('', 'admin-pass-123')).toBe(false);
    expect(isAdminSecretMatch(null, 'admin-pass-123')).toBe(false);
    expect(isAdminSecretMatch('admin-pass-123', null)).toBe(false);
  });

  test('placeholder environment values are rejected as unconfigured', () => {
    expect(isPlaceholderValue('REPLACE_WITH_SECRET')).toBe(true);
    expect(isPlaceholderValue('YOUR_BOT_TOKEN')).toBe(true);
    expect(isPlaceholderValue('https://example.com')).toBe(true);
    expect(isPlaceholderValue('   ')).toBe(true);

    const env = (key: string) =>
      ({
        REAL_KEY: '  live-value  ',
        PLACEHOLDER_KEY: 'REPLACE_WITH_REAL_KEY',
      })[key];

    expect(getEnvValue(env, 'REAL_KEY')).toBe('live-value');
    expect(getEnvValue(env, 'PLACEHOLDER_KEY')).toBeNull();
    expect(getEnvValue(env, 'MISSING_KEY')).toBeNull();
  });
});

describe('Telegram initData & webhook authentication helpers', () => {
  const botToken = '123456:TEST_BOT_TOKEN_FOR_UNIT_TESTS';

  test('verifyTelegramInitDataHmac accepts valid signed initData and extracts safe integer user ID', async () => {
    const nowSec = 1_760_000_000;
    const initData = await signTelegramInitData(
      {
        auth_date: String(nowSec - 120),
        query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
        user: JSON.stringify({ id: 987654321, username: 'aurevix_user', first_name: 'Alice' }),
      },
      botToken,
    );

    const user = await verifyTelegramInitDataHmac(initData, botToken, nowSec * 1000);
    expect(user).not.toBeNull();
    expect(user?.id).toBe(987654321);
    expect(user?.username).toBe('aurevix_user');
  });

  test('verifyTelegramInitDataHmac rejects tampered payload, wrong bot token, or expired auth_date', async () => {
    const nowSec = 1_760_000_000;
    const initData = await signTelegramInitData(
      {
        auth_date: String(nowSec - 60),
        user: JSON.stringify({ id: 987654321, username: 'aurevix_user' }),
      },
      botToken,
    );

    const tampered = initData.replace('987654321', '111111111');
    expect(await verifyTelegramInitDataHmac(tampered, botToken, nowSec * 1000)).toBeNull();
    expect(await verifyTelegramInitDataHmac(initData, '999999:WRONG_TOKEN', nowSec * 1000)).toBeNull();

    // Expired (>= 86400 seconds old)
    expect(await verifyTelegramInitDataHmac(initData, botToken, (nowSec + 86400) * 1000)).toBeNull();

    // Rejects placeholder token and handles padded secret / uppercase hash
    expect(await verifyTelegramInitDataHmac(initData, 'REPLACE_WITH_TELEGRAM_BOT_TOKEN', nowSec * 1000)).toBeNull();
    expect((await verifyTelegramInitDataHmac(initData, `  ${botToken}\n`, nowSec * 1000))?.id).toBe(987654321);
    const upperHashInitData = initData.replace(/hash=([0-9a-f]+)/, (_, h: string) => `hash=${h.toUpperCase()}`);
    expect((await verifyTelegramInitDataHmac(upperHashInitData, botToken, nowSec * 1000))?.id).toBe(987654321);
  });

  test('verifyTelegramInitDataHmacDetailed returns actionable diagnostic reasons without leaking secrets', async () => {
    const nowSec = 1_760_000_000;
    const validBotToken = '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ_12345';
    const validInitData = await signTelegramInitData(
      {
        auth_date: String(nowSec - 30),
        user: JSON.stringify({ id: 987654321, username: 'aurevix_user' }),
      },
      validBotToken,
    );

    expect(isValidTelegramBotTokenFormat(validBotToken)).toBe(true);
    expect(isValidTelegramBotTokenFormat(`"${validBotToken}"`)).toBe(false);
    expect(isValidTelegramBotTokenFormat('REPLACE_WITH_BOT_TOKEN')).toBe(false);

    expect(await verifyTelegramInitDataHmacDetailed('', validBotToken, nowSec * 1000)).toEqual({
      ok: false,
      reason: 'missing_init_data',
    });
    expect(await verifyTelegramInitDataHmacDetailed(validInitData, 'REPLACE_WITH_TOKEN', nowSec * 1000)).toEqual({
      ok: false,
      reason: 'missing_bot_token',
    });
    expect(await verifyTelegramInitDataHmacDetailed(validInitData, `"${validBotToken}"`, nowSec * 1000)).toEqual({
      ok: false,
      reason: 'invalid_bot_token_format',
    });
    expect(await verifyTelegramInitDataHmacDetailed('auth_date=1760000000&user=%7B%22id%22%3A1%7D', validBotToken, nowSec * 1000)).toEqual({
      ok: false,
      reason: 'missing_hash',
    });
    expect(await verifyTelegramInitDataHmacDetailed('hash=abc&user=%7B%22id%22%3A1%7D', validBotToken, nowSec * 1000)).toEqual({
      ok: false,
      reason: 'missing_auth_date',
    });
    expect(await verifyTelegramInitDataHmacDetailed(validInitData, validBotToken, (nowSec + 86400) * 1000)).toEqual({
      ok: false,
      reason: 'expired_or_skewed_auth_date',
    });

    const missingUserInitData = await signTelegramInitData({ auth_date: String(nowSec - 10) }, validBotToken);
    expect(await verifyTelegramInitDataHmacDetailed(missingUserInitData, validBotToken, nowSec * 1000)).toEqual({
      ok: false,
      reason: 'missing_user',
    });

    const invalidUserInitData = await signTelegramInitData(
      { auth_date: String(nowSec - 10), user: '{"id":-1}' },
      validBotToken,
    );
    expect(await verifyTelegramInitDataHmacDetailed(invalidUserInitData, validBotToken, nowSec * 1000)).toEqual({
      ok: false,
      reason: 'invalid_user_payload',
    });

    const wrongBotToken = '987654321:ZYXWVUTSRQPONMLKJIHGFEDCBA_98765';
    expect(await verifyTelegramInitDataHmacDetailed(validInitData, wrongBotToken, nowSec * 1000)).toEqual({
      ok: false,
      reason: 'hmac_mismatch',
    });

    const okResult = await verifyTelegramInitDataHmacDetailed(validInitData, validBotToken, nowSec * 1000);
    expect(okResult).toEqual({
      ok: true,
      user: {
        id: 987654321,
        username: 'aurevix_user',
        first_name: undefined,
        last_name: undefined,
        photo_url: undefined,
      },
    });
  });

  test('verifyTelegramInitDataHmac tolerates minor server/client clock skew within 300s and rejects excessive future skew', async () => {
    const nowSec = 1_760_000_000;
    const slightAhead = await signTelegramInitData(
      {
        auth_date: String(nowSec + 45),
        user: JSON.stringify({ id: 987654321, username: 'aurevix_user' }),
      },
      botToken,
    );
    const farAhead = await signTelegramInitData(
      {
        auth_date: String(nowSec + 301),
        user: JSON.stringify({ id: 987654321, username: 'aurevix_user' }),
      },
      botToken,
    );

    expect(isTelegramAuthDateValid(nowSec + 45, nowSec * 1000)).toBe(true);
    expect(isTelegramAuthDateValid(nowSec + 301, nowSec * 1000)).toBe(false);
    expect((await verifyTelegramInitDataHmac(slightAhead, botToken, nowSec * 1000))?.id).toBe(987654321);
    expect(await verifyTelegramInitDataHmac(farAhead, botToken, nowSec * 1000)).toBeNull();
  });

  test('Telegram launch helpers recover tgWebAppData, call ready/expand, and never fall back to demo user inside Telegram', async () => {
    const nowSec = 1_760_000_000;
    const signedInitData = await signTelegramInitData(
      {
        auth_date: String(nowSec),
        start_param: 'ref_alice42',
        user: JSON.stringify({ id: 555000111, username: 'alice_tg', first_name: 'Alice' }),
      },
      botToken,
    );

    const storageMap = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, val: string) => { storageMap.set(key, String(val)); },
      removeItem: (key: string) => { storageMap.delete(key); },
      clear: () => { storageMap.clear(); },
    };

    const origWindow = (globalThis as Record<string, unknown>).window;
    const origSessionStorage = (globalThis as Record<string, unknown>).sessionStorage;

    try {
      (globalThis as Record<string, unknown>).sessionStorage = mockStorage;

      // 1. Plain external browser (no initData, platform === 'unknown') enters demo mode safely
      (globalThis as Record<string, unknown>).window = {
        location: { hash: '', search: '' },
        Telegram: {
          WebApp: {
            initData: '',
            initDataUnsafe: {},
            platform: 'unknown',
            ready: () => {},
            expand: () => {},
          },
        },
      };
      expect(isInsideTelegram()).toBe(false);
      expect(isDemoMode()).toBe(true);
      expect(getTGUser()?.id).toBe(999999999);

      // 2. Telegram launch via Menu Button hash when WebApp.initData is empty recovers tgWebAppData
      storageMap.clear();
      let readyCalled = 0;
      let expandCalled = 0;
      const hashWithLaunchData = `#tgWebAppData=${encodeURIComponent(signedInitData)}&tgWebAppPlatform=android&tgWebAppVersion=7.10`;
      expect(parseTelegramInitDataFromHash(hashWithLaunchData)).toBe(signedInitData);
      (globalThis as Record<string, unknown>).window = {
        location: { hash: hashWithLaunchData, search: '' },
        Telegram: {
          WebApp: {
            initData: '',
            initDataUnsafe: {},
            platform: 'android',
            ready: () => { readyCalled += 1; },
            expand: () => { expandCalled += 1; },
          },
        },
      };

      initTelegram();
      expect(readyCalled).toBe(1);
      expect(expandCalled).toBe(1);
      expect(isInsideTelegram()).toBe(true);
      expect(isDemoMode()).toBe(false);
      expect(getInitData()).toBe(signedInitData);
      expect(getTGUser()?.id).toBe(555000111);
      expect(getStartParam()).toBe('ref_alice42');

      // Hash clearing later in session preserves cached initData until cleared
      ((globalThis as Record<string, unknown>).window as { location: { hash: string } }).location.hash = '';
      expect(getInitData()).toBe(signedInitData);
      expect(parseTelegramUserFromInitData(signedInitData)?.username).toBe('alice_tg');

      clearCachedInitData();
      expect(getInitData()).toBe('');

      // 3. Inside Telegram WebView with missing initData stays inside Telegram and never uses demo user
      storageMap.clear();
      (globalThis as Record<string, unknown>).window = {
        location: { hash: '', search: '' },
        Telegram: {
          WebApp: {
            initData: '',
            initDataUnsafe: {},
            platform: 'android',
            ready: () => {},
            expand: () => {},
          },
        },
      };
      expect(isInsideTelegram()).toBe(true);
      expect(getInitData()).toBe('');
      expect(getTGUser()).toBeNull();
    } finally {
      if (origWindow === undefined) delete (globalThis as Record<string, unknown>).window;
      else (globalThis as Record<string, unknown>).window = origWindow;
      if (origSessionStorage === undefined) delete (globalThis as Record<string, unknown>).sessionStorage;
      else (globalThis as Record<string, unknown>).sessionStorage = origSessionStorage;
    }
  });

  test('webhook secret verification uses constant-time comparison and stays distinct from admin secret', () => {
    const webhookSecret = 'tg-webhook-secret-xyz';
    const adminSecret = 'admin-panel-secret-abc';
    expect(constantTimeEqual(webhookSecret, webhookSecret)).toBe(true);
    expect(constantTimeEqual(adminSecret, webhookSecret)).toBe(false);
    expect(constantTimeEqual('tg-webhook-secret-xy', webhookSecret)).toBe(false);
  });
});

describe('CORS allowlist & input validation guards', () => {
  test('parseAllowedOrigins and resolveCorsOrigin prevent wildcard and reject untrusted origins', () => {
    const origins = parseAllowedOrigins(
      'https://app.aurevix.test, *, https://t.me, REPLACE_WITH_ORIGIN',
      'https://miniapp.aurevix.test/start',
    );
    expect(origins).toEqual([
      'https://app.aurevix.test',
      'https://t.me',
      'https://miniapp.aurevix.test',
    ]);

    expect(resolveCorsOrigin('https://app.aurevix.test', origins)).toBe('https://app.aurevix.test');
    expect(resolveCorsOrigin('https://evil-attacker.invalid', origins)).toBeNull();

    const deniedHeaders = buildCorsHeadersFromOrigin(resolveCorsOrigin('https://evil-attacker.invalid', origins));
    expect(deniedHeaders['Access-Control-Allow-Origin']).toBeUndefined();
    expect(deniedHeaders.Vary).toBe('Origin');

    // Local dev origin permitted only when no production origins are configured
    expect(resolveCorsOrigin('http://localhost:3000', [])).toBe('http://localhost:3000');
    expect(resolveCorsOrigin('http://localhost:3000', origins)).toBeNull();
  });

  test('isUuid, sanitizePostgrestSearch, and escapeHtml sanitize untrusted inputs', () => {
    expect(isUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isUuid('not-a-uuid')).toBe(false);
    expect(sanitizePostgrestSearch('alice,id.eq.1,balance.gt.0')).toBe('aliceideq1balancegt0');
    expect(escapeHtml('<script>alert("xss")</script>')).toBe('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
  });
});

describe('Withdrawal limits & free_withdrawal_override matrix', () => {
  const baseRequest = {
    amount: 5,
    isBanned: false,
    verifiedDeposit: false,
    totalDeposited: 0,
    minWithdrawal: 5,
    walletConnected: '0:abc123',
    walletProvided: '0:abc123',
    tonBalance: 10,
    eligibleTon: 10,
    todayNonRejectedCount: 0,
  };

  test('free_withdrawal_override=true allows free withdrawal even when global setting is false', () => {
    const res = evaluateWithdrawalRequest({
      ...baseRequest,
      freeWithdrawalOverride: true,
      globalFreeWithdrawalEnabled: false,
    });
    expect(res).toEqual({ ok: true });
  });

  test('free_withdrawal_override=false blocks unverified free member even when global setting is true', () => {
    const res = evaluateWithdrawalRequest({
      ...baseRequest,
      freeWithdrawalOverride: false,
      globalFreeWithdrawalEnabled: true,
    });
    expect(res).toEqual({ ok: false, error: 'FREE_MEMBER_BLOCKED' });
  });

  test('free_withdrawal_override=null inherits global free_withdrawal_enabled', () => {
    expect(
      evaluateWithdrawalRequest({
        ...baseRequest,
        freeWithdrawalOverride: null,
        globalFreeWithdrawalEnabled: true,
      }),
    ).toEqual({ ok: true });

    expect(
      evaluateWithdrawalRequest({
        ...baseRequest,
        freeWithdrawalOverride: null,
        globalFreeWithdrawalEnabled: false,
      }),
    ).toEqual({ ok: false, error: 'FREE_MEMBER_BLOCKED' });

    // Verified depositor can always withdraw regardless of global/override=false
    expect(
      evaluateWithdrawalRequest({
        ...baseRequest,
        freeWithdrawalOverride: false,
        globalFreeWithdrawalEnabled: false,
        verifiedDeposit: true,
        totalDeposited: 10,
      }),
    ).toEqual({ ok: true });
  });

  test('minimum amount, eligible_ton cap, UTC daily limit, and invalid numeric amounts are enforced', () => {
    const verified = { ...baseRequest, verifiedDeposit: true, totalDeposited: 15 };
    expect(evaluateWithdrawalRequest({ ...verified, amount: 4.99 })).toEqual({ ok: false, error: 'MINIMUM_WITHDRAWAL' });
    expect(evaluateWithdrawalRequest({ ...verified, amount: Number.NaN })).toEqual({ ok: false, error: 'Amount must be positive' });
    expect(evaluateWithdrawalRequest({ ...verified, amount: Number.POSITIVE_INFINITY })).toEqual({ ok: false, error: 'Amount must be positive' });
    expect(evaluateWithdrawalRequest({ ...verified, eligibleTon: 4.5, amount: 5 })).toEqual({ ok: false, error: 'Amount exceeds withdrawable balance' });
    expect(evaluateWithdrawalRequest({ ...verified, todayNonRejectedCount: 1 })).toEqual({
      ok: false,
      error: 'You can only make one withdrawal request per day',
    });
  });
});

describe('Duplicate deposit prevention & 15% referral bonus', () => {
  test('blocks duplicate tx_hash and cross-account on_chain_tx_hash replay', () => {
    const records: DepositRecord[] = [];
    const bonusPaid = new Set<string>();

    const first = simulateDepositCredit(records, bonusPaid, {
      profileId: 'user-a',
      txHash: 'boc-hash-1',
      onChainTxHash: 'ton-tx-abc',
      amount: 10,
      hasReferrer: true,
    });
    expect(first).toEqual({
      creditedAmount: 10,
      referralBonus: 1.5,
      referralEligibleTonIncrease: 0,
    });

    // Replay same (profileId, txHash)
    expect(
      simulateDepositCredit(records, bonusPaid, {
        profileId: 'user-a',
        txHash: 'boc-hash-1',
        onChainTxHash: 'ton-tx-abc',
        amount: 10,
        hasReferrer: true,
      }),
    ).toEqual({ error: 'ALREADY_CREDITED' });

    // Cross-account replay of identical blockchain tx hash
    expect(
      simulateDepositCredit(records, bonusPaid, {
        profileId: 'user-b',
        txHash: 'boc-hash-different',
        onChainTxHash: 'ton-tx-abc',
        amount: 10,
        hasReferrer: false,
      }),
    ).toEqual({ error: 'ALREADY_CREDITED' });
  });

  test('rejects deposits below 5 TON without crediting or paying referral bonus', () => {
    const records: DepositRecord[] = [];
    const bonusPaid = new Set<string>();

    const belowMin = simulateDepositCredit(records, bonusPaid, {
      profileId: 'user-c',
      txHash: 'boc-small',
      onChainTxHash: 'ton-small',
      amount: 4.9,
      hasReferrer: true,
    });
    expect(belowMin).toEqual({ error: 'DEPOSIT_BELOW_MINIMUM' });
    expect(records.length).toBe(0);
    expect(bonusPaid.size).toBe(0);
  });
});

describe('Mining accrual & UTC daily reset boundaries', () => {
  test('Free Plan accrues 0.05 AVX/day and caps offline accrual at 168 hours', () => {
    const oneDay = calculateMiningClaim({
      walletAddress: '0:wallet1',
      hourlyRate: FREE_PLAN_HOURLY_RATE,
      lastMineAtIso: '2026-11-01T00:00:00.000Z',
      nowIso: '2026-11-02T00:00:00.000Z',
    });
    expect('earned' in oneDay && oneDay.cappedHours).toBe(24);
    expect('earned' in oneDay ? oneDay.earned : 0).toBeCloseTo(0.05, 6);

    const tenDays = calculateMiningClaim({
      walletAddress: '0:wallet1',
      hourlyRate: FREE_PLAN_HOURLY_RATE,
      lastMineAtIso: '2026-11-01T00:00:00.000Z',
      nowIso: '2026-11-11T00:00:00.000Z',
    });
    expect('earned' in tenDays && tenDays.cappedHours).toBe(168);
    expect('earned' in tenDays ? tenDays.earned : 0).toBeCloseTo(0.35, 6);

    expect(
      calculateMiningClaim({
        walletAddress: null,
        hourlyRate: FREE_PLAN_HOURLY_RATE,
        lastMineAtIso: '2026-11-01T00:00:00.000Z',
        nowIso: '2026-11-02T00:00:00.000Z',
      }),
    ).toEqual({ error: 'WALLET_REQUIRED' });
  });

  test('Daily reward resets strictly on UTC midnight boundary and preserves streak rules', () => {
    const beforeMidnight = Date.parse('2026-11-10T23:59:59.900Z');
    const afterMidnight = Date.parse('2026-11-11T00:00:00.100Z');

    const day1 = evaluateDailyClaim({ lastDailyClaimUtcDate: null, currentStreak: 0, nowMs: beforeMidnight });
    expect(day1).toEqual({ streak: 1, reward: 0.1, claimDate: '2026-11-10' });

    // Same UTC day blocked
    expect(
      evaluateDailyClaim({ lastDailyClaimUtcDate: '2026-11-10', currentStreak: 1, nowMs: beforeMidnight }),
    ).toEqual({ error: 'Already claimed today' });

    // 200ms later, across UTC midnight, allowed as Day 2
    const day2 = evaluateDailyClaim({ lastDailyClaimUtcDate: '2026-11-10', currentStreak: 1, nowMs: afterMidnight });
    expect(day2).toEqual({ streak: 2, reward: 0.2, claimDate: '2026-11-11' });

    // After streak 7, resets to Day 1
    const wrap = evaluateDailyClaim({ lastDailyClaimUtcDate: '2026-11-10', currentStreak: 7, nowMs: afterMidnight });
    expect(wrap).toEqual({ streak: 1, reward: 0.1, claimDate: '2026-11-11' });
  });
});

describe('Swap calculations & source-aware eligibility', () => {
  test('mnx_to_ton uses live CoinGecko price rate (1/price) and preserves eligible balance tracking', () => {
    const res = simulateSwap({
      direction: 'mnx_to_ton',
      amountIn: 10,
      tonMarketPriceUsd: 5,
      feeMnx: 0.1,
      feeTon: 0.1,
      balance: 20,
      eligibleMnx: 20,
      tonBalance: 0,
      eligibleTon: 0,
    });
    expect('error' in res).toBe(false);
    if (!('error' in res)) {
      expect(res.rate).toBeCloseTo(0.2, 8);
      expect(res.amountOut).toBeCloseTo(2.0, 8);
      expect(res.newBalance).toBeCloseTo(9.9, 8);
      expect(res.newEligibleMnx).toBeCloseTo(9.9, 8);
      expect(res.newTonBalance).toBeCloseTo(2.0, 8);
      expect(res.newEligibleTon).toBeCloseTo(2.0, 8);
    }
  });

  test('ton_to_mnx burns ineligible TON first so deposited TON cannot become eligible MNX', () => {
    const res = simulateSwap({
      direction: 'ton_to_mnx',
      amountIn: 5,
      tonMarketPriceUsd: 5,
      feeMnx: 0.1,
      feeTon: 0.1,
      balance: 0,
      eligibleMnx: 0,
      tonBalance: 10, // all 10 TON from deposit
      eligibleTon: 0,
    });
    expect('error' in res).toBe(false);
    if (!('error' in res)) {
      expect(res.amountOut).toBeCloseTo(25, 8);
      expect(res.newBalance).toBeCloseTo(25, 8);
      expect(res.newEligibleMnx).toBeCloseTo(0, 8);
      expect(res.newTonBalance).toBeCloseTo(4.9, 8);
      expect(res.newEligibleTon).toBeCloseTo(0, 8);
    }
  });

  test('rejects invalid price, NaN, Infinity, or insufficient balances', () => {
    expect(
      simulateSwap({
        direction: 'mnx_to_ton',
        amountIn: 10,
        tonMarketPriceUsd: 0,
        feeMnx: 0.1,
        feeTon: 0.1,
        balance: 20,
        eligibleMnx: 20,
        tonBalance: 0,
        eligibleTon: 0,
      }),
    ).toEqual({ error: 'Live TON market price is invalid or unavailable' });

    expect(
      simulateSwap({
        direction: 'mnx_to_ton',
        amountIn: Number.NaN,
        tonMarketPriceUsd: 5,
        feeMnx: 0.1,
        feeTon: 0.1,
        balance: 20,
        eligibleMnx: 20,
        tonBalance: 0,
        eligibleTon: 0,
      }),
    ).toEqual({ error: 'Amount must be positive' });
  });
});

describe('SQL permissions & RLS hardening migration invariants', () => {
  test('20261203000000 locks down sensitive RPCs to service_role and hides spin_prizes.probability', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migration = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261203000000_fresh_deploy_permissions_and_rls_hardening.sql'),
      'utf8',
    );

    const expectedServiceOnlyRpcs = [
      'public.process_spin(uuid, bigint)',
      'public.process_withdrawal_admin(uuid, text, text, text)',
      'public.undo_paid_withdrawal(uuid, text)',
      'public.claim_daily_reward(uuid, bigint)',
      'public.purchase_plan(uuid, uuid, bigint)',
      'public.complete_task(uuid, uuid, bigint, uuid)',
      'public.claim_mining(uuid, bigint)',
      'public.swap_mnx_ton(uuid, bigint, text, numeric)',
      'public.swap_mnx_ton(uuid, bigint, text, numeric, numeric)',
      'public.request_withdrawal(uuid, numeric, text, bigint)',
      'public.get_my_profile(uuid, bigint)',
      'public.submit_support_message(uuid, bigint, text, text)',
    ];

    for (const sig of expectedServiceOnlyRpcs) {
      expect(migration).toContain(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, anon, authenticated;`);
      expect(migration).toContain(`GRANT EXECUTE ON FUNCTION ${sig} TO service_role;`);
    }

    // spin_prizes hides probability from anon/authenticated
    expect(migration).toContain('REVOKE ALL PRIVILEGES ON TABLE public.spin_prizes FROM PUBLIC, anon, authenticated;');
    expect(migration).toContain('GRANT SELECT (id, prize_value, label, prize_order, color, is_active, created_at)');
    expect(migration).not.toMatch(/GRANT SELECT \([^)]*probability[^)]*\)[\s\S]*TO anon/i);

    // support_messages blocks unauthenticated direct inserts
    expect(migration).toContain('DROP POLICY IF EXISTS "anon_insert_support_messages" ON public.support_messages;');
    expect(migration).toContain('REVOKE ALL PRIVILEGES ON TABLE public.support_messages FROM PUBLIC, anon, authenticated;');

    // Public catalog threshold stays readable
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.get_withdrawal_minimum() TO anon, authenticated, service_role;');
  });

  test('ci-deploy.yml enforces automatic main-branch deployment order and branch protections', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const workflow = fs.readFileSync(
      path.join(process.cwd(), '.github/workflows/ci-deploy.yml'),
      'utf8',
    );

    // Uses bun.lock instead of missing package-lock.json
    expect(workflow).toContain('bun install --frozen-lockfile');
    expect(workflow).not.toContain('npm ci');

    // Runs all required validation steps
    expect(workflow).toContain('bun audit');
    expect(workflow).toContain('bun run typecheck');
    expect(workflow).toContain('bun run lint');
    expect(workflow).toContain('bun test');
    expect(workflow).toContain('bun run build');

    // Enforces sequential dependency order: verify -> deploy-supabase -> deploy-cloudflare
    expect(workflow).toContain('needs: verify');
    expect(workflow).toContain('needs: [verify, deploy-supabase]');

    // Deploys only on push to main (never on PRs or feature branches)
    const mainGuardMatches = workflow.match(/if:\s*github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/g) ?? [];
    expect(mainGuardMatches.length).toBe(2);

    // Prevents overlapping main deployments while allowing stale PR cancellation
    expect(workflow).toContain("cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}");

    // Pins explicit Supabase CLI v2.120.0 and compatible deploy flags
    expect(workflow).toContain("version: '2.120.0'");
    expect(workflow).toContain('supabase functions deploy --project-ref "$SUPABASE_PROJECT_REF" --yes');
    expect(workflow).not.toContain('supabase functions deploy --remote');

    // Never embeds legacy Mintrix project ID
    expect(workflow).not.toContain('71892756');

    const deployState = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions-deploy-state.json'),
      'utf8',
    );
    expect(deployState).not.toContain('71892756');

    const envExample = fs.readFileSync(path.join(process.cwd(), '.env.example'), 'utf8');
    expect(envExample).toContain('VITE_SUPABASE_URL=');
    expect(envExample).toContain('VITE_SUPABASE_ANON_KEY=');
    expect(envExample).toContain('DEPOSIT_MONITOR_SECRET=');
    expect(envExample).toContain('ALLOWED_ORIGIN=');
  });

  test('20261204000000 ensures public.tasks read grants and seeds AUREVIX tasks without Mintrix handles', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql'));
    const versions = migrationFiles.map((name) => name.split('_')[0]);
    expect(new Set(versions).size).toBe(versions.length);

    const migration = fs.readFileSync(
      path.join(migrationsDir, '20261204000000_aurevix_tasks_baseline_and_permissions.sql'),
      'utf8',
    );

    expect(migration).toContain('GRANT SELECT ON TABLE public.tasks TO anon, authenticated;');
    expect(migration).toContain('CREATE POLICY "anon_select_tasks" ON public.tasks');
    expect(migration).toContain('Complete first deposit');
    expect(migration).toContain('Complete 5 Swaps');
    expect(migration).toContain('Invite 3 friends');
    expect(migration).not.toContain('MintrixOfficial');
    expect(migration).not.toContain('-1003940059021');
    expect(migration).not.toContain('-1004404231326');
  });

  test('20261205000000 adds referral_count verification, hardens count requirements, and preserves complete_task RPC lockdown', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql'));
    const versions = migrationFiles.map((name) => name.split('_')[0]);
    expect(new Set(versions).size).toBe(versions.length);

    const migration = fs.readFileSync(
      path.join(migrationsDir, '20261205000000_add_normal_referral_tasks_and_harden_task_claims.sql'),
      'utf8',
    );

    expect(migration).toContain("ELSIF v_task.verification_type = 'referral_count' THEN");
    expect(migration).toContain('r.referrer_id = p_profile_id');
    expect(migration).toContain('r.referred_id <> p_profile_id');
    expect(migration).toContain('GREATEST(COALESCE(v_task.verification_requirement, 1), 1)');
    expect(migration).toContain("ELSIF v_task.verification_type = 'first_deposit' THEN");
    expect(migration).toContain("ELSIF v_task.verification_type = 'first_withdrawal' THEN");
    expect(migration).toContain("ELSIF v_task.verification_type = 'referral_deposit_count' THEN");
    expect(migration).toContain("ELSIF v_task.verification_type = 'swap_count' THEN");
    expect(migration).toContain("RETURN jsonb_build_object('error', 'Unsupported task verification type');");
    expect(migration).toContain('WHERE id = p_task_id AND is_active = true');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) TO service_role;');
  });
});

describe('Tasks section helpers & admin task validation', () => {
  test('countAvailableTasks treats changed channel_join_request channel_id as available again', () => {
    const tasks = [
      { id: 't-1', verification_type: null, verification_channel_id: null },
      { id: 't-2', verification_type: 'channel_join_request', verification_channel_id: '-1002222222222' },
    ];
    const completions = [
      { task_id: 't-1', channel_id: null },
      { task_id: 't-2', channel_id: '-1001111111111' },
    ];

    expect(isTaskCompleted(tasks[0], completions)).toBe(true);
    expect(isTaskCompleted(tasks[1], completions)).toBe(false);
    expect(countAvailableTasks(tasks, completions)).toBe(1);
  });

  test('URL validators block unsafe schemes and distinguish Telegram links', () => {
    expect(isSafeTaskActionUrl('https://t.me/AurevixOfficial')).toBe(true);
    expect(isTelegramTaskActionUrl('https://t.me/AurevixOfficial')).toBe(true);
    expect(isTelegramTaskActionUrl('https://x.com/aurevix')).toBe(false);
    expect(isSafeTaskActionUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeTaskActionUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(validateSafeTaskActionUrl('javascript:alert(1)').ok).toBe(false);
    expect(validateSafeTaskActionUrl('https://x.com/aurevix')).toEqual({ ok: true, url: 'https://x.com/aurevix' });
  });

  test('validateAdminTaskCreatePayload enforces schema, limits, and verification requirements', () => {
    expect(
      validateAdminTaskCreatePayload({
        title: 'Join AUREVIX Channel',
        reward: 0.5,
        icon: 'send',
        verificationType: 'channel_join',
        verificationChannelId: '-1001234567890',
        verificationChannelUsername: '@AurevixOfficial',
      }),
    ).toEqual({
      ok: true,
      record: {
        title: 'Join AUREVIX Channel',
        description: null,
        reward: 0.5,
        reward_currency: 'AVX',
        icon: 'send',
        is_active: true,
        sort_order: 100,
        verification_type: 'channel_join',
        verification_requirement: null,
        verification_channel_id: '-1001234567890',
        verification_channel_username: 'AurevixOfficial',
        action_url: 'https://t.me/AurevixOfficial',
      },
    });

    expect(
      validateAdminTaskCreatePayload({
        title: 'Bad Channel Task',
        reward: 1,
        verificationType: 'channel_join',
      }).ok,
    ).toBe(false);

    expect(
      validateAdminTaskCreatePayload({
        title: 'Swap Milestone',
        reward: 1,
        verificationType: 'swap_count',
        verificationRequirement: 0,
      }).ok,
    ).toBe(false);

    expect(
      validateAdminTaskCreatePayload({
        title: 'XSS Link',
        reward: 1,
        actionUrl: 'javascript:alert(1)',
      }).ok,
    ).toBe(false);

    expect(
      validateAdminTaskCreatePayload({
        title: 'Invite 3 Friends',
        reward: 2.5,
        icon: 'users',
        verificationType: 'referral_count',
        verificationRequirement: 3,
      }),
    ).toEqual({
      ok: true,
      record: {
        title: 'Invite 3 Friends',
        description: null,
        reward: 2.5,
        reward_currency: 'AVX',
        icon: 'users',
        is_active: true,
        sort_order: 100,
        verification_type: 'referral_count',
        verification_requirement: 3,
        verification_channel_id: null,
        verification_channel_username: null,
        action_url: null,
      },
    });

    expect(
      validateAdminTaskCreatePayload({
        title: 'Bad Normal Referral Task',
        reward: 2.5,
        verificationType: 'referral_count',
        verificationRequirement: 0,
      }).ok,
    ).toBe(false);

    expect(
      validateAdminTaskCreatePayload({
        title: 'Fractional Normal Referral Task',
        reward: 2.5,
        verificationType: 'referral_count',
        verificationRequirement: 1.5,
      }).ok,
    ).toBe(false);

    expect(
      validateAdminTaskCreatePayload({
        title: 'Too High Normal Referral Task',
        reward: 2.5,
        verificationType: 'referral_count',
        verificationRequirement: 10001,
      }).ok,
    ).toBe(false);
  });

  test('validateAdminTaskUpdatePayload allows modifying qualified referrals, normal referrals, and verification type on existing tasks', () => {
    const existingQualifiedTask = {
      title: 'Invite 3 friends',
      verification_type: 'referral_deposit_count',
      verification_requirement: 3,
      verification_channel_id: null,
      verification_channel_username: null,
      action_url: null,
    };

    expect(
      validateAdminTaskUpdatePayload(
        { verificationRequirement: 7 },
        existingQualifiedTask,
      ),
    ).toEqual({
      ok: true,
      updates: { verification_requirement: 7 },
      effectiveVerificationType: 'referral_deposit_count',
      newChannelId: null,
    });

    // Switching an existing task to normal referrals (no deposit) with updated count
    expect(
      validateAdminTaskUpdatePayload(
        { verificationType: 'referral_count', verificationRequirement: 5 },
        existingQualifiedTask,
      ),
    ).toEqual({
      ok: true,
      updates: {
        verification_type: 'referral_count',
        verification_requirement: 5,
      },
      effectiveVerificationType: 'referral_count',
      newChannelId: null,
    });

    // Switching a standard link task to qualified referrals requires a valid count
    const existingLinkTask = {
      title: 'Share AUREVIX',
      verification_type: null,
      verification_requirement: null,
      verification_channel_id: null,
      verification_channel_username: null,
      action_url: 'https://x.com/aurevix',
    };

    expect(
      validateAdminTaskUpdatePayload(
        { verificationType: 'referral_deposit_count' },
        existingLinkTask,
      ).ok,
    ).toBe(false);

    expect(
      validateAdminTaskUpdatePayload(
        { verificationType: 'referral_deposit_count', verificationRequirement: 4 },
        existingLinkTask,
      ),
    ).toEqual({
      ok: true,
      updates: {
        verification_type: 'referral_deposit_count',
        verification_requirement: 4,
      },
      effectiveVerificationType: 'referral_deposit_count',
      newChannelId: null,
    });

    // Rejects invalid requirement counts on existing tasks
    expect(
      validateAdminTaskUpdatePayload(
        { verificationRequirement: 0 },
        existingQualifiedTask,
      ).ok,
    ).toBe(false);
  });

  test('getTaskRequirementProgress enforces accomplishment rules per verification type', () => {
    const baseSnapshot = {
      hasConfirmedDeposit: false,
      hasPaidWithdrawal: false,
      completedSwaps: 2,
      totalReferrals: 3,
      depositedReferrals: 0,
    };

    // Normal referrals (referral_count): satisfied even with 0 deposited referrals
    expect(
      getTaskRequirementProgress(
        { verification_type: 'referral_count', verification_requirement: 3 },
        baseSnapshot,
      ),
    ).toEqual({ kind: 'referral_count', current: 3, target: 3, met: true });

    expect(
      getTaskRequirementProgress(
        { verification_type: 'referral_count', verification_requirement: 5 },
        baseSnapshot,
      ),
    ).toEqual({ kind: 'referral_count', current: 3, target: 5, met: false });

    // Referral deposits (referral_deposit_count): strictly requires deposited referrals
    expect(
      getTaskRequirementProgress(
        { verification_type: 'referral_deposit_count', verification_requirement: 3 },
        baseSnapshot,
      ),
    ).toEqual({ kind: 'referral_deposit_count', current: 0, target: 3, met: false });

    // First deposit & first withdrawal
    expect(
      getTaskRequirementProgress(
        { verification_type: 'first_deposit', verification_requirement: 1 },
        baseSnapshot,
      ),
    ).toEqual({ kind: 'first_deposit', current: 0, target: 1, met: false });

    expect(
      getTaskRequirementProgress(
        { verification_type: 'first_withdrawal', verification_requirement: 1 },
        { ...baseSnapshot, hasPaidWithdrawal: true },
      ),
    ).toEqual({ kind: 'first_withdrawal', current: 1, target: 1, met: true });

    // Swap count
    expect(
      getTaskRequirementProgress(
        { verification_type: 'swap_count', verification_requirement: 5 },
        baseSnapshot,
      ),
    ).toEqual({ kind: 'swap_count', current: 2, target: 5, met: false });

    // Link / standard and channel tasks have no count progress object
    expect(getTaskRequirementProgress({ verification_type: null, verification_requirement: null }, baseSnapshot)).toBeNull();
    expect(getTaskRequirementProgress({ verification_type: 'channel_join', verification_requirement: null }, baseSnapshot)).toBeNull();
  });

  test('getChannelTaskUrl falls back to t.me username link for channel_join tasks', () => {
    expect(
      getChannelTaskUrl({
        action_url: null,
        verification_type: 'channel_join',
        verification_channel_username: '@AurevixOfficial',
      }),
    ).toBe('https://t.me/AurevixOfficial');

    expect(
      getChannelTaskUrl({
        action_url: 'https://t.me/+invitehash',
        verification_type: 'channel_join_request',
        verification_channel_username: null,
      }),
    ).toBe('https://t.me/+invitehash');
  });
});

describe('Public catalog Edge Function validation & column allowlists', () => {
  test('accepts allowlisted resources with initData and rejects arbitrary tables or invalid planIds', () => {
    for (const resource of PUBLIC_CATALOG_RESOURCES) {
      expect(parsePublicCatalogRequest({ initData: 'user=%7B%22id%22%3A1%7D', resource })).toEqual({
        ok: true,
        initData: 'user=%7B%22id%22%3A1%7D',
        resource,
        planId: null,
      });
    }

    expect(
      parsePublicCatalogRequest({
        initData: 'user=%7B%22id%22%3A1%7D',
        resource: 'investment_plans',
        planId: '550e8400-e29b-41d4-a716-446655440000',
      }),
    ).toEqual({
      ok: true,
      initData: 'user=%7B%22id%22%3A1%7D',
      resource: 'investment_plans',
      planId: '550e8400-e29b-41d4-a716-446655440000',
    });

    expect(parsePublicCatalogRequest({ initData: '', resource: 'tasks' }).ok).toBe(false);
    expect(parsePublicCatalogRequest({ initData: 'abc', resource: 'profiles' }).ok).toBe(false);
    expect(parsePublicCatalogRequest({ initData: 'abc', resource: 'withdrawal_requests' }).ok).toBe(false);
    expect(parsePublicCatalogRequest({ initData: 'abc', resource: 'investment_plans', planId: 'not-a-uuid' }).ok).toBe(false);
    expect(
      parsePublicCatalogRequest({
        initData: 'abc',
        resource: 'tasks',
        planId: '550e8400-e29b-41d4-a716-446655440000',
      }).ok,
    ).toBe(false);
  });

  test('field projections never expose spin_prizes.probability or deposit_settings.monitor_key_hash', () => {
    expect(PUBLIC_CATALOG_SELECT_FIELDS.spin_prizes).not.toContain('probability');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.deposit_settings).not.toContain('monitor_key_hash');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.deposit_settings).not.toContain('updated_by');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.investment_plans).toContain('mining_rate');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.tasks).toContain('verification_type');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.swap_settings).toContain('swap_fee_ton');
  });

  test('frontend source no longer queries public catalog tables directly with supabase.from', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const srcRoot = path.join(process.cwd(), 'src');

    const walk = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      return entries.flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(full);
        return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
      });
    };

    const files = walk(srcRoot);
    const directTableQueries: string[] = [];
    for (const file of files) {
      const rel = path.relative(process.cwd(), file);
      const content = fs.readFileSync(file, 'utf8');
      if (/supabase[\s\S]{0,60}\.from\(/.test(content)) {
        directTableQueries.push(rel);
      }
    }

    expect(directTableQueries).toEqual([]);
  });

  test('isValidTelegramWebhookSecret enforces Telegram Bot API allowed secret_token characters', () => {
    expect(isValidTelegramWebhookSecret('aurevix_webhook-secret_2026')).toBe(true);
    expect(isValidTelegramWebhookSecret('abc+def/ghi=')).toBe(false);
    expect(isValidTelegramWebhookSecret('secret with spaces')).toBe(false);
    expect(isValidTelegramWebhookSecret('REPLACE_WITH_SECRET')).toBe(false);
    expect(isValidTelegramWebhookSecret('')).toBe(false);
  });
});

function buildUserFriendlyTonAddress(tag: number, workchain: number, hashByte: number): string {
  const payload = new Uint8Array(36);
  payload[0] = tag;
  payload[1] = workchain < 0 ? 256 + workchain : workchain;
  for (let i = 2; i < 34; i += 1) {
    payload[i] = (hashByte + i) & 0xff;
  }
  const crc = crc16xmodem(payload.slice(0, 34));
  payload[34] = crc[0];
  payload[35] = crc[1];
  const base64 = btoa(String.fromCharCode(...payload));
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('TON deposit fixes (validation, error classification, retries, and admin review)', () => {
  test('submitDeposit HTTP error classification surfaces 400/401/403/429/500/503 errors instead of pending', async () => {
    const httpCases: Array<{ status: number; body?: Record<string, unknown>; expectedError: string }> = [
      { status: 400, body: { error: 'Invalid receiving address', status: 'failed' }, expectedError: 'Invalid receiving address' },
      { status: 401, body: { error: 'Unauthorized' }, expectedError: 'Unauthorized' },
      { status: 403, body: { error: 'Profile not found or access denied' }, expectedError: 'Profile not found or access denied' },
      { status: 429, body: { error: 'Too many deposit attempts. Please wait a few minutes and try again.', status: 'failed' }, expectedError: 'Too many deposit attempts. Please wait a few minutes and try again.' },
      { status: 500, body: { error: 'Internal error', status: 'failed' }, expectedError: 'Internal error' },
      { status: 503, body: { error: 'Deposit receiving address is not configured', status: 'failed' }, expectedError: 'Deposit receiving address is not configured' },
    ];

    for (const testCase of httpCases) {
      const response = new Response(JSON.stringify(testCase.body), {
        status: testCase.status,
        headers: { 'Content-Type': 'application/json' },
      });
      const result = await resolveVerifyDepositInvokeResult(null, { context: response });
      expect(result).toEqual({ error: testCase.expectedError, status: 'failed' });
    }

    // Non-JSON 503 and 500 HTTP responses must still fail with clear fallback messages, never pending.
    const nonJson503 = new Response('Service Unavailable', { status: 503 });
    expect(await resolveVerifyDepositInvokeResult(null, { context: nonJson503 })).toEqual({
      error: 'Deposit verification service is temporarily unavailable. Please try again later.',
      status: 'failed',
    });

    const nonJson429 = new Response('Rate limited', { status: 429 });
    expect(await resolveVerifyDepositInvokeResult(null, { context: nonJson429 })).toEqual({
      error: 'Too many deposit attempts. Please wait a few minutes and try again.',
      status: 'failed',
    });
  });

  test('submitDeposit only marks outcome as pending when request outcome is genuinely uncertain', async () => {
    // Network / fetch drop without an HTTP Response context
    expect(await resolveVerifyDepositInvokeResult(null, new Error('FunctionsFetchError'))).toEqual({
      error: null,
      status: 'pending',
    });

    // Gateway timeout (504 / 502) without structured JSON error body
    const gateway504 = new Response('Gateway Timeout', { status: 504 });
    expect(await resolveVerifyDepositInvokeResult(null, { context: gateway504 })).toEqual({
      error: null,
      status: 'pending',
    });

    const gateway502 = new Response('', { status: 502 });
    expect(await resolveVerifyDepositInvokeResult(null, { context: gateway502 })).toEqual({
      error: null,
      status: 'pending',
    });

    // 200 OK responses behave accurately
    expect(await resolveVerifyDepositInvokeResult({ status: 'confirmed', amount: 10 }, null)).toEqual({
      error: null,
      status: 'confirmed',
    });
    expect(await resolveVerifyDepositInvokeResult({ status: 'pending', message: 'Waiting' }, null)).toEqual({
      error: null,
      status: 'pending',
    });
  });

  test('filterDepositsForRetry stops polling already-confirmed deposits and excludes review/failed rows', () => {
    const nowIso = new Date().toISOString();
    const deposits = [
      {
        id: 'dep-confirmed-plan',
        profile_id: 'prof-1',
        tx_hash: 'tx-1',
        on_chain_tx_hash: 'chain-1',
        token: 'TON' as const,
        amount: 15,
        status: 'confirmed' as const,
        receiving_address: 'UQ...',
        sender_address: '0:abc',
        plan_id: '550e8400-e29b-41d4-a716-446655440000',
        verified_at: nowIso,
        credited: true,
        failure_reason: null,
        created_at: nowIso,
      },
      {
        id: 'dep-pending',
        profile_id: 'prof-1',
        tx_hash: 'tx-2',
        on_chain_tx_hash: null,
        token: 'TON' as const,
        amount: 5,
        status: 'pending' as const,
        receiving_address: 'UQ...',
        sender_address: '0:abc',
        plan_id: null,
        verified_at: null,
        credited: false,
        failure_reason: null,
        created_at: nowIso,
      },
      {
        id: 'dep-review',
        profile_id: 'prof-1',
        tx_hash: 'tx-3',
        on_chain_tx_hash: null,
        token: 'TON' as const,
        amount: 10,
        status: 'review' as const,
        receiving_address: 'UQ...',
        sender_address: '0:abc',
        plan_id: null,
        verified_at: null,
        credited: false,
        failure_reason: null,
        created_at: nowIso,
      },
      {
        id: 'dep-failed',
        profile_id: 'prof-1',
        tx_hash: 'tx-4',
        on_chain_tx_hash: null,
        token: 'TON' as const,
        amount: 5,
        status: 'failed' as const,
        receiving_address: 'UQ...',
        sender_address: '0:abc',
        plan_id: null,
        verified_at: null,
        credited: false,
        failure_reason: 'record "v_referrer" is not assigned yet',
        created_at: nowIso,
      },
    ];

    const filtered = filterDepositsForRetry(deposits);
    expect(filtered.map((d) => d.id)).toEqual(['dep-pending']);
  });

  test('validateMainnetTonAddress enforces CRC-16 checksum and rejects testnet and placeholder addresses', () => {
    const mainnetNonBounce = buildUserFriendlyTonAddress(0x51, 0, 0x2a);
    const mainnetBounce = buildUserFriendlyTonAddress(0x11, 0, 0x2a);
    const testnetBounce = buildUserFriendlyTonAddress(0x91, 0, 0x2a);
    const testnetNonBounce = buildUserFriendlyTonAddress(0xd1, 0, 0x2a);

    const validNonBounce = validateMainnetTonAddress(mainnetNonBounce);
    expect(validNonBounce.valid).toBe(true);

    const validBounce = validateMainnetTonAddress(mainnetBounce);
    expect(validBounce.valid).toBe(true);

    // Corrupt a character to invalidate CRC-16 checksum
    const lastChar = mainnetNonBounce.slice(-1);
    const corruptedChar = lastChar === 'A' ? 'B' : 'A';
    const badChecksum = mainnetNonBounce.slice(0, -1) + corruptedChar;
    const checksumResult = validateMainnetTonAddress(badChecksum);
    expect(checksumResult.valid).toBe(false);
    if (!checksumResult.valid) {
      expect(checksumResult.error).toContain('checksum');
    }
    expect(decodeTonAddress(badChecksum)).toBeNull();

    // Testnet addresses with valid CRC-16 must still be rejected
    const testnetResult1 = validateMainnetTonAddress(testnetBounce);
    expect(testnetResult1.valid).toBe(false);
    if (!testnetResult1.valid) {
      expect(testnetResult1.error).toContain('Testnet');
    }
    const testnetResult2 = validateMainnetTonAddress(testnetNonBounce);
    expect(testnetResult2.valid).toBe(false);

    // Placeholder rejection
    expect(validateMainnetTonAddress(LEGACY_PLACEHOLDER_TON_ADDRESS).valid).toBe(false);
    expect(validateMainnetTonAddress('REPLACE_WITH_AUREVIX_TON_ADDRESS').valid).toBe(false);
  });

  test('sameTonAddress matches equivalent bounceable, non-bounceable, and raw mainnet formats', () => {
    const mainnetNonBounce = buildUserFriendlyTonAddress(0x51, 0, 0x42);
    const mainnetBounce = buildUserFriendlyTonAddress(0x11, 0, 0x42);
    const otherMainnet = buildUserFriendlyTonAddress(0x51, 0, 0x77);
    const testnetSameHash = buildUserFriendlyTonAddress(0x91, 0, 0x42);
    const raw = normalizeTonAddress(mainnetNonBounce)!;

    expect(raw.startsWith('0:')).toBe(true);
    expect(sameTonAddress(mainnetNonBounce, mainnetBounce)).toBe(true);
    expect(sameTonAddress(mainnetNonBounce, raw)).toBe(true);
    expect(sameTonAddress(mainnetBounce, raw)).toBe(true);
    expect(sameTonAddress(mainnetNonBounce, otherMainnet)).toBe(false);
    expect(sameTonAddress(mainnetNonBounce, testnetSameHash)).toBe(false);
  });

  test('resolveDepositRetrySender uses stored deposit_verifications.sender_address before profile.wallet_address', () => {
    expect(resolveDepositRetrySender('0:original_sender', '0:new_wallet')).toBe('0:original_sender');
    expect(resolveDepositRetrySender('0:original_sender', null)).toBe('0:original_sender');
    expect(resolveDepositRetrySender(null, '0:current_wallet')).toBe('0:current_wallet');
    expect(resolveDepositRetrySender('   ', '0:current_wallet')).toBe('0:current_wallet');
    expect(resolveDepositRetrySender(null, null)).toBeNull();
  });

  test('edge functions and AdminScreen enforce security & review invariants in source', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const adminDepositActionSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-deposit-action/index.ts'),
      'utf8',
    );
    expect(adminDepositActionSrc).toContain('validateMainnetTonAddress(body.tonReceivingAddress)');
    expect(adminDepositActionSrc).not.toContain('!isValidTonAddress(body.tonReceivingAddress)');

    const verifyDepositSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/verify-deposit/index.ts'),
      'utf8',
    );
    expect(verifyDepositSrc).toContain('sameTonAddress(receivingAddress, currentAddress)');
    expect(verifyDepositSrc).not.toContain('receivingAddress !== currentAddress');
    expect(verifyDepositSrc).toContain('resolveDepositRetrySender(existingRow?.sender_address, profile.wallet_address)');

    const adminScreenSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/screens/AdminScreen.tsx'),
      'utf8',
    );
    expect(adminScreenSrc).toContain("['all', 'pending', 'review', 'confirmed', 'failed']");
    expect(adminScreenSrc).toContain("d.status === 'review'");
  });
});

describe('Pre-launch remediation invariants & regression suite', () => {
  test('public/tonconnect-manifest.json preserves https://xevion.network identity and Cloudflare Pages iconUrl', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const raw = fs.readFileSync(path.join(process.cwd(), 'public/tonconnect-manifest.json'), 'utf8');
    const manifest = JSON.parse(raw) as { url?: string; name?: string; iconUrl?: string };

    expect(manifest.url).toBe('https://xevion.network');
    expect(manifest.name).toBe('XEVION');
    expect(manifest.iconUrl).toBe('https://xevion-network.pages.dev/xevion-icon.svg');
  });

  test('migration 20261206000000 accrues mining before plan upgrade, enforces upgrade-only tier check, and preserves idempotency', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
    const timestamps = migrationFiles.map((name) => name.split('_')[0]);
    expect(new Set(timestamps).size).toBe(timestamps.length);

    const migrationSql = fs.readFileSync(
      path.join(migrationsDir, '20261206000000_prelaunch_mining_and_upgrade_integrity.sql'),
      'utf8',
    );

    const purchaseBlockStart = migrationSql.indexOf('CREATE OR REPLACE FUNCTION public.purchase_plan');
    const creditBlockStart = migrationSql.indexOf('CREATE OR REPLACE FUNCTION public.credit_verified_deposit');
    expect(purchaseBlockStart).toBeGreaterThanOrEqual(0);
    expect(creditBlockStart).toBeGreaterThan(purchaseBlockStart);

    const purchaseBlock = migrationSql.slice(purchaseBlockStart, creditBlockStart);
    expect(purchaseBlock).toContain('PERFORM public.accrue_mining_earnings(p_profile_id);');
    expect(purchaseBlock.indexOf('PERFORM public.accrue_mining_earnings(p_profile_id);')).toBeLessThan(
      purchaseBlock.indexOf('plan_id = p_plan_id'),
    );
    expect(purchaseBlock).toContain('REVOKE ALL ON FUNCTION public.purchase_plan');
    expect(purchaseBlock).toContain('TO service_role');

    const creditBlock = migrationSql.slice(creditBlockStart);
    expect(creditBlock).toContain('ALREADY_CREDITED');
    expect(creditBlock).toContain('PLAN_DOWNGRADE_BLOCKED');
    expect(creditBlock).toContain('v_plan.price <= v_current_plan.price');
    // Idempotency checks must precede plan downgrade rejection so replayed confirmed transactions still return ALREADY_CREDITED
    expect(creditBlock.indexOf("RETURN jsonb_build_object('error', 'ALREADY_CREDITED'")).toBeLessThan(
      creditBlock.indexOf('PLAN_DOWNGRADE_BLOCKED'),
    );
    expect(creditBlock).toContain('PERFORM public.accrue_mining_earnings(p_profile_id);');
    expect(creditBlock.indexOf('PERFORM public.accrue_mining_earnings(p_profile_id);')).toBeLessThan(
      creditBlock.lastIndexOf('plan_id = p_plan_id'),
    );
    expect(creditBlock).toContain('REVOKE ALL ON FUNCTION public.credit_verified_deposit');
    expect(creditBlock).toContain('TO service_role');
  });

  test('isTerminalDepositCreditError, parseRetryAfterMs, and runWithConcurrency behave safely', async () => {
    expect(isTerminalDepositCreditError('DEPOSIT_BELOW_MINIMUM')).toBe(true);
    expect(isTerminalDepositCreditError('PLAN_AMOUNT_TOO_LOW')).toBe(true);
    expect(isTerminalDepositCreditError('PLAN_DOWNGRADE_BLOCKED')).toBe(true);
    expect(isTerminalDepositCreditError('ALREADY_CREDITED')).toBe(false);
    expect(isTerminalDepositCreditError('connection timeout')).toBe(false);

    expect(parseRetryAfterMs(null, 3000)).toBe(3000);
    expect(parseRetryAfterMs('invalid', 3000)).toBe(3000);
    expect(parseRetryAfterMs('0', 3000)).toBe(3000);
    expect(parseRetryAfterMs('0.2', 3000)).toBe(1000);
    expect(parseRetryAfterMs('4', 3000)).toBe(4000);
    expect(parseRetryAfterMs('30', 3000)).toBe(10000);

    let active = 0;
    let maxObserved = 0;
    const input = [1, 2, 3, 4, 5, 6, 7];
    const results = await runWithConcurrency(input, 3, async (item) => {
      active += 1;
      maxObserved = Math.max(maxObserved, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active -= 1;
      return item * 10;
    });
    expect(maxObserved).toBeLessThanOrEqual(3);
    expect(results).toEqual([10, 20, 30, 40, 50, 60, 70]);
    expect(await runWithConcurrency([], 3, async () => 1)).toEqual([]);
  });

  test('Edge Functions implement timeouts, concurrency bounds, paginated stats, DB-level filters, and Telegram notification parity', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const verifyDepositSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/verify-deposit/index.ts'),
      'utf8',
    );
    expect(verifyDepositSrc).toContain('TONAPI_REQUEST_TIMEOUT_MS');
    expect(verifyDepositSrc).toContain('controller.abort()');
    expect(verifyDepositSrc).toContain("kind: 'rate_limited'");
    expect(verifyDepositSrc).toContain('isTerminalDepositCreditError');
    expect(verifyDepositSrc).toContain('dispatchVerifiedDepositTelegramNotifications');
    expect(verifyDepositSrc).toContain('syncAlreadyConfirmedDepositNotification');
    expect(verifyDepositSrc).toContain("status: 'pending'");

    const adminUserActionSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-user-action/index.ts'),
      'utf8',
    );
    expect(adminUserActionSrc).toContain('dispatchVerifiedDepositTelegramNotifications');
    expect(adminUserActionSrc).toContain('PLAN_DOWNGRADE_BLOCKED');

    const adminReadSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'),
      'utf8',
    );
    expect(adminReadSrc).toContain('runWithConcurrency');
    expect(adminReadSrc).toContain('sumPaginatedProfilesTotals');
    expect(adminReadSrc).toContain('sumPaginatedPaidWithdrawals');
    expect(adminReadSrc).toContain(".in('status', ['pending', 'review'])");
    expect(adminReadSrc).toContain(".select('id', { count: 'exact', head: true })");
    expect(adminReadSrc).toContain("if (status && status !== 'all') query = query.eq('status', status);");
    expect(adminReadSrc).not.toContain('rows.filter((row) => (row as { status?: string }).status === status)');

    const manageNotificationsSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/manage-notifications/index.ts'),
      'utf8',
    );
    expect(manageNotificationsSrc).toContain('PAGE_SIZE = 1000');
    expect(manageNotificationsSrc).toContain('INSERT_BATCH_SIZE = 500');
    expect(manageNotificationsSrc).toContain('notificationIdByProfileId');
  });

  test('EN, RU, and ES i18n dictionaries maintain 100% key parity, non-empty values, and matching FAQ counts', async () => {
    const enKeys = Object.keys(translations.en).sort();
    const ruKeys = Object.keys(translations.ru).sort();
    const esKeys = Object.keys(translations.es).sort();

    expect(ruKeys).toEqual(enKeys);
    expect(esKeys).toEqual(enKeys);
    expect(enKeys).toContain('status_review');

    for (const lang of ['en', 'ru', 'es'] as const) {
      for (const key of enKeys) {
        const value = translations[lang][key as keyof typeof translations.en];
        expect(typeof value).toBe('string');
        expect(value.trim().length).toBeGreaterThan(0);
      }
    }

    expect(faqTranslations.ru.length).toBe(faqTranslations.en.length);
    expect(faqTranslations.es.length).toBe(faqTranslations.en.length);
  });

  test('TON wallet connection helpers configure TWA return URL, isolate pending connects, and resolve errors cleanly', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    expect(
      buildTonConnectActionsConfiguration({ telegramBotUsername: '@AurevixEarnBot', inTelegram: true }),
    ).toEqual({
      returnStrategy: 'back',
      twaReturnUrl: 'https://t.me/AurevixEarnBot',
    });

    expect(
      buildTonConnectActionsConfiguration({ telegramBotUsername: 'AurevixEarnBot', inTelegram: false }),
    ).toEqual({
      returnStrategy: 'back',
    });

    expect(
      buildTonConnectActionsConfiguration({ telegramBotUsername: '', inTelegram: true }),
    ).toEqual({
      returnStrategy: 'back',
    });

    const walletInUseText = translations.es.wallet_in_use;
    expect(resolveWalletErrorMessage('This wallet is already connected to another account.', walletInUseText)).toBe(walletInUseText);
    expect(resolveWalletErrorMessage('wallet_in_use', walletInUseText)).toBe(walletInUseText);
    expect(resolveWalletErrorMessage('Please reconnect your wallet to send transactions', walletInUseText)).toBe(
      'Please reconnect your wallet to send transactions',
    );
    expect(resolveWalletErrorMessage(null, walletInUseText)).toBeNull();

    const now = 1_700_000_000_000;
    const serialized = serializePendingWalletConnect('profile-a', now);
    expect(hasMatchingPendingWalletConnect(serialized, 'profile-a', now + 30_000)).toBe(true);
    expect(hasMatchingPendingWalletConnect(serialized, 'profile-b', now + 30_000)).toBe(false);
    expect(hasMatchingPendingWalletConnect(serialized, 'profile-a', now + WALLET_CONNECT_PENDING_TTL_MS + 1)).toBe(false);

    const useWalletSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useWallet.tsx'), 'utf8');
    expect(useWalletSrc).toContain('PRE_CONNECT_DISCONNECT_TIMEOUT_MS');
    expect(useWalletSrc).toContain('actionsConfiguration={actionsConfiguration}');
    expect(useWalletSrc).toContain('walletMutationProfilePatch(result, \'connect\', tonRawAddress)');
    expect(useWalletSrc).toContain('return createBundledWalletsResponse();');
  });
});

describe('High-traffic concurrency, coalescing, caching & timeout resilience', () => {
  test('createTtlCoalescer deduplicates concurrent calls, expires entries on TTL, and does not cache rejections', async () => {
    let now = 1_000;
    const coalescer = createTtlCoalescer<string>(5_000, 2, () => now);
    let loaderCalls = 0;

    // 10 concurrent calls for the same key execute loader only once
    const batch = await Promise.all(
      Array.from({ length: 10 }, () =>
        coalescer.run('catalog:plans', async () => {
          loaderCalls += 1;
          await new Promise((resolve) => setTimeout(resolve, 10));
          return `plans-v${loaderCalls}`;
        }),
      ),
    );
    expect(loaderCalls).toBe(1);
    expect(new Set(batch)).toEqual(new Set(['plans-v1']));

    // Subsequent call within TTL returns cached value without invoking loader
    now += 4_000;
    expect(await coalescer.run('catalog:plans', async () => {
      loaderCalls += 1;
      return 'plans-v2';
    })).toBe('plans-v1');
    expect(loaderCalls).toBe(1);

    // After TTL expiration, loader runs again
    now += 2_000;
    expect(await coalescer.run('catalog:plans', async () => {
      loaderCalls += 1;
      return 'plans-v2';
    })).toBe('plans-v2');
    expect(loaderCalls).toBe(2);

    // Failed loaders never poison the cache
    await expect(
      coalescer.run('catalog:failing', async () => {
        throw new Error('transient failure');
      }),
    ).rejects.toThrow('transient failure');
    expect(await coalescer.run('catalog:failing', async () => 'recovered')).toBe('recovered');
  });

  test('fetchWithTimeout aborts hung outbound calls cleanly and passes through fast responses', async () => {
    const fastFetch = (async () => new Response(JSON.stringify({ ok: true }), { status: 200 })) as typeof fetch;
    const okResp = await fetchWithTimeout('https://example.test/ok', {}, 200, fastFetch);
    expect(okResp.status).toBe(200);

    const slowFetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      })) as typeof fetch;

    await expect(fetchWithTimeout('https://example.test/slow', {}, 25, slowFetch)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  test('createAsyncCoalescer respects shouldCache, invalidatePrefix, and promiseWithTimeout / createTrailingCooldown bounds', async () => {
    let now = 10_000;
    const cache = createAsyncCoalescer<{ ok: boolean; value: number }>(5_000, 10, () => now);
    let calls = 0;

    // Error results with shouldCache: false are never cached
    const failed = await cache.run(
      'user-1:tx',
      async () => {
        calls += 1;
        return { ok: false, value: calls };
      },
      { shouldCache: (res) => res.ok },
    );
    expect(failed).toEqual({ ok: false, value: 1 });

    // Next call retries instead of returning stale error
    const succeeded = await cache.run(
      'user-1:tx',
      async () => {
        calls += 1;
        return { ok: true, value: calls };
      },
      { shouldCache: (res) => res.ok },
    );
    expect(succeeded).toEqual({ ok: true, value: 2 });
    expect(calls).toBe(2);

    // Subsequent call within TTL hits cache
    expect(
      await cache.run('user-1:tx', async () => ({ ok: true, value: 999 }), { shouldCache: (res) => res.ok }),
    ).toEqual({ ok: true, value: 2 });

    // Advancing past 5s TTL expires cached value
    now += 6_000;
    expect(
      await cache.run('user-1:tx', async () => {
        calls += 1;
        return { ok: true, value: 20 };
      }, { shouldCache: (res) => res.ok }),
    ).toEqual({ ok: true, value: 20 });
    expect(calls).toBe(3);

    // Prefix invalidation clears all entries for that profile
    await cache.run('user-2:tx', async () => ({ ok: true, value: 77 }), { shouldCache: (res) => res.ok });
    cache.invalidatePrefix('user-1:');
    expect(
      await cache.run('user-1:tx', async () => ({ ok: true, value: 3 }), { shouldCache: (res) => res.ok }),
    ).toEqual({ ok: true, value: 3 });
    expect(
      await cache.run('user-2:tx', async () => ({ ok: true, value: 88 }), { shouldCache: (res) => res.ok }),
    ).toEqual({ ok: true, value: 77 });

    // promiseWithTimeout resolves fast promises and rejects stalled ones
    expect(await promiseWithTimeout(Promise.resolve(42), 100)).toBe(42);
    await expect(
      promiseWithTimeout(new Promise(() => {}), 20, 'Timed out waiting'),
    ).rejects.toThrow('Timed out waiting');

    // createTrailingCooldown deduplicates concurrent calls and throttles within cooldown window
    let cooldownNow = 50_000;
    const cooldown = createTrailingCooldown(25_000, () => cooldownNow);
    let retryPasses = 0;

    const concurrentRetries = await Promise.all([
      cooldown.run(async () => {
        retryPasses += 1;
        await new Promise((r) => setTimeout(r, 10));
        return true;
      }, false),
      cooldown.run(async () => {
        retryPasses += 1;
        return true;
      }, false),
    ]);
    expect(retryPasses).toBe(1);
    expect(concurrentRetries).toEqual([true, true]);

    // Within 25s cooldown returns fallbackValue without executing task
    cooldownNow += 10_000;
    expect(await cooldown.run(async () => { retryPasses += 1; return true; }, false)).toBe(false);
    expect(retryPasses).toBe(1);

    // After 25s cooldown executes again
    cooldownNow += 20_000;
    expect(await cooldown.run(async () => { retryPasses += 1; return true; }, false)).toBe(true);
    expect(retryPasses).toBe(2);
  });
});

describe('Configurable Swap Settings, Authorization, Limits & Parity', () => {
  test('validateSwapSettingsPayload and validateAdminSwapSettingsForm accept valid configs and reject invalid or unreasonable inputs', () => {
    const validFixed = validateSwapSettingsPayload({
      swapsEnabled: true,
      rateMode: 'fixed',
      avxReferencePriceUsd: 0.5,
      mnxToTonRate: 1.25,
      tonToMnxRate: 0.9,
      feeType: 'percentage',
      swapFeeMnx: 0.1,
      swapFeeTon: 0.1,
      feePercentage: 2.5,
      minSwapAmount: 0.5,
      maxSwapAmount: 500,
    });
    expect(validFixed.ok).toBe(true);
    if (validFixed.ok) {
      expect(validFixed.record).toEqual({
        swaps_enabled: true,
        rate_mode: 'fixed',
        avx_reference_price_usd: 0.5,
        mnx_to_ton_rate: 1.25,
        ton_to_mnx_rate: 0.9,
        fee_type: 'percentage',
        swap_fee_mnx: 0.1,
        swap_fee_ton: 0.1,
        fee_percentage: 2.5,
        min_swap_amount: 0.5,
        max_swap_amount: 500,
      });
    }

    const unlimitedMax = validateSwapSettingsPayload({
      swapsEnabled: false,
      rateMode: 'market',
      mnxToTonRate: 1,
      tonToMnxRate: 1,
      feeType: 'fixed',
      swapFeeMnx: 0.1,
      swapFeeTon: 0.1,
      feePercentage: 0,
      minSwapAmount: 1,
      maxSwapAmount: null,
    });
    expect(unlimitedMax.ok).toBe(true);
    if (unlimitedMax.ok) {
      expect(unlimitedMax.record.avx_reference_price_usd).toBe(1);
      expect(unlimitedMax.record.max_swap_amount).toBeNull();
      expect(unlimitedMax.record.swaps_enabled).toBe(false);
    }

    expect(validateSwapSettingsPayload({ avxReferencePriceUsd: 0 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ avxReferencePriceUsd: -0.5 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ avxReferencePriceUsd: 2_000_000 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ avxReferencePriceUsd: Number.NaN }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ mnxToTonRate: 0 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ mnxToTonRate: -1 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ tonToMnxRate: 2_000_000 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ swapFeeMnx: -0.01 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ swapFeeTon: 100_001 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ feePercentage: -1 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ feePercentage: 100 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ minSwapAmount: 0 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ minSwapAmount: 10, maxSwapAmount: 5 }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ rateMode: 'oracle' }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ feeType: 'tiered' }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ swapsEnabled: 'yes' }).ok).toBe(false);
    expect(validateSwapSettingsPayload({ mnxToTonRate: Number.NaN }).ok).toBe(false);

    const validMarketForm = validateAdminSwapSettingsForm({
      swapsEnabled: true,
      rateMode: 'market',
      avxReferencePriceUsd: '0.50',
      mnxToTonRate: '1',
      tonToMnxRate: '1',
      feeType: 'fixed',
      swapFeeMnx: '0.1',
      swapFeeTon: '0.1',
      feePercentage: '0',
      minSwapAmount: '1',
      maxSwapAmount: '',
    });
    expect(validMarketForm.ok).toBe(true);
    if (validMarketForm.ok) {
      expect(validMarketForm.payload.avxReferencePriceUsd).toBe(0.5);
    }

    const invalidRefPriceForm = validateAdminSwapSettingsForm({
      swapsEnabled: true,
      rateMode: 'market',
      avxReferencePriceUsd: '0',
      mnxToTonRate: '1',
      tonToMnxRate: '1',
      feeType: 'fixed',
      swapFeeMnx: '0.1',
      swapFeeTon: '0.1',
      feePercentage: '0',
      minSwapAmount: '1',
      maxSwapAmount: '',
    });
    expect(invalidRefPriceForm.ok).toBe(false);

    const invalidForm = validateAdminSwapSettingsForm({
      swapsEnabled: true,
      rateMode: 'fixed',
      avxReferencePriceUsd: '1.00',
      mnxToTonRate: '-2',
      tonToMnxRate: '1',
      feeType: 'fixed',
      swapFeeMnx: '0.1',
      swapFeeTon: '0.1',
      feePercentage: '0',
      minSwapAmount: '1',
      maxSwapAmount: '',
    });
    expect(invalidForm.ok).toBe(false);
  });

  test('Frontend and backend swap quotes match across live market, fixed independent rates, fixed/percentage fees, limits, and disable switch', () => {
    expect(normalizeSwapSettings(null)).toEqual(DEFAULT_SWAP_SETTINGS);

    // 1. Live market defaults match screenshot rate math (1 / 0.864664 = 1.156519 TON) & 0.100000 fee
    const marketBackend = computeBackendSwapQuote({
      direction: 'mnx_to_ton',
      amountIn: 2,
      settings: DEFAULT_SWAP_SETTINGS,
      tonMarketPriceUsd: 0.864664,
    });
    const marketFrontend = computeFrontendSwapQuote({
      direction: 'mnx_to_ton',
      amountIn: 2,
      settings: DEFAULT_SWAP_SETTINGS,
      tonMarketPriceUsd: 0.864664,
    });
    expect(marketBackend).toEqual(marketFrontend);
    expect(marketBackend.ok).toBe(true);
    if (marketBackend.ok) {
      expect(roundBackendSwapAmount(marketBackend.displayRate)).toBe(1.156519);
      expect(marketBackend.fee).toBe(0.1);
      expect(marketBackend.amountOut).toBe(roundBackendSwapAmount(2 * (1 / 0.864664)));
      expect(marketBackend.totalDeduct).toBe(2.1);
    }

    // 1b. Live market mode with custom avx_reference_price_usd = $0.50 and live TON = $2.00 scales both directions
    const scaledMarketSettings = normalizeSwapSettings({
      ...DEFAULT_SWAP_SETTINGS,
      rate_mode: 'market',
      avx_reference_price_usd: 0.5,
    });
    const scaledAvxToTonBack = computeBackendSwapQuote({
      direction: 'mnx_to_ton',
      amountIn: 10,
      settings: scaledMarketSettings,
      tonMarketPriceUsd: 2.0,
    });
    const scaledAvxToTonFront = computeFrontendSwapQuote({
      direction: 'mnx_to_ton',
      amountIn: 10,
      settings: scaledMarketSettings,
      tonMarketPriceUsd: 2.0,
    });
    const scaledAvxToTonPreview = computeSwapPreview({
      direction: 'mnx_to_ton',
      amountIn: 10,
      settings: scaledMarketSettings,
      tonMarketPriceUsd: 2.0,
    });
    expect(scaledAvxToTonBack).toEqual(scaledAvxToTonFront);
    expect(scaledAvxToTonBack.ok).toBe(true);
    if (scaledAvxToTonBack.ok) {
      expect(scaledAvxToTonBack.displayRate).toBe(0.25); // 0.50 / 2.00
      expect(scaledAvxToTonBack.amountOut).toBe(2.5);
      expect(scaledAvxToTonBack.fee).toBe(0.1);
      expect(scaledAvxToTonBack.totalDeduct).toBe(10.1);
      expect(scaledAvxToTonPreview.displayRate).toBe(0.25);
      expect(scaledAvxToTonPreview.amountOut).toBe(2.5);
    }

    const scaledTonToAvxBack = computeBackendSwapQuote({
      direction: 'ton_to_mnx',
      amountIn: 10,
      settings: scaledMarketSettings,
      tonMarketPriceUsd: 2.0,
    });
    const scaledTonToAvxFront = computeFrontendSwapQuote({
      direction: 'ton_to_mnx',
      amountIn: 10,
      settings: scaledMarketSettings,
      tonMarketPriceUsd: 2.0,
    });
    const scaledTonToAvxPreview = computeSwapPreview({
      direction: 'ton_to_mnx',
      amountIn: 10,
      settings: scaledMarketSettings,
      tonMarketPriceUsd: 2.0,
    });
    expect(scaledTonToAvxBack).toEqual(scaledTonToAvxFront);
    expect(scaledTonToAvxBack.ok).toBe(true);
    if (scaledTonToAvxBack.ok) {
      expect(scaledTonToAvxBack.displayRate).toBe(4); // 2.00 / 0.50
      expect(scaledTonToAvxBack.amountOut).toBe(40);
      expect(scaledTonToAvxBack.fee).toBe(0.1);
      expect(scaledTonToAvxBack.totalDeduct).toBe(10.1);
      expect(scaledTonToAvxPreview.displayRate).toBe(4);
      expect(scaledTonToAvxPreview.amountOut).toBe(40);
    }

    // 2. Custom independent fixed rates + percentage fee + rounding parity (completely independent of avx_reference_price_usd)
    const fixedSettings = normalizeSwapSettings({
      swaps_enabled: true,
      rate_mode: 'fixed',
      avx_reference_price_usd: 0.5,
      mnx_to_ton_rate: 0.75,
      ton_to_mnx_rate: 1.6,
      fee_type: 'percentage',
      swap_fee_mnx: 0.1,
      swap_fee_ton: 0.1,
      fee_percentage: 2.5,
      min_swap_amount: 0.5,
      max_swap_amount: 100,
    });

    const mnxToTonBack = computeBackendSwapQuote({ direction: 'mnx_to_ton', amountIn: 10, settings: fixedSettings, tonMarketPriceUsd: 2.0 });
    const mnxToTonFront = computeFrontendSwapQuote({ direction: 'mnx_to_ton', amountIn: 10, settings: fixedSettings, tonMarketPriceUsd: 2.0 });
    const mnxPreview = computeSwapPreview({ direction: 'mnx_to_ton', amountIn: 10, settings: fixedSettings, tonMarketPriceUsd: 2.0 });
    expect(mnxToTonBack).toEqual(mnxToTonFront);
    expect(mnxToTonBack.ok).toBe(true);
    if (mnxToTonBack.ok) {
      expect(mnxToTonBack.displayRate).toBe(0.75);
      expect(mnxToTonBack.fee).toBe(0.25);
      expect(mnxToTonBack.amountOut).toBe(7.5);
      expect(mnxToTonBack.totalDeduct).toBe(10.25);
      expect(mnxPreview).toEqual({
        displayRate: mnxToTonBack.displayRate,
        fee: mnxToTonBack.fee,
        amountOut: mnxToTonBack.amountOut,
        totalDeduct: mnxToTonBack.totalDeduct,
      });
    }

    const tonToMnxBack = computeBackendSwapQuote({ direction: 'ton_to_mnx', amountIn: 10, settings: fixedSettings, tonMarketPriceUsd: 2.0 });
    const tonToMnxFront = computeFrontendSwapQuote({ direction: 'ton_to_mnx', amountIn: 10, settings: fixedSettings, tonMarketPriceUsd: 2.0 });
    expect(tonToMnxBack).toEqual(tonToMnxFront);
    expect(tonToMnxBack.ok).toBe(true);
    if (tonToMnxBack.ok) {
      expect(tonToMnxBack.displayRate).toBe(1.6);
      expect(tonToMnxBack.fee).toBe(0.25);
      expect(tonToMnxBack.amountOut).toBe(16);
      expect(tonToMnxBack.totalDeduct).toBe(10.25);
    }

    // Changing avx_reference_price_usd in fixed mode does not affect fixed-rate quotes
    const fixedDifferentRef = { ...fixedSettings, avx_reference_price_usd: 2.5 };
    expect(computeBackendSwapQuote({ direction: 'mnx_to_ton', amountIn: 10, settings: fixedDifferentRef, tonMarketPriceUsd: 2.0 })).toEqual(mnxToTonBack);
    expect(computeBackendSwapQuote({ direction: 'ton_to_mnx', amountIn: 10, settings: fixedDifferentRef, tonMarketPriceUsd: 2.0 })).toEqual(tonToMnxBack);

    // 3. computeMaxSwapInput guarantees max + fee <= available for both percentage & fixed fees and respects max_swap_amount
    const maxPct = computeMaxSwapInput(10.25, 'mnx_to_ton', fixedSettings);
    const maxPctQuote = computeFrontendSwapQuote({ direction: 'mnx_to_ton', amountIn: maxPct, settings: fixedSettings });
    expect(maxPctQuote.ok).toBe(true);
    if (maxPctQuote.ok) {
      expect(maxPctQuote.totalDeduct).toBeLessThanOrEqual(10.25);
    }
    expect(computeMaxSwapInput(500, 'mnx_to_ton', fixedSettings)).toBe(100);

    // 4. Min, max, and disabled switches match between frontend and backend
    expect(computeBackendSwapQuote({ direction: 'mnx_to_ton', amountIn: 0.4, settings: fixedSettings })).toMatchObject({ ok: false, error: 'MINIMUM_AMOUNT' });
    expect(computeFrontendSwapQuote({ direction: 'mnx_to_ton', amountIn: 0.4, settings: fixedSettings })).toMatchObject({ ok: false, error: 'MINIMUM_AMOUNT' });
    expect(computeBackendSwapQuote({ direction: 'mnx_to_ton', amountIn: 101, settings: fixedSettings })).toMatchObject({ ok: false, error: 'MAXIMUM_AMOUNT' });
    expect(computeFrontendSwapQuote({ direction: 'mnx_to_ton', amountIn: 101, settings: fixedSettings })).toMatchObject({ ok: false, error: 'MAXIMUM_AMOUNT' });

    const disabledSettings = { ...fixedSettings, swaps_enabled: false };
    expect(computeBackendSwapQuote({ direction: 'mnx_to_ton', amountIn: 10, settings: disabledSettings })).toMatchObject({ ok: false, error: 'SWAPS_DISABLED' });
    expect(computeFrontendSwapQuote({ direction: 'mnx_to_ton', amountIn: 10, settings: disabledSettings })).toMatchObject({ ok: false, error: 'SWAPS_DISABLED' });
    expect(computeBackendSwapQuote({ direction: 'ton_to_mnx', amountIn: 10, settings: disabledSettings })).toMatchObject({ ok: false, error: 'SWAPS_DISABLED' });
    expect(computeFrontendSwapQuote({ direction: 'ton_to_mnx', amountIn: 10, settings: disabledSettings })).toMatchObject({ ok: false, error: 'SWAPS_DISABLED' });

    const disabledMarketSettings = { ...scaledMarketSettings, swaps_enabled: false };
    expect(computeBackendSwapQuote({ direction: 'mnx_to_ton', amountIn: 10, settings: disabledMarketSettings, tonMarketPriceUsd: 2.0 })).toMatchObject({ ok: false, error: 'SWAPS_DISABLED' });
    expect(computeBackendSwapQuote({ direction: 'ton_to_mnx', amountIn: 10, settings: disabledMarketSettings, tonMarketPriceUsd: 2.0 })).toMatchObject({ ok: false, error: 'SWAPS_DISABLED' });
  });

  test('Backend Edge Functions, UI screens, and migration preserve ADMIN_SECRET auth, toggle persistence, paginated audit log, and balance safety', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const adminSwapSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-swap-action/index.ts'), 'utf8');
    expect(adminSwapSrc).toContain('isAdminAuthorized(req)');
    expect(adminSwapSrc).toContain("return response({ error: 'Unauthorized' }, 401);");
    expect(adminSwapSrc).toContain("body.action === 'toggle-swaps'");
    expect(adminSwapSrc).toContain("typeof body.swapsEnabled !== 'boolean'");
    expect(adminSwapSrc).toContain('updatedSettings.swaps_enabled !== body.swapsEnabled');
    expect(adminSwapSrc).toContain('validateSwapSettingsPayload');
    expect(adminSwapSrc).toContain("from('swap_settings_audit_log')");
    expect(isAdminSecretMatch(null, 'super-secret')).toBe(false);
    expect(isAdminSecretMatch('wrong-secret', 'super-secret')).toBe(false);
    expect(isAdminSecretMatch('super-secret', 'super-secret')).toBe(true);

    const rpcSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/rpc/index.ts'), 'utf8');
    expect(rpcSrc).toContain("rpc === 'swap_mnx_ton'");
    expect(rpcSrc).toContain('delete params.p_ton_market_price');
    expect(rpcSrc).toContain("from('swap_settings')");
    expect(rpcSrc).toContain('swapSettings.swaps_enabled === false');
    expect(rpcSrc).toContain("error: 'SWAPS_DISABLED'");
    expect(rpcSrc).toContain("(swapSettings.rate_mode ?? 'market') !== 'fixed'");
    expect(rpcSrc).toContain('p_ton_market_price: resolvedMarketPrice');

    const catalogSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/public-catalog/index.ts'), 'utf8');
    expect(catalogSrc).toContain("parsed.resource === 'swap_settings'");
    expect(adminSwapSrc).toContain('avx_reference_price_usd');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.swap_settings).not.toContain('updated_by');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.swap_settings).toContain('swaps_enabled');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.swap_settings).toContain('rate_mode');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.swap_settings).toContain('avx_reference_price_usd');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.swap_settings).toContain('fee_type');

    const adminReadSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'), 'utf8');
    expect(adminReadSrc).toContain("resource === 'swap-settings'");
    expect(adminReadSrc).toContain("resource === 'swap-settings-audit-log'");
    expect(adminReadSrc).toContain('avx_reference_price_usd');
    expect(adminReadSrc).toContain("url.searchParams.get('limit') ?? '5'");
    expect(adminReadSrc).toContain('.range(offset, offset + limit)');
    expect(adminReadSrc).toContain('hasMore: rows.length > limit');

    const adminApiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/adminApi.ts'), 'utf8');
    expect(adminApiSrc).toContain('export async function updateSwapsEnabled');
    expect(adminApiSrc).toContain("action: 'toggle-swaps'");
    expect(adminApiSrc).toContain('normalized.swaps_enabled !== swapsEnabled');
    expect(adminApiSrc).not.toContain('fetchSwapSettingsAuditLog');

    const swapScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/SwapScreen.tsx'), 'utf8');
    expect(swapScreenSrc).toContain('computeSwapPreview');
    expect(swapScreenSrc).toContain('computeMaxSwapInput');
    expect(swapScreenSrc).toContain('t.swap_disabled_notice');
    expect(swapScreenSrc).not.toContain('REQUIRED_SWAP_FEE');

    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminScreenSrc).toContain('title="Swap Settings"');
    expect(adminScreenSrc).toContain('handleToggleSwapsEnabled');
    expect(adminScreenSrc).toContain('updateSwapsEnabled');
    expect(adminScreenSrc).toContain('handleSaveSwapSettings');
    expect(adminScreenSrc).toContain('handleCancelSwapSettings');
    expect(adminScreenSrc).not.toContain('handleLoadMoreSwapAudit');
    expect(adminScreenSrc).not.toContain('fetchSwapSettingsAuditLog');
    expect(adminScreenSrc).not.toContain('Swap Settings Change History');
    expect(adminScreenSrc).toContain('AVX Reference Price (USD)');
    expect(adminScreenSrc).toContain('id="avx-reference-price-usd"');

    const migrationSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/migrations/20261207000000_configurable_swap_settings.sql'), 'utf8');
    expect(migrationSrc).toContain('swaps_enabled boolean NOT NULL DEFAULT true');
    expect(migrationSrc).toContain("rate_mode text NOT NULL DEFAULT 'market'");
    expect(migrationSrc).toContain("fee_type text NOT NULL DEFAULT 'fixed'");
    expect(migrationSrc).toContain('CREATE TABLE IF NOT EXISTS public.swap_settings_audit_log');
    expect(migrationSrc).toContain('FOR UPDATE');
    expect(migrationSrc).toContain('SWAPS_DISABLED');
    expect(migrationSrc).toContain('MINIMUM_AMOUNT');
    expect(migrationSrc).toContain('MAXIMUM_AMOUNT');
    expect(migrationSrc).toContain('REVOKE ALL ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) FROM PUBLIC, anon, authenticated');
    expect(migrationSrc).toContain('GRANT EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) TO service_role');

    const avxRefMigrationSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/migrations/20261208000000_add_avx_reference_price_usd.sql'), 'utf8');
    expect(avxRefMigrationSrc).toContain('avx_reference_price_usd numeric NOT NULL DEFAULT 1.00');
    expect(avxRefMigrationSrc).toContain('v_avx_ref_usd / p_ton_market_price');
    expect(avxRefMigrationSrc).toContain('p_ton_market_price / v_avx_ref_usd');
    expect(avxRefMigrationSrc).toContain('GRANT SELECT (');
    expect(avxRefMigrationSrc).toContain('avx_reference_price_usd,');
    expect(avxRefMigrationSrc).toContain('REVOKE ALL ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) FROM PUBLIC, anon, authenticated');
    expect(avxRefMigrationSrc).toContain('GRANT EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) TO service_role');

    expect(catalogSrc).toContain('Cache-Control');
    expect(swapScreenSrc).toContain('resolveHistoricalSwapRate');
    expect(swapScreenSrc).toContain('formatSwapTxRef');
    expect(swapScreenSrc).toContain('SWAP_HISTORY_PAGE_SIZE');
    expect(swapScreenSrc).toContain('if (!result.error)');
    expect(swapScreenSrc).toContain("window.addEventListener('focus', onResume)");
    expect(swapScreenSrc).toContain("window.addEventListener('pageshow', onResume)");
    expect(adminScreenSrc).not.toContain('getSwapSettingsAuditDiffs');
    expect(adminScreenSrc).toContain('Switch to Custom Fixed Rates');
    expect(adminScreenSrc).toContain('invalidateSwapSettingsCache');
  });

  test('Historical swap rate resolution and reference formatting work accurately without recalculating from current rates', () => {
    expect(formatSwapTxRef('550e8400-e29b-41d4-a716-446655440000')).toBe('#550E8400');

    // AVX -> TON stores 1 AVX = rate TON
    expect(
      resolveHistoricalSwapRate({
        direction: 'mnx_to_ton',
        amount_in: 10,
        amount_out: 11.56519,
        rate: 1.156519,
      }),
    ).toEqual({
      fromToken: 'AVX',
      toToken: 'TON',
      displayRate: 1.156519,
      label: '1 AVX = 1.156519 TON',
    });

    // Legacy / market-mode TON -> AVX stored rate as 1 AVX = rate TON (so amount_out ≈ amount_in / rate)
    expect(
      resolveHistoricalSwapRate({
        direction: 'ton_to_mnx',
        amount_in: 10,
        amount_out: 8.64664,
        rate: 1.156519,
      }),
    ).toEqual({
      fromToken: 'TON',
      toToken: 'AVX',
      displayRate: 0.864664,
      label: '1 TON = 0.864664 AVX',
    });

    // Fixed-mode TON -> AVX stores directional rate 1 TON = rate AVX (so amount_out ≈ amount_in * rate)
    expect(
      resolveHistoricalSwapRate({
        direction: 'ton_to_mnx',
        amount_in: 10,
        amount_out: 16,
        rate: 1.6,
      }),
    ).toEqual({
      fromToken: 'TON',
      toToken: 'AVX',
      displayRate: 1.6,
      label: '1 TON = 1.600000 AVX',
    });

    // USD price formatting helper
    expect(formatUsdPrice(1)).toBe('1.00');
    expect(formatUsdPrice(0.5)).toBe('0.50');
    expect(formatUsdPrice(0.125)).toBe('0.125');
  });

  test('Light-mode CSS overrides cover every amber, orange, and XEVION surface class while excluding legacy glass-card and bg-navy leftovers', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8');

    expect(css).toContain('html.light .text-amber-200');
    expect(css).toContain('html.light .xvn-desk-panel');
    expect(css).toContain('html.light .xvn-notice-banner');
    expect(css).toContain('html.light .bg-amber-400\\/15');
    expect(css).toContain('html.light .border-amber-500\\/30');
    expect(css).toContain('html.light .border-amber-400\\/50');
    expect(css).toContain('html.light .border-orange-400\\/30');
    expect(css).not.toContain('.glass-card');
    expect(css).not.toContain('.bg-navy-');
  });
});

describe('Multi-currency task rewards (AVX & TON) & duplicate-claim protection', () => {
  test('getTaskRewardCurrency normalizes AVX/TON and preserves AVX default for legacy tasks', () => {
    expect(getTaskRewardCurrency(undefined)).toBe('AVX');
    expect(getTaskRewardCurrency(null)).toBe('AVX');
    expect(getTaskRewardCurrency('')).toBe('AVX');
    expect(getTaskRewardCurrency('AVX')).toBe('AVX');
    expect(getTaskRewardCurrency('TON')).toBe('TON');
    expect(getTaskRewardCurrency(' ton ')).toBe('TON');
  });

  test('validateAdminTaskCreatePayload and validateAdminTaskUpdatePayload validate AVX and TON rewardCurrency', () => {
    const tonCreate = validateAdminTaskCreatePayload({
      title: 'TON Deposit Bonus Task',
      reward: 1.5,
      rewardCurrency: 'TON',
      icon: 'wallet',
      verificationType: 'first_deposit',
    });
    expect(tonCreate).toEqual({
      ok: true,
      record: {
        title: 'TON Deposit Bonus Task',
        description: null,
        reward: 1.5,
        reward_currency: 'TON',
        icon: 'wallet',
        is_active: true,
        sort_order: 100,
        verification_type: 'first_deposit',
        verification_requirement: 1,
        verification_channel_id: null,
        verification_channel_username: null,
        action_url: null,
      },
    });

    expect(
      validateAdminTaskCreatePayload({
        title: 'Legacy Default Task',
        reward: 2,
      }),
    ).toMatchObject({
      ok: true,
      record: {
        reward: 2,
        reward_currency: 'AVX',
      },
    });

    expect(
      validateAdminTaskCreatePayload({
        title: 'Invalid Currency Task',
        reward: 2,
        rewardCurrency: 'USDT',
      }),
    ).toEqual({ ok: false, error: 'Reward currency must be AVX or TON' });

    const existingTask = {
      title: 'Share AUREVIX',
      reward_currency: 'AVX',
      verification_type: null,
      verification_requirement: null,
      verification_channel_id: null,
      verification_channel_username: null,
      action_url: 'https://x.com/aurevix',
    };

    expect(
      validateAdminTaskUpdatePayload({ rewardCurrency: 'TON', reward: 0.75 }, existingTask),
    ).toEqual({
      ok: true,
      updates: { reward_currency: 'TON', reward: 0.75 },
      effectiveVerificationType: null,
      newChannelId: null,
    });

    expect(
      validateAdminTaskUpdatePayload({ rewardCurrency: 'AVX' }, { ...existingTask, reward_currency: 'TON' }),
    ).toEqual({
      ok: true,
      updates: { reward_currency: 'AVX' },
      effectiveVerificationType: null,
      newChannelId: null,
    });

    expect(validateAdminTaskUpdatePayload({ rewardCurrency: '' }, existingTask).ok).toBe(false);
    expect(validateAdminTaskUpdatePayload({ rewardCurrency: 'BTC' }, existingTask).ok).toBe(false);
    expect(validateAdminTaskUpdatePayload({ rewardCurrency: null }, existingTask).ok).toBe(false);
  });

  test('AVX and TON task claim simulation credits the exact balance and enforces duplicate-claim protection', () => {
    type SimProfile = {
      balance: number;
      withdrawable_balance: number;
      eligible_mnx: number;
      ton_balance: number;
      eligible_ton: number;
    };
    type SimTask = {
      id: string;
      title: string;
      reward: number;
      reward_currency?: 'AVX' | 'TON' | null;
      is_active: boolean;
    };
    type SimTx = { task_id: string; amount: number; token: 'AVX' | 'TON' };

    const profile: SimProfile = {
      balance: 10,
      withdrawable_balance: 10,
      eligible_mnx: 10,
      ton_balance: 2,
      eligible_ton: 1,
    };
    const completions = new Map<string, { reward: number; reward_currency: 'AVX' | 'TON' }>();
    const transactions: SimTx[] = [];

    function simulateCompleteTask(task: SimTask): { success?: true; reward?: number; reward_currency?: 'AVX' | 'TON'; error?: string } {
      if (!task.is_active) return { error: 'Task not found' };
      if (completions.has(task.id)) return { error: 'Already completed' };
      const currency = getTaskRewardCurrency(task.reward_currency);
      completions.set(task.id, { reward: task.reward, reward_currency: currency });
      if (currency === 'TON') {
        profile.ton_balance += task.reward;
        profile.eligible_ton += task.reward;
      } else {
        profile.balance += task.reward;
        profile.withdrawable_balance += task.reward;
        profile.eligible_mnx += task.reward;
      }
      transactions.push({ task_id: task.id, amount: task.reward, token: currency });
      return { success: true, reward: task.reward, reward_currency: currency };
    }

    // 1. Legacy task without reward_currency credits AVX only
    const legacyTask: SimTask = { id: 'task-legacy', title: 'Legacy Task', reward: 3, reward_currency: null, is_active: true };
    expect(simulateCompleteTask(legacyTask)).toEqual({ success: true, reward: 3, reward_currency: 'AVX' });
    expect(profile).toEqual({
      balance: 13,
      withdrawable_balance: 13,
      eligible_mnx: 13,
      ton_balance: 2,
      eligible_ton: 1,
    });

    // Duplicate claim on AVX task must be rejected without modifying balances
    expect(simulateCompleteTask(legacyTask)).toEqual({ error: 'Already completed' });
    expect(profile.balance).toBe(13);
    expect(profile.ton_balance).toBe(2);

    // 2. TON reward task credits TON balance & eligible_ton only, leaving AVX untouched
    const tonTask: SimTask = { id: 'task-ton', title: 'TON Task', reward: 0.75, reward_currency: 'TON', is_active: true };
    expect(simulateCompleteTask(tonTask)).toEqual({ success: true, reward: 0.75, reward_currency: 'TON' });
    expect(profile).toEqual({
      balance: 13,
      withdrawable_balance: 13,
      eligible_mnx: 13,
      ton_balance: 2.75,
      eligible_ton: 1.75,
    });

    // Duplicate claim on TON task must be rejected without modifying balances
    expect(simulateCompleteTask(tonTask)).toEqual({ error: 'Already completed' });
    expect(profile.ton_balance).toBe(2.75);
    expect(profile.eligible_ton).toBe(1.75);
    expect(profile.balance).toBe(13);
    expect(transactions).toEqual([
      { task_id: 'task-legacy', amount: 3, token: 'AVX' },
      { task_id: 'task-ton', amount: 0.75, token: 'TON' },
    ]);
  });

  test('migration 20261209000000, Edge Functions, and UI screens enforce AVX/TON task reward integrity', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
    const timestamps = migrationFiles.map((name) => name.split('_')[0]);
    expect(new Set(timestamps).size).toBe(timestamps.length);

    const migrationSql = fs.readFileSync(
      path.join(migrationsDir, '20261209000000_task_reward_currency_avx_ton.sql'),
      'utf8',
    );
    expect(migrationSql).toContain("ADD COLUMN IF NOT EXISTS reward_currency text NOT NULL DEFAULT 'AVX'");
    expect(migrationSql).toContain("CHECK (reward_currency IN ('AVX', 'TON'))");
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.snapshot_task_completion_reward()');
    expect(migrationSql).toContain('out_reward_currency text');
    expect(migrationSql).toContain("IF v_reward_currency = 'TON' THEN");
    expect(migrationSql).toContain('SET ton_balance = ton_balance + v_task.reward,');
    expect(migrationSql).toContain('eligible_ton = eligible_ton + v_task.reward');
    expect(migrationSql).toContain("VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title, 'TON')");
    expect(migrationSql).toContain('SET balance = balance + v_task.reward,');
    expect(migrationSql).toContain('withdrawable_balance = withdrawable_balance + v_task.reward,');
    expect(migrationSql).toContain('eligible_mnx = eligible_mnx + v_task.reward');
    expect(migrationSql).toContain("VALUES (p_profile_id, 'task', v_task.reward, 'completed', 'Task: ' || v_task.title, 'AVX')");
    expect(migrationSql).toContain("RETURN jsonb_build_object(\n    'success', true,\n    'reward', v_task.reward,\n    'reward_currency', v_reward_currency\n  );");
    expect(migrationSql).toContain('WHEN unique_violation THEN');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) TO service_role;');

    expect(PUBLIC_CATALOG_SELECT_FIELDS.tasks).toContain('reward_currency');

    const adminReadSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'), 'utf8');
    expect(adminReadSrc).toContain('reward, reward_currency, profile:profiles!profile_id(id, username, first_name, tg_id), task:tasks!task_id(title, reward, reward_currency, icon)');

    const verifyTaskSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/verify-task/index.ts'), 'utf8');
    expect(verifyTaskSrc).toContain('reward_currency: completeResult?.reward_currency');

    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminScreenSrc).toContain('Reward Currency');
    expect(adminScreenSrc).toContain('<option value="AVX">AVX</option>');
    expect(adminScreenSrc).toContain('<option value="TON">TON</option>');
    expect(adminScreenSrc).toContain('rewardCurrency: newRewardCurrency');
    expect(adminScreenSrc).toContain('updates.rewardCurrency = editRewardCurrency');

    const tasksScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/TasksScreen.tsx'), 'utf8');
    expect(tasksScreenSrc).toContain('getTaskRewardCurrency(matchedCompletion?.reward_currency ?? task.reward_currency)');
    expect(tasksScreenSrc).toContain('t.task_earned');

    const earningsScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/EarningsScreen.tsx'), 'utf8');
    expect(earningsScreenSrc).toContain("transaction.token === null || transaction.token === 'MNX' || transaction.token === 'AVX'");
    expect(earningsScreenSrc).toContain("{txCurrency ? ` ${txCurrency}` : ''}");

    const dashboardScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/DashboardScreen.tsx'), 'utf8');
    expect(dashboardScreenSrc).toContain("{txCurrency ? ` ${txCurrency}` : ''}");
  });
});

describe('Show Next Plan Upgrade Requirement withdrawal setting', () => {
  test('resolveNextUpgradePlan progressively resolves next plan across every tier and returns null at the highest tier', () => {
    const now = '2026-12-04T00:00:00.000Z';
    const plans = [
      { id: 'plan-whale', name: 'Whale', description: 'Whale', mining_rate: 10.416666667, price: 2500, daily_roi: 10, duration_days: 0, is_active: true, sort_order: 9, created_at: now },
      { id: 'plan-free', name: 'Free Plan', description: 'Free', mining_rate: 0.002083333, price: 0, daily_roi: 5, duration_days: 0, is_active: true, sort_order: 0, created_at: now },
      { id: 'plan-bronze', name: 'Bronze', description: 'Bronze', mining_rate: 0.040625, price: 15, daily_roi: 6.5, duration_days: 0, is_active: true, sort_order: 2, created_at: now },
      { id: 'plan-starter', name: 'Starter', description: 'Starter', mining_rate: 0.0125, price: 5, daily_roi: 6, duration_days: 0, is_active: true, sort_order: 1, created_at: now },
      { id: 'plan-silver', name: 'Silver', description: 'Silver', mining_rate: 0.0875, price: 30, daily_roi: 7, duration_days: 0, is_active: true, sort_order: 3, created_at: now },
      { id: 'plan-gold', name: 'Gold', description: 'Gold', mining_rate: 0.15625, price: 50, daily_roi: 7.5, duration_days: 0, is_active: true, sort_order: 4, created_at: now },
      { id: 'plan-platinum', name: 'Platinum', description: 'Platinum', mining_rate: 0.333333333, price: 100, daily_roi: 8, duration_days: 0, is_active: true, sort_order: 5, created_at: now },
      { id: 'plan-diamond', name: 'Diamond', description: 'Diamond', mining_rate: 0.885416667, price: 250, daily_roi: 8.5, duration_days: 0, is_active: true, sort_order: 6, created_at: now },
      { id: 'plan-emerald', name: 'Emerald', description: 'Emerald', mining_rate: 1.875, price: 500, daily_roi: 9, duration_days: 0, is_active: true, sort_order: 7, created_at: now },
      { id: 'plan-ruby', name: 'Ruby', description: 'Ruby', mining_rate: 3.958333333, price: 1000, daily_roi: 9.5, duration_days: 0, is_active: true, sort_order: 8, created_at: now },
    ];

    const ordered = sortPlansByHierarchy(plans);
    expect(ordered.map((p) => p.name)).toEqual([
      'Free Plan', 'Starter', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Emerald', 'Ruby', 'Whale',
    ]);

    // Unassigned profile plan_id (null) resolves to first paid tier
    expect(resolveNextUpgradePlan(plans, null).nextPlan?.name).toBe('Starter');

    // Progressive step-by-step upgrades for every non-highest tier
    for (let i = 0; i < ordered.length - 1; i += 1) {
      const resolved = resolveNextUpgradePlan(plans, ordered[i].id);
      expect(resolved.currentPlan?.id).toBe(ordered[i].id);
      expect(resolved.nextPlan?.id).toBe(ordered[i + 1].id);
    }

    // Highest plan returns null (no upgrade message)
    const highestResolved = resolveNextUpgradePlan(plans, 'plan-whale');
    expect(highestResolved.currentPlan?.name).toBe('Whale');
    expect(highestResolved.nextPlan).toBeNull();

    // Custom dynamically added higher tier becomes the next plan for Whale without code changes
    const withCustomTier = [
      ...plans,
      { id: 'plan-galaxy', name: 'Galaxy', description: 'Galaxy', mining_rate: 25, price: 5000, daily_roi: 11, duration_days: 0, is_active: true, sort_order: 10, created_at: now },
    ];
    expect(resolveNextUpgradePlan(withCustomTier, 'plan-whale').nextPlan?.name).toBe('Galaxy');
    expect(resolveNextUpgradePlan(withCustomTier, 'plan-galaxy').nextPlan).toBeNull();

    // Inactive higher plan is skipped; current highest active tier gets null
    const withInactiveWhale = plans.map((p) => (p.id === 'plan-whale' ? { ...p, is_active: false } : p));
    expect(resolveNextUpgradePlan(withInactiveWhale, 'plan-ruby').nextPlan).toBeNull();

    // Unknown non-null plan_id without fallback returns null (never guesses lower tier)
    expect(resolveNextUpgradePlan(plans, 'plan-missing').nextPlan).toBeNull();

    // Price formatting check
    expect(formatPlanPrice(5)).toBe('5');
    expect(formatPlanPrice(2500)).toBe('2,500');
  });

  test('backend evaluateWithdrawalPlanUpgradeRequirement enforces ON/OFF, every plan tier, dynamic tiers, and never blocks highest active plan', () => {
    const plans = [
      { id: 'plan-whale', name: 'Whale', price: 2500, sort_order: 9, mining_rate: 10.416666667, is_active: true },
      { id: 'plan-free', name: 'Free Plan', price: 0, sort_order: 0, mining_rate: 0.002083333, is_active: true },
      { id: 'plan-bronze', name: 'Bronze', price: 15, sort_order: 2, mining_rate: 0.040625, is_active: true },
      { id: 'plan-starter', name: 'Starter', price: 5, sort_order: 1, mining_rate: 0.0125, is_active: true },
      { id: 'plan-silver', name: 'Silver', price: 30, sort_order: 3, mining_rate: 0.0875, is_active: true },
      { id: 'plan-gold', name: 'Gold', price: 50, sort_order: 4, mining_rate: 0.15625, is_active: true },
      { id: 'plan-platinum', name: 'Platinum', price: 100, sort_order: 5, mining_rate: 0.333333333, is_active: true },
      { id: 'plan-diamond', name: 'Diamond', price: 250, sort_order: 6, mining_rate: 0.885416667, is_active: true },
      { id: 'plan-emerald', name: 'Emerald', price: 500, sort_order: 7, mining_rate: 1.875, is_active: true },
      { id: 'plan-ruby', name: 'Ruby', price: 1000, sort_order: 8, mining_rate: 3.958333333, is_active: true },
    ];

    const expectedLadder = [
      { id: null, currentName: 'Free Plan', nextName: 'Starter', nextPrice: 5 },
      { id: 'plan-free', currentName: 'Free Plan', nextName: 'Starter', nextPrice: 5 },
      { id: 'plan-starter', currentName: 'Starter', nextName: 'Bronze', nextPrice: 15 },
      { id: 'plan-bronze', currentName: 'Bronze', nextName: 'Silver', nextPrice: 30 },
      { id: 'plan-silver', currentName: 'Silver', nextName: 'Gold', nextPrice: 50 },
      { id: 'plan-gold', currentName: 'Gold', nextName: 'Platinum', nextPrice: 100 },
      { id: 'plan-platinum', currentName: 'Platinum', nextName: 'Diamond', nextPrice: 250 },
      { id: 'plan-diamond', currentName: 'Diamond', nextName: 'Emerald', nextPrice: 500 },
      { id: 'plan-emerald', currentName: 'Emerald', nextName: 'Ruby', nextPrice: 1000 },
      { id: 'plan-ruby', currentName: 'Ruby', nextName: 'Whale', nextPrice: 2500 },
    ];

    // Setting OFF preserves withdrawal behavior for every tier
    for (const tier of expectedLadder) {
      expect(evaluateWithdrawalPlanUpgradeRequirement(false, plans, tier.id).allowed).toBe(true);
    }
    expect(evaluateWithdrawalPlanUpgradeRequirement(false, plans, 'plan-whale').allowed).toBe(true);

    // Setting ON blocks every non-highest tier dynamically with exact current & next plan info
    for (const tier of expectedLadder) {
      const result = evaluateWithdrawalPlanUpgradeRequirement(true, plans, tier.id);
      expect(result.allowed).toBe(false);
      expect(result.currentPlan?.name).toBe(tier.currentName);
      expect(result.nextPlan?.name).toBe(tier.nextName);
      expect(result.nextPlan?.price).toBe(tier.nextPrice);
    }

    // Highest active plan (Whale) is NEVER blocked when setting is ON
    const highestResult = evaluateWithdrawalPlanUpgradeRequirement(true, plans, 'plan-whale');
    expect(highestResult.allowed).toBe(true);
    expect(highestResult.currentPlan?.name).toBe('Whale');
    expect(highestResult.nextPlan).toBeNull();

    // Inactive higher plan does not block current highest active plan (Ruby becomes highest active)
    const inactiveWhalePlans = plans.map((p) => (p.id === 'plan-whale' ? { ...p, is_active: false } : p));
    const rubyWhenWhaleInactive = evaluateWithdrawalPlanUpgradeRequirement(true, inactiveWhalePlans, 'plan-ruby');
    expect(rubyWhenWhaleInactive.allowed).toBe(true);
    expect(rubyWhenWhaleInactive.nextPlan).toBeNull();

    // New dynamic highest tier makes Whale require upgrade to the new tier, while new tier is unblocked
    const dynamicPlans = [
      ...plans,
      { id: 'plan-sovereign', name: 'Sovereign', price: 5000, sort_order: 10, mining_rate: 25, is_active: true },
    ];
    const whaleWithDynamic = evaluateWithdrawalPlanUpgradeRequirement(true, dynamicPlans, 'plan-whale');
    expect(whaleWithDynamic.allowed).toBe(false);
    expect(whaleWithDynamic.nextPlan?.name).toBe('Sovereign');
    expect(evaluateWithdrawalPlanUpgradeRequirement(true, dynamicPlans, 'plan-sovereign').allowed).toBe(true);

    // Missing/unknown plan_id fails closed on backend (requires upgrade to Starter)
    const missingPlanEval = evaluateWithdrawalPlanUpgradeRequirement(true, plans, 'non-existent-id');
    expect(missingPlanEval.allowed).toBe(false);
    expect(missingPlanEval.nextPlan?.name).toBe('Starter');
  });

  test('migration 20261210000000 & 20261211000000, Edge Functions, RPC lockdown, AdminScreen, i18n, and WithdrawScreen enforce backend & UI invariants', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
    const timestamps = migrationFiles.map((name) => name.split('_')[0]);
    expect(new Set(timestamps).size).toBe(timestamps.length);

    const migrationSql = fs.readFileSync(
      path.join(migrationsDir, '20261210000000_show_next_plan_upgrade_requirement.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS show_next_plan_upgrade_requirement boolean NOT NULL DEFAULT false');

    // Enforce migration checks inside public.request_withdrawal BEFORE insert/balance deduction, locked to service_role
    const enforceSql = fs.readFileSync(
      path.join(migrationsDir, '20261211000000_enforce_next_plan_upgrade_on_withdrawal.sql'),
      'utf8',
    );
    expect(enforceSql).toContain('CREATE OR REPLACE FUNCTION public.request_withdrawal');
    expect(enforceSql).toContain('COALESCE(ws.show_next_plan_upgrade_requirement, false)');
    expect(enforceSql).toContain('FREE_MEMBER_BLOCKED');
    expect(enforceSql).toContain("'error', 'NEXT_PLAN_UPGRADE_REQUIRED'");
    expect(enforceSql).toContain('REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC, anon, authenticated;');
    expect(enforceSql).toContain('GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;');

    const upgradeCheckIdx = enforceSql.indexOf('IF v_require_next_plan_upgrade IS TRUE THEN');
    const insertWithdrawalIdx = enforceSql.indexOf('INSERT INTO withdrawal_requests');
    const deductBalanceIdx = enforceSql.indexOf('UPDATE profiles');
    expect(upgradeCheckIdx).toBeGreaterThan(-1);
    expect(insertWithdrawalIdx).toBeGreaterThan(upgradeCheckIdx);
    expect(deductBalanceIdx).toBeGreaterThan(upgradeCheckIdx);

    // Public catalog & admin settings Edge Functions
    expect(PUBLIC_CATALOG_RESOURCES).toContain('withdrawal_settings');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.withdrawal_settings).toContain('show_next_plan_upgrade_requirement');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.withdrawal_settings).toContain('free_withdrawal_enabled');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.withdrawal_settings).not.toContain('updated_by');
    expect(parsePublicCatalogRequest({ initData: 'abc', resource: 'withdrawal_settings' }).ok).toBe(true);

    const publicCatalogSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/public-catalog/index.ts'), 'utf8');
    expect(publicCatalogSrc).toContain("parsed.resource === 'withdrawal_settings'");
    expect(publicCatalogSrc).toContain('show_next_plan_upgrade_requirement: false');
    expect(publicCatalogSrc).toContain('id, minimum_withdrawal_ton, free_withdrawal_enabled');

    const adminReadSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'), 'utf8');
    expect(adminReadSrc).toContain('show_next_plan_upgrade_requirement');

    const adminWithdrawalActionSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-withdrawal-action/index.ts'), 'utf8');
    expect(adminWithdrawalActionSrc).toContain("body.action === 'update-show-next-plan-upgrade-requirement'");
    expect(adminWithdrawalActionSrc).toContain('show_next_plan_upgrade_requirement: body.enabled');

    // Edge function withdrawal entry point & bypass protections
    const requestWithdrawalSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/request-withdrawal/index.ts'), 'utf8');
    expect(requestWithdrawalSrc).toContain('evaluateWithdrawalPlanUpgradeRequirement');
    expect(requestWithdrawalSrc).toContain("NEXT_PLAN_UPGRADE_REQUIRED: 'NEXT_PLAN_UPGRADE_REQUIRED'");
    expect(requestWithdrawalSrc).toContain("error: 'NEXT_PLAN_UPGRADE_REQUIRED'");
    expect(requestWithdrawalSrc).toContain('nextPlanUpgradeRequired');
    expect(requestWithdrawalSrc).toContain('currentPlanName');
    expect(requestWithdrawalSrc).toContain('nextPlanName');
    expect(requestWithdrawalSrc).toContain('nextPlanPrice');

    // Generic rpc Edge Function proxy must NOT expose request_withdrawal directly
    const rpcProxySrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/rpc/index.ts'), 'utf8');
    expect(rpcProxySrc).not.toContain('request_withdrawal');

    // Admin UI ordering & status copy:
    // 1. Free Withdrawal -> 2. Minimum Withdrawal -> 3. Task Completion Requirement -> 4. Task Upgrade Requirement -> 5. Plan Upgrade Requirement
    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    const freeIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Free Withdrawal</h3>');
    const minIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Minimum Withdrawal</h3>');
    const taskCompIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Task Completion Requirement</h3>');
    const taskUpgradeIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Task Upgrade Requirement</h3>');
    const upgradeIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Plan Upgrade Requirement</h3>');
    expect(freeIdx).toBeGreaterThan(-1);
    expect(minIdx).toBeGreaterThan(freeIdx);
    expect(taskCompIdx).toBeGreaterThan(minIdx);
    expect(taskUpgradeIdx).toBeGreaterThan(taskCompIdx);
    expect(upgradeIdx).toBeGreaterThan(taskUpgradeIdx);
    expect(adminScreenSrc).not.toContain('<h3 className="text-base font-semibold text-white">Show Next Plan Upgrade Requirement</h3>');

    // Frontend API + i18n message verification (including deposit + Ruby -> Whale example in en/ru/es)
    const apiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/api.ts'), 'utf8');
    expect(apiSrc).toContain("'NEXT_PLAN_UPGRADE_REQUIRED'");
    expect(apiSrc).toContain('depositRequired');
    expect(apiSrc).toContain('nextPlanUpgradeRequired');
    expect(apiSrc).toContain('currentPlanName');
    expect(apiSrc).toContain('nextPlanName');
    expect(apiSrc).toContain('nextPlanPrice');

    expect(translations.en.deposit_required_withdraw).toBe('Deposit required to unlock withdrawals. Make your first deposit to withdraw TON.');
    expect(translations.en.next_plan_upgrade_title).toBe('Plan Upgrade Required');
    expect(translations.en.next_plan_upgrade_title).not.toBe('Next Plan Upgrade Required');
    const renderedRuby = translations.en.next_plan_upgrade_desc
      .replace('{currentPlan}', 'Ruby')
      .replace('{nextPlan}', 'Whale')
      .replace('{price}', formatPlanPrice(2500));
    expect(renderedRuby).toBe('Your current plan is Ruby. Upgrade to Whale (2,500 TON) to unlock withdrawals.');
    expect(translations.ru.deposit_required_withdraw.length).toBeGreaterThan(10);
    expect(translations.ru.next_plan_upgrade_desc).toContain('{currentPlan}');
    expect(translations.ru.next_plan_upgrade_desc).toContain('{nextPlan}');
    expect(translations.ru.next_plan_upgrade_desc).toContain('{price}');
    expect(translations.es.deposit_required_withdraw.length).toBeGreaterThan(10);
    expect(translations.es.next_plan_upgrade_desc).toContain('{currentPlan}');
    expect(translations.es.next_plan_upgrade_desc).toContain('{nextPlan}');
    expect(translations.es.next_plan_upgrade_desc).toContain('{price}');

    // WithdrawScreen UI renders AT MOST ONE warning at a time using identical red AlertCircle styling (no AlertTriangle or amber cards)
    const withdrawScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/WithdrawScreen.tsx'), 'utf8');
    expect(withdrawScreenSrc).toContain('resolveNextUpgradePlan');
    expect(withdrawScreenSrc).toContain('resolvePrimaryWithdrawalWarning');
    expect(withdrawScreenSrc).toContain('showMinimumWarning');
    expect(withdrawScreenSrc).toContain('showDepositWarning');
    expect(withdrawScreenSrc).toContain('showNextPlanUpgradeNotice');
    expect(withdrawScreenSrc).toContain("result.error === 'NEXT_PLAN_UPGRADE_REQUIRED'");
    expect(withdrawScreenSrc).toContain("result.error === 'FREE_MEMBER_BLOCKED'");
    expect(withdrawScreenSrc).toContain('disabled={submitting || hasBlockingWarning}');
    expect(withdrawScreenSrc).not.toContain('AlertTriangle');
    expect(withdrawScreenSrc).not.toContain('bg-amber-500/10');
    expect(withdrawScreenSrc).not.toContain('border-amber-500/25');
    expect(withdrawScreenSrc).not.toContain('text-amber-200');
    expect(withdrawScreenSrc).not.toContain('text-amber-300');

    const activeWarningIdx = withdrawScreenSrc.indexOf('const activeWarning = error ? (');
    const activeWarningEndIdx = withdrawScreenSrc.indexOf(') : null;', activeWarningIdx);
    expect(activeWarningIdx).toBeGreaterThan(-1);
    expect(activeWarningEndIdx).toBeGreaterThan(activeWarningIdx);

    const warningBlock = withdrawScreenSrc.slice(activeWarningIdx, activeWarningEndIdx + 10);
    const cardClassMatches = warningBlock.match(/flex items-start gap-2 mb-3 text-red-400 bg-red-500\/10 border border-red-500\/20 rounded-xl p-3/g) ?? [];
    const iconMatches = warningBlock.match(/<AlertCircle size=\{15\} className="flex-shrink-0 mt-0\.5" \/>/g) ?? [];
    expect(cardClassMatches.length).toBe(6);
    expect(iconMatches.length).toBe(6);

    // Mutually exclusive ternary chain renders only one activeWarning in form and confirm screens
    expect(withdrawScreenSrc.match(/\{activeWarning\}/g)?.length ?? 0).toBe(2);

    const dashboardScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/DashboardScreen.tsx'), 'utf8');
    expect(dashboardScreenSrc).not.toContain('show_next_plan_upgrade_requirement');
    expect(dashboardScreenSrc).not.toContain('next_plan_upgrade');
  });

  test('resolvePrimaryWithdrawalWarning enforces strict single-warning priority across all setting & plan combinations', () => {
    // Priority 1: Amount below minimum ALWAYS wins and hides deposit + next-plan warnings
    expect(resolvePrimaryWithdrawalWarning({
      amount: 3.6412,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
    })).toBe('minimum_withdrawal');

    expect(resolvePrimaryWithdrawalWarning({
      amount: 4.99,
      minWithdrawal: 5,
      freeWithdrawalEnabled: true,
      freeWithdrawalOverride: null,
      verifiedDeposit: true,
      totalDeposited: 100,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
    })).toBe('minimum_withdrawal');

    expect(resolvePrimaryWithdrawalWarning({
      amount: 0,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: false,
      hasNextPlan: false,
    })).toBe('minimum_withdrawal');

    // Priority 2: Amount meets minimum, Free Withdrawal OFF, deposit missing -> ONLY deposit_required (hides next_plan_upgrade)
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
    })).toBe('deposit_required');

    expect(resolvePrimaryWithdrawalWarning({
      amount: 10,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: false,
      hasNextPlan: false,
    })).toBe('deposit_required');

    // Priority 2 on highest active plan (Whale) when Free Withdrawal is OFF & deposit missing -> ONLY deposit_required
    expect(resolvePrimaryWithdrawalWarning({
      amount: 10,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: false,
    })).toBe('deposit_required');

    // Priority 3: Amount meets minimum, deposit completed, Free Withdrawal OFF, Next Plan Upgrade ON, non-highest plan -> ONLY next_plan_upgrade
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: true,
      totalDeposited: 1000,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
    })).toBe('next_plan_upgrade');

    // Deposit completed, Free Withdrawal OFF, Next Plan Upgrade OFF -> no warning
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: true,
      totalDeposited: 1000,
      showNextPlanUpgradeRequirement: false,
      hasNextPlan: true,
    })).toBeNull();

    // Highest active plan with deposit completed & Next Plan Upgrade ON -> no warning
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: true,
      totalDeposited: 2500,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: false,
    })).toBeNull();

    // Free Withdrawal ON + Next Plan Upgrade ON + below highest plan -> ONLY next_plan_upgrade
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: true,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
    })).toBe('next_plan_upgrade');

    // Free Withdrawal ON + Next Plan Upgrade OFF -> no warning
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: true,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: false,
      hasNextPlan: true,
    })).toBeNull();

    // Free Withdrawal ON + Highest active plan + Next Plan Upgrade ON -> no warning
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: true,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: false,
    })).toBeNull();

    // Per-user freeWithdrawalOverride = false forces deposit_required (Priority 2) over next_plan_upgrade (Priority 3)
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: true,
      freeWithdrawalOverride: false,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
    })).toBe('deposit_required');

    // Per-user freeWithdrawalOverride = true satisfies deposit check and falls through to next_plan_upgrade when ON
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: true,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
    })).toBe('next_plan_upgrade');
  });
});

describe('Mining Plan Activated notification message', () => {
  test('migration 20261212000000 and NotificationsScreen remove quotes around plan names and unify wording', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
    const timestamps = migrationFiles.map((name) => name.split('_')[0]);
    expect(new Set(timestamps).size).toBe(timestamps.length);

    const migrationSql = fs.readFileSync(
      path.join(migrationsDir, '20261212000000_update_mining_plan_activated_notification_message.sql'),
      'utf8',
    );
    expect(migrationSql).toContain("'Your ' || v_plan.name || ' mining plan is active and mining has started.'");
    expect(migrationSql).toContain("'Your ' || v_plan_name || ' mining plan is active and mining has started.'");
    expect(migrationSql).not.toContain("'Your \"' || v_plan.name");
    expect(migrationSql).not.toContain("'Your \"' || v_plan_name");
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.purchase_plan(uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.purchase_plan(uuid, uuid, bigint) TO service_role;');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) TO service_role;');
    expect(migrationSql).toContain('UPDATE public.notifications');

    const notificationsScreenSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/screens/NotificationsScreen.tsx'),
      'utf8',
    );
    expect(notificationsScreenSrc).toContain('cleanNotificationMessage(notification.title, notification.message)');
    expect(notificationsScreenSrc).toContain('`Your ${planName} mining plan is active and mining has started.`');
  });
});

describe('Admin Mining Plans editing controls, validation & preservation', () => {
  test('validateAdminPlanUpdatePayload validates all 6 editable fields and converts AVX/day to hourly mining_rate', () => {
    const valid = validateAdminPlanUpdatePayload({
      isActive: false,
      name: '  Super Gold  ',
      icon: 'flame',
      price: '75.5',
      dailyMiningRate: 12,
      dailyRoi: 8.25,
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.updates.is_active).toBe(false);
      expect(valid.updates.name).toBe('Super Gold');
      expect(valid.updates.icon).toBe('flame');
      expect(valid.updates.price).toBe(75.5);
      expect(valid.updates.mining_rate).toBe(0.5);
      expect(valid.updates.daily_roi).toBe(8.25);
    }

    // Toggle-only update works cleanly
    const toggleOnly = validateAdminPlanUpdatePayload({ isActive: true });
    expect(toggleOnly.ok).toBe(true);
    if (toggleOnly.ok) {
      expect(toggleOnly.updates).toEqual({ is_active: true });
    }

    // Daily <-> hourly conversion preserves all existing schedule tiers cleanly
    const tierPairs: Array<[number, number]> = [
      [0.05, 0.002083333],
      [0.3, 0.0125],
      [0.975, 0.040625],
      [2.1, 0.0875],
      [3.75, 0.15625],
      [8, 0.333333333],
      [21.25, 0.885416667],
      [45, 1.875],
      [95, 3.958333333],
      [250, 10.416666667],
    ];
    for (const [daily, hourly] of tierPairs) {
      expect(dailyMiningRateToHourly(daily)).toBe(hourly);
      expect(hourlyMiningRateToDaily(hourly)).toBe(daily);
      expect(dailyRateToHourly(daily)).toBe(hourly);
      expect(hourlyRateToDaily(hourly)).toBe(daily);
    }

    // Invalid payloads are rejected
    expect(validateAdminPlanUpdatePayload({}).ok).toBe(false);
    expect(validateAdminPlanUpdatePayload({ isActive: 'yes' }).ok).toBe(false);
    expect(validateAdminPlanUpdatePayload({ name: '   ' }).ok).toBe(false);
    expect(validateAdminPlanUpdatePayload({ name: 'x'.repeat(61) }).ok).toBe(false);
    expect(validateAdminPlanUpdatePayload({ icon: 'evil-icon' }).ok).toBe(false);
    expect(validateAdminPlanUpdatePayload({ price: -1 }).ok).toBe(false);
    expect(validateAdminPlanUpdatePayload({ dailyMiningRate: -0.5 }).ok).toBe(false);
    expect(validateAdminPlanUpdatePayload({ dailyRoi: 1001 }).ok).toBe(false);
  });

  test('PLAN_ICON_OPTIONS aligns with backend allowlist and preserves EN/RU/ES plan names & upgrade rules', () => {
    expect(PLAN_ICON_OPTIONS.map((o) => o.id)).toEqual([...PLAN_ICON_ALLOWLIST]);
    expect(resolvePlanIconId('flame', 'Gold')).toBe('flame');
    expect(resolvePlanIconId(null, 'Gold')).toBe('crown');
    expect(resolvePlanIconId('unknown', 'Starter')).toBe('rocket');
    expect(resolvePlanIconId(null, 'Custom Tier')).toBe('pickaxe');
    expect(getPlanCardColors('Custom Tier')).toEqual(getPlanCardColors('Free Plan'));

    expect(getPlanName('Free Plan', 'en')).toBe('Free Plan');
    expect(getPlanName('Free Plan', 'ru')).toBe('Бесплатный тариф');
    expect(getPlanName('Free Plan', 'es')).toBe('Plan Gratis');
    expect(getPlanName('Renamed Gold', 'en')).toBe('Renamed Gold');
    expect(getPlanName('Renamed Gold', 'ru')).toBe('Renamed Gold');
    expect(getPlanName('Renamed Gold', 'es')).toBe('Renamed Gold');

    const now = new Date().toISOString();
    const plans = [
      { id: 'p-free', name: 'Free Plan', description: '', icon: 'pickaxe', mining_rate: 0.002083333, price: 0, daily_roi: 5, duration_days: 0, is_active: true, sort_order: 0, created_at: now },
      { id: 'p-starter', name: 'Starter', description: '', icon: 'rocket', mining_rate: 0.0125, price: 5, daily_roi: 6, duration_days: 0, is_active: false, sort_order: 1, created_at: now },
      { id: 'p-bronze', name: 'Bronze', description: '', icon: 'award', mining_rate: 0.040625, price: 15, daily_roi: 6.5, duration_days: 0, is_active: true, sort_order: 2, created_at: now },
    ];
    const activeSorted = sortPlansByHierarchy(plans);
    expect(activeSorted.map((p) => p.id)).toEqual(['p-free', 'p-bronze']);

    // Existing holder of disabled Starter plan still resolves currentPlan via fallback and upgrades only to Bronze
    const resolved = resolveNextUpgradePlan(activeSorted, 'p-starter', plans[1]);
    expect(resolved.currentPlan?.id).toBe('p-starter');
    expect(resolved.nextPlan?.id).toBe('p-bronze');
  });

  test('migration 20261213000000, Edge Functions, and UI screens enforce plan editing security and preservation', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    expect(PUBLIC_CATALOG_SELECT_FIELDS.investment_plans).toContain('icon');

    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261213000000_admin_mining_plan_icon_and_preservation.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS icon text');
    expect(migrationSql).toContain('SELECT * INTO v_plan FROM public.investment_plans WHERE id = v_profile.plan_id;');
    expect(migrationSql).not.toContain('WHERE id = v_profile.plan_id AND is_active = true');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.accrue_mining_earnings(uuid) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.accrue_mining_earnings(uuid) TO service_role;');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.claim_mining(uuid, bigint) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.claim_mining(uuid, bigint) TO service_role;');

    const adminPlanFn = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-plan-action/index.ts'),
      'utf8',
    );
    expect(adminPlanFn).toContain('isAdminAuthorized(req)');
    expect(adminPlanFn).toContain('isUuid(body.planId)');
    expect(adminPlanFn).toContain('validateAdminPlanUpdatePayload(body)');
    expect(adminPlanFn).not.toContain('.insert(');

    const configToml = fs.readFileSync(path.join(process.cwd(), 'supabase/config.toml'), 'utf8');
    expect(configToml).toContain('[functions.admin-plan-action]');

    const publicCatalogSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/public-catalog/index.ts'),
      'utf8',
    );
    expect(publicCatalogSrc).toContain("parsed.resource === 'investment_plans'");

    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminScreenSrc).toContain('<SectionHeader title="Mining Plans" />');
    expect(adminScreenSrc).not.toContain('Investment Plans');
    expect(adminScreenSrc).toContain('Edit Mining Plan');
    expect(adminScreenSrc).toContain('Daily Mining Rate (AVX/day)');
    expect(adminScreenSrc).toContain('updateAdminPlan');

    const miningScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/MiningScreen.tsx'), 'utf8');
    expect(miningScreenSrc).toContain('resolvePlanIcon(plan.icon, plan.name, plan.sort_order)');
    expect(miningScreenSrc).toContain('fetchInvestmentPlansResult(true)');
    expect(miningScreenSrc).toContain('fetchInvestmentPlanById(profilePlanId, true)');
  });
});

describe('Admin Mining Plan Rate & ROI Propagation to Existing Holders', () => {
  test('miningClaimRate and miningClaimProfilePatch extract authoritative live rate and balances safely', () => {
    expect(miningClaimRate(null)).toBeNull();
    expect(miningClaimRate(undefined)).toBeNull();
    expect(miningClaimRate({ success: false, rate: 0.5 })).toBeNull();
    expect(miningClaimRate({ success: true, error: 'Profile not found', rate: 0.5 })).toBeNull();
    expect(miningClaimRate({ success: true, rate: -0.1 })).toBeNull();
    expect(miningClaimRate({ success: true, rate: Number.NaN })).toBeNull();
    expect(miningClaimRate({ success: true, rate: 0 })).toBe(0);
    expect(miningClaimRate({ success: true, rate: 0.5 })).toBe(0.5);

    const patch = miningClaimProfilePatch({
      success: true,
      earned: 1.25,
      rate: 0.5,
      balance: 21.25,
      total_mined: 11.25,
      withdrawable_balance: 15.25,
      eligible_mnx: 11.25,
      last_mine_at: '2026-12-04T12:00:00.000Z',
    });
    expect(patch).toEqual({
      balance: 21.25,
      total_mined: 11.25,
      withdrawable_balance: 15.25,
      eligible_mnx: 11.25,
      last_mine_at: '2026-12-04T12:00:00.000Z',
    });
  });

  test('rate edit settles existing holder accrued earnings at old rate, applies new rate only to edited plan holders, and prevents reset or double-credit', () => {
    type SimPlan = {
      id: string;
      name: string;
      mining_rate: number;
      daily_roi: number;
      price: number;
      sort_order: number;
      is_active: boolean;
    };
    type SimProfile = {
      id: string;
      plan_id: string | null;
      wallet_address: string | null;
      balance: number;
      total_mined: number;
      withdrawable_balance: number;
      eligible_mnx: number;
      last_mine_at_ms: number | null;
    };
    type SimUserPlan = {
      id: string;
      profile_id: string;
      plan_id: string;
      amount_paid: number;
      mining_rate: number;
      is_active: boolean;
    };

    const plans = new Map<string, SimPlan>([
      ['plan-free', { id: 'plan-free', name: 'Free Plan', mining_rate: 0.002, daily_roi: 5, price: 0, sort_order: 0, is_active: true }],
      ['plan-bronze', { id: 'plan-bronze', name: 'Bronze', mining_rate: 0.04, daily_roi: 6.5, price: 15, sort_order: 2, is_active: true }],
      ['plan-gold', { id: 'plan-gold', name: 'Gold', mining_rate: 0.15, daily_roi: 7.5, price: 50, sort_order: 4, is_active: true }],
    ]);

    const t0 = 1_700_000_000_000;
    const profiles = new Map<string, SimProfile>([
      // User A holds Gold with connected wallet & existing mining history/balance
      ['user-gold', { id: 'user-gold', plan_id: 'plan-gold', wallet_address: '0:aaa', balance: 10, total_mined: 4, withdrawable_balance: 6, eligible_mnx: 4, last_mine_at_ms: t0 }],
      // User B holds Bronze (different plan — must NOT be modified)
      ['user-bronze', { id: 'user-bronze', plan_id: 'plan-bronze', wallet_address: '0:bbb', balance: 5, total_mined: 2, withdrawable_balance: 3, eligible_mnx: 2, last_mine_at_ms: t0 }],
      // User C holds Gold without a connected wallet (cannot accrue yet, history untouched, active user_plan rate updates)
      ['user-gold-no-wallet', { id: 'user-gold-no-wallet', plan_id: 'plan-gold', wallet_address: null, balance: 2, total_mined: 1, withdrawable_balance: 1, eligible_mnx: 1, last_mine_at_ms: null }],
    ]);

    const userPlans: SimUserPlan[] = [
      // Historical plan entry from when User A previously held Bronze before upgrading
      { id: 'up-a-old', profile_id: 'user-gold', plan_id: 'plan-bronze', amount_paid: 15, mining_rate: 0.04, is_active: true },
      // Current Gold plan entry for User A
      { id: 'up-a-curr', profile_id: 'user-gold', plan_id: 'plan-gold', amount_paid: 50, mining_rate: 0.15, is_active: true },
      // Current Bronze plan entry for User B
      { id: 'up-b-curr', profile_id: 'user-bronze', plan_id: 'plan-bronze', amount_paid: 15, mining_rate: 0.04, is_active: true },
      // Current Gold plan entry for User C
      { id: 'up-c-curr', profile_id: 'user-gold-no-wallet', plan_id: 'plan-gold', amount_paid: 50, mining_rate: 0.15, is_active: true },
    ];

    const accrueMiningEarnings = (profileId: string, nowMs: number): number => {
      const prof = profiles.get(profileId);
      if (!prof || !prof.wallet_address) return 0;
      if (prof.last_mine_at_ms === null) {
        prof.last_mine_at_ms = nowMs;
        return 0;
      }
      const hours = Math.min(Math.max((nowMs - prof.last_mine_at_ms) / 3_600_000, 0), 168);
      const plan = (prof.plan_id ? plans.get(prof.plan_id) : undefined)
        ?? Array.from(plans.values()).find((p) => p.sort_order === 0);
      const earned = (plan?.mining_rate ?? 0) * hours;
      prof.balance += earned;
      prof.total_mined += earned;
      prof.withdrawable_balance += earned;
      prof.eligible_mnx += earned;
      prof.last_mine_at_ms = nowMs;
      return earned;
    };

    const claimMiningSim = (profileId: string, nowMs: number) => {
      const earned = accrueMiningEarnings(profileId, nowMs);
      const prof = profiles.get(profileId)!;
      const plan = (prof.plan_id ? plans.get(prof.plan_id) : undefined)
        ?? Array.from(plans.values()).find((p) => p.sort_order === 0);
      return {
        success: true,
        earned,
        rate: plan?.mining_rate ?? 0,
        balance: prof.balance,
        total_mined: prof.total_mined,
      };
    };

    const adminUpdateMiningPlanSim = (
      planId: string,
      updates: Partial<Pick<SimPlan, 'mining_rate' | 'daily_roi'>>,
      nowMs: number,
    ) => {
      const plan = plans.get(planId)!;
      const rateChanged = updates.mining_rate !== undefined && updates.mining_rate !== plan.mining_rate;
      if (rateChanged) {
        for (const prof of profiles.values()) {
          const matchesPlan = prof.plan_id === planId || (prof.plan_id === null && plan.sort_order === 0);
          if (matchesPlan && prof.wallet_address) {
            accrueMiningEarnings(prof.id, nowMs);
          }
        }
      }
      if (updates.mining_rate !== undefined) plan.mining_rate = updates.mining_rate;
      if (updates.daily_roi !== undefined) plan.daily_roi = updates.daily_roi;
      if (rateChanged) {
        for (const up of userPlans) {
          const holder = profiles.get(up.profile_id);
          if (holder?.plan_id === planId && up.plan_id === planId && up.is_active) {
            up.mining_rate = plan.mining_rate;
          }
        }
      }
    };

    // 3 hours pass at the original Gold rate (0.15 AVX/hr), then Admin updates Gold to 0.50 AVX/hr (12 AVX/day) & 9.0% ROI
    const tEdit = t0 + 3 * 3_600_000;
    adminUpdateMiningPlanSim('plan-gold', { mining_rate: 0.5, daily_roi: 9.0 }, tEdit);

    // User A's prior 3h accrued cleanly at 0.15/hr = +0.45 AVX (preserving initial balance 10 -> 10.45 and total_mined 4 -> 4.45)
    const goldUserAfterEdit = profiles.get('user-gold')!;
    expect(goldUserAfterEdit.balance).toBeCloseTo(10.45, 9);
    expect(goldUserAfterEdit.total_mined).toBeCloseTo(4.45, 9);
    expect(goldUserAfterEdit.last_mine_at_ms).toBe(tEdit);

    // User B (Bronze) was NOT settled or touched by Gold edit
    const bronzeUserAfterEdit = profiles.get('user-bronze')!;
    expect(bronzeUserAfterEdit.balance).toBe(5);
    expect(bronzeUserAfterEdit.total_mined).toBe(2);
    expect(bronzeUserAfterEdit.last_mine_at_ms).toBe(t0);

    // User C (no wallet) preserved prior balances/timestamp, while active Gold user_plans entry synced to 0.50
    const noWalletUser = profiles.get('user-gold-no-wallet')!;
    expect(noWalletUser.balance).toBe(2);
    expect(noWalletUser.last_mine_at_ms).toBeNull();
    expect(userPlans.find((u) => u.id === 'up-a-curr')?.mining_rate).toBe(0.5);
    expect(userPlans.find((u) => u.id === 'up-c-curr')?.mining_rate).toBe(0.5);
    // Historical Bronze row on User A & User B's Bronze row keep 0.04 and original amount_paid
    expect(userPlans.find((u) => u.id === 'up-a-old')?.mining_rate).toBe(0.04);
    expect(userPlans.find((u) => u.id === 'up-a-curr')?.amount_paid).toBe(50);
    expect(userPlans.find((u) => u.id === 'up-b-curr')?.mining_rate).toBe(0.04);

    // 2 more hours pass after edit; User A & User B claim
    const tClaim = tEdit + 2 * 3_600_000;
    const goldClaim = claimMiningSim('user-gold', tClaim);
    expect(goldClaim.rate).toBe(0.5);
    expect(goldClaim.earned).toBeCloseTo(1.0, 9);
    expect(goldClaim.balance).toBeCloseTo(11.45, 9);
    expect(goldClaim.total_mined).toBeCloseTo(5.45, 9);

    // Immediate duplicate claim at the same timestamp yields 0 earned (no double credit)
    const duplicateGoldClaim = claimMiningSim('user-gold', tClaim);
    expect(duplicateGoldClaim.earned).toBe(0);
    expect(duplicateGoldClaim.balance).toBeCloseTo(11.45, 9);

    // User B (Bronze) accrued all 5 hours at unchanged Bronze rate (0.04/hr * 5 = 0.20 AVX)
    const bronzeClaim = claimMiningSim('user-bronze', tClaim);
    expect(bronzeClaim.rate).toBe(0.04);
    expect(bronzeClaim.earned).toBeCloseTo(0.2, 9);
    expect(bronzeClaim.balance).toBeCloseTo(5.2, 9);
  });

  test('migration 20261214000000, admin-plan-action, and live UI hooks propagate updated rates securely', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
    const timestamps = migrationFiles.map((name) => name.split('_')[0]);
    expect(new Set(timestamps).size).toBe(timestamps.length);

    const migrationSql = fs.readFileSync(
      path.join(migrationsDir, '20261214000000_propagate_mining_plan_rate_to_existing_holders.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.admin_update_mining_plan(');
    expect(migrationSql).toContain('SECURITY DEFINER');
    expect(migrationSql).toContain("SET search_path TO 'public'");
    expect(migrationSql).toContain('PERFORM public.accrue_mining_earnings(v_holder.id);');
    expect(migrationSql.indexOf('PERFORM public.accrue_mining_earnings(v_holder.id);')).toBeLessThan(
      migrationSql.indexOf('UPDATE public.investment_plans'),
    );
    expect(migrationSql).toContain('AND p.plan_id = p_plan_id');
    expect(migrationSql).toContain('AND up.plan_id = p_plan_id');
    expect(migrationSql).toContain('AND up.is_active = true;');
    expect(migrationSql).toContain(
      'REVOKE ALL ON FUNCTION public.admin_update_mining_plan(uuid, boolean, text, text, numeric, numeric, numeric) FROM PUBLIC, anon, authenticated;',
    );
    expect(migrationSql).toContain(
      'GRANT EXECUTE ON FUNCTION public.admin_update_mining_plan(uuid, boolean, text, text, numeric, numeric, numeric) TO service_role;',
    );

    const adminPlanFn = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-plan-action/index.ts'),
      'utf8',
    );
    expect(adminPlanFn).toContain("supabase.rpc('admin_update_mining_plan'");
    expect(adminPlanFn).toContain('isAdminAuthorized(req)');
    expect(adminPlanFn).toContain('validateAdminPlanUpdatePayload(body)');

    const useProfileSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useProfile.tsx'), 'utf8');
    expect(useProfileSrc).toContain('syncMiningRate');
    expect(useProfileSrc).toContain('miningClaimRate');

    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('syncMiningRate');
    expect(appSrc).toContain('miningClaimRate(result)');
    expect(appSrc).toContain('<MiningScreen isActive={screen === \'mining\'} />');

    const miningScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/MiningScreen.tsx'), 'utf8');
    expect(miningScreenSrc).toContain('syncMiningRate');
    expect(miningScreenSrc).toContain('isActive');

    const depositScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/DepositScreen.tsx'), 'utf8');
    expect(depositScreenSrc).toContain('syncMiningRate');

    const dashboardScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/DashboardScreen.tsx'), 'utf8');
    expect(dashboardScreenSrc).toContain('syncMiningRate');

    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminScreenSrc).toContain('fetchAdminUserPlans()');
  });
});

describe('Mining plan icon restoration and preservation', () => {
  test('resolvePlanIconId restores original icons for every tier and falls back cleanly by sortOrder', () => {
    const expectedByTier: Array<[string, number, string]> = [
      ['Free Plan', 0, 'pickaxe'],
      ['Starter', 1, 'rocket'],
      ['Bronze', 2, 'award'],
      ['Silver', 3, 'star'],
      ['Gold', 4, 'crown'],
      ['Platinum', 5, 'sparkles'],
      ['Diamond', 6, 'diamond'],
      ['Emerald', 7, 'gem'],
      ['Ruby', 8, 'gem'],
      ['Whale', 9, 'crown'],
    ];
    for (const [name, sortOrder, expectedIcon] of expectedByTier) {
      expect(resolvePlanIconId(null, name, sortOrder)).toBe(expectedIcon);
      expect(resolvePlanIconId('', name, sortOrder)).toBe(expectedIcon);
      expect(resolvePlanIconId(null, `Renamed ${name}`, sortOrder)).toBe(expectedIcon);
    }
    // Explicit Admin choice is always honored consistently
    expect(resolvePlanIconId('flame', 'Diamond', 6)).toBe('flame');
    expect(resolvePlanIconId('pickaxe', 'Gold', 4)).toBe('pickaxe');
  });

  test('migration 20261215000000 drops DEFAULT pickaxe and restores original tier icons while AdminScreen only submits changed icons', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationSql = fs.readFileSync(
      path.join(migrationsDir, '20261215000000_restore_original_mining_plan_icons.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('ALTER COLUMN icon DROP DEFAULT');
    expect(migrationSql).toContain("WHEN name = 'Starter' OR sort_order = 1 THEN 'rocket'");
    expect(migrationSql).toContain("WHEN name = 'Bronze' OR sort_order = 2 THEN 'award'");
    expect(migrationSql).toContain("WHEN name = 'Silver' OR sort_order = 3 THEN 'star'");
    expect(migrationSql).toContain("WHEN name = 'Gold' OR sort_order = 4 THEN 'crown'");
    expect(migrationSql).toContain("WHEN name = 'Platinum' OR sort_order = 5 THEN 'sparkles'");
    expect(migrationSql).toContain("WHEN name = 'Diamond' OR sort_order = 6 THEN 'diamond'");
    expect(migrationSql).toContain("WHEN name = 'Emerald' OR sort_order = 7 THEN 'gem'");
    expect(migrationSql).toContain("WHEN name = 'Ruby' OR sort_order = 8 THEN 'gem'");
    expect(migrationSql).toContain("WHEN name = 'Whale' OR sort_order = 9 THEN 'crown'");
    expect(migrationSql).toContain("btrim(icon) = 'pickaxe'");

    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminScreenSrc).toContain('editPlanInitialIcon');
    expect(adminScreenSrc).toContain('editPlanIcon !== editPlanInitialIcon ? { icon: editPlanIcon } : {}');
    expect(adminScreenSrc).toContain('resolvePlanIcon(p.icon, p.name, p.sort_order)');

    const depositScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/DepositScreen.tsx'), 'utf8');
    expect(depositScreenSrc).toContain('resolvePlanIcon(plan.icon, plan.name, plan.sort_order)');
  });
});

describe('Dynamic FAQ Mining Plans answer', () => {
  test('formatFaqMiningPlansAnswer formats active plans in EN/RU/ES, excludes disabled plans, and reflects Admin updates', () => {
    const now = new Date().toISOString();
    const plans = [
      { id: 'p-1', name: 'Free Plan', description: '', icon: 'pickaxe', mining_rate: 0.05 / 24, price: 0, daily_roi: 5, duration_days: 0, is_active: true, sort_order: 0, created_at: now },
      { id: 'p-2', name: 'Starter', description: '', icon: 'rocket', mining_rate: 0.3 / 24, price: 5, daily_roi: 6, duration_days: 0, is_active: true, sort_order: 1, created_at: now },
      { id: 'p-3', name: 'Bronze', description: '', icon: 'award', mining_rate: 0.975 / 24, price: 15, daily_roi: 6.5, duration_days: 0, is_active: false, sort_order: 2, created_at: now },
      { id: 'p-4', name: 'Gold Boost', description: '', icon: 'crown', mining_rate: 12 / 24, price: 75, daily_roi: 8.25, duration_days: 0, is_active: true, sort_order: 4, created_at: now },
    ];

    const enText = formatFaqMiningPlansAnswer(plans, 'en', 'Loading...', 'Unavailable');
    expect(enText).toBe(
      'XEVION offers three plans, each with a daily return rate and a fixed AVX-per-day output. ' +
      'Free Plan costs 0 TON and outputs 0.05 AVX/day at 5%. ' +
      'Starter costs 5 TON, 0.30 AVX/day at 6%. ' +
      'Gold Boost 75 TON, 12.00 AVX/day at 8.25%.',
    );
    expect(enText).not.toContain('Bronze');

    const ruText = formatFaqMiningPlansAnswer(plans, 'ru', 'Загрузка...', 'Недоступно');
    expect(ruText).toBe(
      'XEVION предлагает три тарифа, каждый со своей дневной доходностью и фиксированным выходом AVX в день. ' +
      'Бесплатный тариф: 0 TON, 0.05 AVX/день, 5%. ' +
      'Starter: 5 TON, 0.30 AVX/день, 6%. ' +
      'Gold Boost: 75 TON, 12.00 AVX/день, 8.25%.',
    );
    expect(ruText).not.toContain('Bronze');

    const esText = formatFaqMiningPlansAnswer(plans, 'es', 'Cargando...', 'No disponible');
    expect(esText).toBe(
      'XEVION ofrece tres planes, cada uno con una tasa de retorno diario y una producción fija de AVX por día. ' +
      'Plan Gratis: 0 TON, 0.05 AVX/día, 5%. ' +
      'Starter: 5 TON, 0.30 AVX/día, 6%. ' +
      'Gold Boost: 75 TON, 12.00 AVX/día, 8.25%.',
    );
    expect(esText).not.toContain('Bronze');

    // Loading, error, and zero active plans states
    expect(formatFaqMiningPlansAnswer(undefined, 'en', 'Loading plans...', 'Could not load')).toBe('Loading plans...');
    expect(formatFaqMiningPlansAnswer(null, 'en', 'Loading plans...', 'Could not load')).toBe('Could not load');
    expect(
      formatFaqMiningPlansAnswer(plans.map((p) => ({ ...p, is_active: false })), 'en', 'Loading...', 'Error'),
    ).toBe('There are currently no active mining plans available.');
  });

  test('i18n FAQ placeholder and FaqScreen live data loading preserve question text without hardcoded plan values', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    expect(faqTranslations.en.find((item) => item.q === 'What mining plans are available?')?.a).toBe('{mining_plans}');
    expect(faqTranslations.ru.find((item) => item.q === 'Какие тарифы майнинга доступны?')?.a).toBe('{mining_plans}');
    expect(faqTranslations.es.find((item) => item.q === '¿Qué planes de minería están disponibles?')?.a).toBe('{mining_plans}');

    const faqScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/FaqScreen.tsx'), 'utf8');
    expect(faqScreenSrc).toContain('fetchInvestmentPlansResult(true)');
    expect(faqScreenSrc).toContain('formatFaqMiningPlansAnswer');
    expect(faqScreenSrc).toContain('/\\{mining_plans\\}/g');
  });
});

describe('Real-time Mining Plan status & updates sync', () => {
  test('migration 20261216000000 publishes investment_plans to supabase_realtime with unique timestamp', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
    const timestamps = migrationFiles.map((name) => name.split('_')[0]);
    expect(new Set(timestamps).size).toBe(timestamps.length);

    const migrationSql = fs.readFileSync(
      path.join(migrationsDir, '20261216000000_enable_realtime_investment_plans.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('ALTER TABLE public.investment_plans REPLICA IDENTITY FULL;');
    expect(migrationSql).toContain('ALTER PUBLICATION supabase_realtime ADD TABLE public.investment_plans;');
  });

  test('admin-plan-action broadcasts plans:changed on catalog-events and safely supports non-rate toggles if RPC migration lags', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const adminPlanSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-plan-action/index.ts'),
      'utf8',
    );
    expect(adminPlanSrc).toContain('broadcastCatalogPlansChanged');
    expect(adminPlanSrc).toContain("channel('catalog-events'");
    expect(adminPlanSrc).toContain("event: 'plans:changed'");
    expect(adminPlanSrc).toContain("rpcError?.code === 'PGRST202' || rpcError?.code === '42883'");
    expect(adminPlanSrc).toContain('if (updates.mining_rate !== undefined)');
    expect(adminPlanSrc).toContain(".from('investment_plans')");
    expect(adminPlanSrc).toContain('isAdminAuthorized(req)');
    expect(adminPlanSrc).toContain('validateAdminPlanUpdatePayload(body)');
  });

  test('App, usePlanRefreshSignal, AdminScreen, and all user screens synchronize plan ON/OFF state in real time', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const hookSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/usePlanRefreshSignal.ts'), 'utf8');
    expect(hookSrc).toContain("export const PLANS_CHANGED_EVENT = 'xevion:plans-changed';");
    expect(hookSrc).toContain('export function dispatchPlansChangedEvent');
    expect(hookSrc).toContain("window.addEventListener('focus', handleResume)");
    expect(hookSrc).toContain("window.addEventListener('pageshow', handleResume)");
    expect(hookSrc).toContain("document.addEventListener('visibilitychange', handleResume)");
    expect(hookSrc).toContain("document.visibilityState === 'visible'");

    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain(".channel('catalog-events')");
    expect(appSrc).toContain(".on('broadcast', { event: 'plans:changed' }, handlePlansUpdate)");
    expect(appSrc).toContain("table: 'investment_plans'");
    expect(appSrc).toContain('invalidateInvestmentPlansCache()');
    expect(appSrc).toContain('dispatchPlansChangedEvent()');

    const miningSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/MiningScreen.tsx'), 'utf8');
    expect(miningSrc).toContain('hasLoadedPlansRef');
    expect(miningSrc).toContain('fetchInvestmentPlansResult(true)');
    expect(miningSrc).toContain('usePlanRefreshSignal(Boolean(profileId && isActive)');

    const depositSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/DepositScreen.tsx'), 'utf8');
    expect(depositSrc).toContain('hasLoadedPlansRef');
    expect(depositSrc).toContain('fetchInvestmentPlansResult(true)');
    expect(depositSrc).toContain('usePlanRefreshSignal(isActive');
    expect(depositSrc).toContain("if (!refreshed) {\n            setAmount('');\n            return null;\n          }");

    const dashboardSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/DashboardScreen.tsx'), 'utf8');
    expect(dashboardSrc).toContain('fetchInvestmentPlanById(profile.plan_id, true)');
    expect(dashboardSrc).toContain('usePlanRefreshSignal(Boolean(profile?.plan_id && isActive), refreshCurrentPlan)');

    const withdrawSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/WithdrawScreen.tsx'), 'utf8');
    expect(withdrawSrc).toContain('fetchInvestmentPlansResult(true)');
    expect(withdrawSrc).toContain('fetchInvestmentPlanById(profile.plan_id, true)');
    expect(withdrawSrc).toContain('usePlanRefreshSignal(Boolean(isActive && profileId)');

    const faqSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/FaqScreen.tsx'), 'utf8');
    expect(faqSrc).toContain('usePlanRefreshSignal(isActive');

    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminSrc).toContain('const nextActive = !(plan.is_active !== false);');
    expect(adminSrc).toContain('const pActive = p.is_active !== false;');
    expect(adminSrc).toContain('dispatchPlansChangedEvent();');
  });
});

describe('Admin Dashboard audit fixes', () => {
  test('1. UserDetailModal removes obsolete Mining Power and Energy fields from UI while preserving DB schema', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');

    const modalStart = adminSrc.indexOf('function UserDetailModal');
    const modalEnd = adminSrc.indexOf('function SpecialSpinAccessSection', modalStart);
    expect(modalStart).toBeGreaterThan(-1);
    expect(modalEnd).toBeGreaterThan(modalStart);
    const modalSrc = adminSrc.slice(modalStart, modalEnd);

    expect(modalSrc).not.toContain("label: 'Mining Power'");
    expect(modalSrc).not.toContain("label: 'Energy'");
    expect(modalSrc).toContain("label: 'Plan'");
    expect(modalSrc).toContain("label: 'TG ID'");
  });

  test('2. Official Channel Configuration supports channel_join and channel_join_request and auto-updates action_url', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    expect(isOfficialChannelVerificationType('channel_join')).toBe(true);
    expect(isOfficialChannelVerificationType('channel_join_request')).toBe(true);
    expect(isOfficialChannelVerificationType('swap_count')).toBe(false);

    const joinReqTask = { id: 't-req', title: 'Join Private Channel', verification_type: 'channel_join_request' };
    const officialJoinTask = { id: 't-off', title: 'Join Official Channel', verification_type: 'channel_join' };
    expect(selectOfficialChannelTask([joinReqTask])?.id).toBe('t-req');
    expect(selectOfficialChannelTask([joinReqTask, officialJoinTask])?.id).toBe('t-off');

    // Clearing username on channel_join clears stale action_url when actionUrl is not explicitly supplied
    const cleared = validateAdminTaskUpdatePayload(
      { verificationChannelUsername: null },
      { verification_type: 'channel_join', action_url: 'https://t.me/oldchannel' },
    );
    expect(cleared.ok).toBe(true);
    if (cleared.ok) {
      expect(cleared.updates.verification_channel_username).toBeNull();
      expect(cleared.updates.action_url).toBeNull();
    }

    // Updating username auto-updates action_url
    const updated = validateAdminTaskUpdatePayload(
      { verificationChannelUsername: '@new_aurevix' },
      { verification_type: 'channel_join', action_url: 'https://t.me/oldchannel' },
    );
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.updates.verification_channel_username).toBe('new_aurevix');
      expect(updated.updates.action_url).toBe('https://t.me/new_aurevix');
    }

    // Switching from channel_join_request to channel_join without username clears invite link action_url
    const switchedToJoin = validateAdminTaskUpdatePayload(
      { verificationType: 'channel_join', verificationChannelId: '-100999' },
      { verification_type: 'channel_join_request', action_url: 'https://t.me/+InviteHash' },
    );
    expect(switchedToJoin.ok).toBe(true);
    if (switchedToJoin.ok) {
      expect(switchedToJoin.updates.action_url).toBeNull();
    }

    const adminTaskActionSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-task-action/index.ts'),
      'utf8',
    );
    expect(adminTaskActionSrc).toContain('switchedToJoinRequest');
    expect(adminTaskActionSrc).toContain('updates.action_url = created.link');

    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminSrc).toContain('selectOfficialChannelTask');
    expect(adminSrc).not.toContain('>Channel task</label>');
    expect(adminSrc).not.toContain('selectedChannelTaskId');
    expect(adminSrc).not.toContain('handleSelectChannelTask');
    expect(adminSrc).toContain('<option value="channel_join">Channel Join</option>');
    expect(adminSrc).toContain('<option value="channel_join_request">Channel Join Request</option>');
    expect(adminSrc).toContain("channelVerificationType === 'channel_join_request'");
    expect(adminSrc).toContain('ensureInviteLink: true');
  });

  test('3. Admin Tasks icon map includes Swap (Repeat2) and Trophy (Trophy) icons', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');

    expect(adminSrc).toContain('Repeat2,');
    expect(adminSrc).toContain('Trophy,');
    expect(adminSrc).toContain('trophy: Trophy,');
    expect(adminSrc).toContain("'repeat-2': Repeat2,");
  });

  test('4. Support and Notifications show amber warning banners for partial Telegram failures', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    expect(resolveSupportActionFeedback({ error: null, warning: 'Saved in DB, Telegram edit failed.' })).toEqual({
      type: 'warning',
    });
    expect(resolveSupportActionFeedback({ error: null, warning: null })).toEqual({
      type: 'success',
    });
    expect(resolveNotificationActionNoticeType({ telegramFailureCount: 2 })).toBe('warning');
    expect(resolveNotificationActionNoticeType({ telegramFailureCount: 0 })).toBe('success');

    const adminApiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/adminApi.ts'), 'utf8');
    expect(adminApiSrc).toContain("warning: typeof data?.warning === 'string' && data.warning.trim() ? data.warning.trim() : undefined");

    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminSrc).toContain('border-amber-500/25 bg-amber-500/10 text-amber-300');
    expect(adminSrc).toContain('resolveSupportActionFeedback');
    expect(adminSrc).toContain('resolveNotificationActionNoticeType');
  });

  test('5. Top-bar Paper-Plane button accurately describes full bot setup action', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');

    expect(adminSrc).toContain('Setup Telegram bot (webhook, commands, descriptions & menu button)');
    expect(adminSrc).not.toContain('Update Telegram bot description');
  });

  test('6 & 7. Transactions & Spin History support server-side search, pagination, and accurate all-time Total Awarded', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    expect(buildProfileSearchFilters('@Alice_01')).toEqual([
      'username.ilike.%Alice01%',
    ]);
    expect(buildProfileSearchFilters('123456789')).toEqual([
      'username.ilike.%123456789%',
      'first_name.ilike.%123456789%',
      'tg_id.eq.123456789',
    ]);

    const txFilters = buildTransactionOrFilters('swap', ['11111111-1111-4111-8111-111111111111']);
    expect(txFilters).toContain('profile_id.in.(11111111-1111-4111-8111-111111111111)');
    expect(txFilters).toContain('type.ilike.%swap%');
    expect(txFilters).toContain('description.ilike.%swap%');

    const spinFilters = buildSpinOrFilters('10 AVX', ['11111111-1111-4111-8111-111111111111']);
    expect(spinFilters).toContain('profile_id.in.(11111111-1111-4111-8111-111111111111)');
    expect(spinFilters).toContain('prize_label.ilike.%10 AVX%');
    expect(spinFilters).toContain('reward_status.ilike.%10 AVX%');

    expect(
      calculateAllTimeSpinAwarded([
        { prize_amount: 1.5, reward_status: 'credited' },
        { prize_amount: 2.25, reward_status: 'pending_send' },
        { prize_amount: 50, reward_status: 'failed' },
        { prize_amount: null, reward_status: 'credited' },
      ]),
    ).toBe(3.75);

    const adminReadSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'), 'utf8');
    expect(adminReadSrc).toContain("if (resource === 'transactions')");
    expect(adminReadSrc).toContain("if (resource === 'spins')");
    expect(adminReadSrc).toContain('sumPaginatedSpinHistoryTotals');
    expect(adminReadSrc).toContain('totalAwarded');
    expect(adminReadSrc).toContain('totalSpinsAllTime');
    expect(adminReadSrc).not.toContain(".from('transactions')\n          .select('*')\n          .order('created_at', { ascending: false })\n          .limit(100)");
    expect(adminReadSrc).not.toContain(".from('spin_history')\n          .select('*')\n          .order('created_at', { ascending: false })\n          .limit(100)");

    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminSrc).toContain('fetchAdminTransactionsPage');
    expect(adminSrc).toContain('fetchAdminSpinHistoryPage');
    expect(adminSrc).toContain('Total Awarded (All-Time)');
  });

  test('8. Transactions tab assigns distinct colors for swap (indigo) and plan / Mining Plan (amber)', () => {
    expect(ADMIN_TRANSACTION_TYPE_COLORS.swap).toBe('text-indigo-400');
    expect(ADMIN_TRANSACTION_TYPE_COLORS.plan).toBe('text-amber-400');
    expect(getAdminTransactionTypeColor('swap')).toBe('text-indigo-400');
    expect(getAdminTransactionTypeColor('plan')).toBe('text-amber-400');
    expect(getAdminTransactionTypeLabel('plan')).toBe('Mining Plan');
    expect(getAdminTransactionTypeLabel('swap')).toBe('swap');
  });

  test('9. Spin probabilities validate 100% total across active slices only and isolate inactive slices', () => {
    const prizes = [
      { id: '11111111-1111-4111-8111-111111111111', label: '0.1 AVX', probability: 60, is_active: true },
      { id: '22222222-2222-4222-8222-222222222222', label: '0.5 AVX', probability: 40, is_active: true },
      { id: '33333333-3333-4333-8333-333333333333', label: 'Legacy 5 AVX', probability: 25, is_active: false },
    ];

    const partitioned = partitionSpinPrizes(prizes);
    expect(partitioned.activePrizes).toHaveLength(2);
    expect(partitioned.inactivePrizes).toHaveLength(1);

    const summary = computeActiveSpinProbabilitySummary(prizes, {
      '11111111-1111-4111-8111-111111111111': 60,
      '22222222-2222-4222-8222-222222222222': 40,
      '33333333-3333-4333-8333-333333333333': 25,
    });
    expect(summary.activeTotal).toBe(100);
    expect(summary.isValid).toBe(true);
    expect(summary.activeCount).toBe(2);
    expect(summary.inactiveCount).toBe(1);

    // Backend validation succeeds when active slices sum to 100% even though inactive slice has probability 25
    const okResult = validateSpinProbabilityUpdates(prizes, [
      { id: '11111111-1111-4111-8111-111111111111', probability: 55 },
      { id: '22222222-2222-4222-8222-222222222222', probability: 45 },
    ]);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.updates).toHaveLength(2);
      expect(okResult.activeTotal).toBe(100);
    }

    // Editing an inactive slice's probability is rejected cleanly
    const editInactive = validateSpinProbabilityUpdates(prizes, [
      { id: '11111111-1111-4111-8111-111111111111', probability: 60 },
      { id: '22222222-2222-4222-8222-222222222222', probability: 40 },
      { id: '33333333-3333-4333-8333-333333333333', probability: 10 },
    ]);
    expect(editInactive.ok).toBe(false);
    if (!editInactive.ok) {
      expect(editInactive.error).toContain('Inactive slices');
    }

    // Active total != 100 is rejected with active-specific message
    const badTotal = validateSpinProbabilityUpdates(prizes, [
      { id: '11111111-1111-4111-8111-111111111111', probability: 50 },
      { id: '22222222-2222-4222-8222-222222222222', probability: 40 },
    ]);
    expect(badTotal.ok).toBe(false);
    if (!badTotal.ok) {
      expect(badTotal.error).toBe('Active slice probabilities must total exactly 100%. Current active total: 90.00%');
    }
  });
});

describe('Wallet disconnection mining pause & Admin Spin History recovery', () => {
  test('1. Backend migration enforces mining stop on wallet disconnect and fresh restart on reconnect', () => {
    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261217000000_enforce_wallet_disconnect_mining_pause.sql'),
      'utf8',
    );

    // Existing disconnected users normalized without modifying balances or plans
    expect(migrationSql).toContain('SET wallet_address = NULL,\n    last_mine_at = NULL\nWHERE wallet_address IS NULL');
    expect(migrationSql).toContain('ALTER COLUMN last_mine_at SET DEFAULT NULL');

    // Database trigger guarantees disconnected wallets cannot retain a mining anchor
    // and reconnecting always resets last_mine_at = now()
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.enforce_wallet_mining_anchor()');
    expect(migrationSql).toContain('NEW.wallet_address := NULL;\n    NEW.last_mine_at := NULL;');
    expect(migrationSql).toContain('NEW.last_mine_at := now();');
    expect(migrationSql).toContain('CREATE TRIGGER trg_enforce_wallet_mining_anchor');

    // disconnect_wallet accrues only prior active earnings, then clears wallet_address and last_mine_at
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.disconnect_wallet(p_profile_id uuid, p_tg_id bigint)');
    expect(migrationSql).toContain('SET wallet_address = NULL,\n      last_mine_at = NULL');
    expect(migrationSql).toContain("'wallet_address', NULL,\n    'last_mine_at', NULL");

    // connect_wallet only accrues when switching directly between connected wallets,
    // never across a disconnected period, and preserves disabled-plan holders in accrue/claim
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.connect_wallet(p_profile_id uuid, p_wallet_address text, p_tg_id bigint)');
    expect(migrationSql).toContain('AND lower(btrim(v_profile.wallet_address)) <> v_wallet_address');
    expect(migrationSql).toContain('SELECT * INTO v_plan FROM public.investment_plans WHERE id = v_profile.plan_id;');

    // Least-privilege service_role permissions preserved
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.enforce_wallet_mining_anchor() FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.connect_wallet(uuid, text, bigint) TO service_role;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.disconnect_wallet(uuid, bigint) TO service_role;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.accrue_mining_earnings(uuid) TO service_role;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.claim_mining(uuid, bigint) TO service_role;');
  });

  test('2. Frontend wallet state & live counter stop accruing on disconnect and never credit missed time on reconnect', () => {
    // Disconnecting clears wallet_address & last_mine_at while keeping earned balance
    const disconnectPatch = walletMutationProfilePatch(
      {
        success: true,
        wallet_address: null,
        last_mine_at: null,
        balance: 12.5,
        total_mined: 12.5,
        withdrawable_balance: 12.5,
        eligible_mnx: 12.5,
      },
      'disconnect',
    );
    expect(disconnectPatch).toEqual({
      wallet_address: null,
      last_mine_at: null,
      balance: 12.5,
      total_mined: 12.5,
      withdrawable_balance: 12.5,
      eligible_mnx: 12.5,
    });

    // Live counter freezes at earned balance while disconnected, even if an old last_mine_at exists
    const tenHoursAgo = new Date(1_700_000_000_000 - 10 * 3_600_000).toISOString();
    expect(
      computeLiveCounterValue({
        serverValue: 12.5,
        ratePerHour: 0.5,
        active: false,
        lastMineAt: tenHoursAgo,
        nowMs: 1_700_000_000_000,
      }),
    ).toBe(12.5);

    // Reconnecting syncs last_mine_at to reconnect timestamp so missed 10h gap adds 0
    const reconnectIso = new Date(1_700_000_000_000).toISOString();
    const reconnectPatch = walletMutationProfilePatch(
      {
        success: true,
        wallet_address: '0:abc123',
        last_mine_at: reconnectIso,
        balance: 12.5,
        total_mined: 12.5,
      },
      'connect',
      '0:abc123',
    );
    expect(reconnectPatch.wallet_address).toBe('0:abc123');
    expect(reconnectPatch.last_mine_at).toBe(reconnectIso);

    expect(
      computeLiveCounterValue({
        serverValue: 12.5,
        ratePerHour: 0.5,
        active: true,
        lastMineAt: reconnectPatch.last_mine_at,
        nowMs: 1_700_000_000_000,
      }),
    ).toBe(12.5);

    // Accrual resumes normally from reconnect time onward (e.g. 2h after reconnect => +1.0 AVX)
    expect(
      computeLiveCounterValue({
        serverValue: 12.5,
        ratePerHour: 0.5,
        active: true,
        lastMineAt: reconnectPatch.last_mine_at,
        nowMs: 1_700_000_000_000 + 2 * 3_600_000,
      }),
    ).toBe(13.5);

    const useWalletSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useWallet.tsx'), 'utf8');
    expect(useWalletSrc).toContain('walletMutationProfilePatch');
    expect(useWalletSrc).toContain('walletMutationEpochRef');

    const liveCounterSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useLiveCounter.ts'), 'utf8');
    expect(liveCounterSrc).toContain('justReconnected');
    expect(liveCounterSrc).toContain('!active || allowDecrease || justReconnected');

    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('if (!connected) {\n      miningClaimedRef.current = false;');
  });

  test('3. Admin Spin History recovers existing records via service_role grants, resilient queries, and safe UI rendering', () => {
    const spinPermSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261218000000_restore_spin_history_admin_permissions.sql'),
      'utf8',
    );

    // Restores explicit service_role access while preserving RLS lockdown & NEVER touching existing spin_history rows
    expect(spinPermSql).toContain('REVOKE ALL PRIVILEGES ON TABLE public.spin_history FROM PUBLIC, anon, authenticated;');
    expect(spinPermSql).toContain('GRANT ALL PRIVILEGES ON TABLE public.spin_history TO service_role;');
    expect(spinPermSql).toContain('spin_history_spun_at_id_idx');
    const executableSpinPermSql = spinPermSql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '');
    expect(executableSpinPermSql).not.toMatch(/\b(DELETE|TRUNCATE|UPDATE|INSERT)\b/i);

    const adminReadSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'),
      'utf8',
    );
    // Direct spin_history query + separate batched profile enrichment (no brittle PostgREST FK join requirement)
    expect(adminReadSrc).toContain('attachSpinProfiles');
    expect(adminReadSrc).toContain(".from('spin_history')\n          .select('*', { count: 'exact' })");
    expect(adminReadSrc).not.toContain(".from('spin_history')\n        .select('*, profile:profiles!profile_id");
    expect(adminReadSrc).toContain("error.code === '42703'");

    const adminApiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/adminApi.ts'), 'utf8');
    expect(adminApiSrc).toContain('prize_amount: Number(row.prize_amount ?? 0)');

    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminScreenSrc).toContain("credited: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'");
    expect(adminScreenSrc).toContain('Number(sp.prize_amount ?? 0)');
    expect(adminScreenSrc).toContain('Retry');
  });
});

describe('Single active mining plan per user & upgrade history integrity', () => {
  test('1. Backend migration normalizes historical user_plans, preserves records/balances, and enforces single active plan', () => {
    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261219000000_enforce_single_active_user_plan.sql'),
      'utf8',
    );
    const executableSql = migrationSql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '');

    // Preserves all historical rows, balances, mining rates, and transactions (never deletes/truncates)
    expect(executableSql).not.toMatch(/\b(DELETE|TRUNCATE)\b/i);
    expect(executableSql).toContain('AND up.plan_id = p.plan_id');
    expect(executableSql).toContain('SET is_active = r.should_be_active');

    // Enforces single active plan per user at trigger + partial unique index levels
    expect(executableSql).toContain('CREATE OR REPLACE FUNCTION public.enforce_single_active_user_plan()');
    expect(executableSql).toContain('CREATE TRIGGER trg_enforce_single_active_user_plan');
    expect(executableSql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS user_plans_one_active_per_profile_idx');
    expect(executableSql).toContain('ON public.user_plans (profile_id)\n  WHERE is_active = true;');

    // Both purchase_plan and credit_verified_deposit deactivate prior active user_plans rows on upgrade
    const purchaseStart = executableSql.indexOf('CREATE OR REPLACE FUNCTION public.purchase_plan(');
    const depositStart = executableSql.indexOf('CREATE OR REPLACE FUNCTION public.credit_verified_deposit(');
    expect(purchaseStart).toBeGreaterThan(-1);
    expect(depositStart).toBeGreaterThan(purchaseStart);

    const purchaseBlock = executableSql.slice(purchaseStart, depositStart);
    const depositBlock = executableSql.slice(depositStart);

    const deactivateSnippet = 'UPDATE public.user_plans\n  SET is_active = false\n  WHERE profile_id = p_profile_id\n    AND is_active = true;';
    expect(purchaseBlock).toContain(deactivateSnippet);
    expect(purchaseBlock.indexOf(deactivateSnippet)).toBeLessThan(purchaseBlock.indexOf('INSERT INTO public.user_plans'));
    expect(purchaseBlock).toContain('PERFORM public.accrue_mining_earnings(p_profile_id);');
    expect(purchaseBlock).toContain('REVOKE ALL ON FUNCTION public.purchase_plan(uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;');
    expect(purchaseBlock).toContain('GRANT EXECUTE ON FUNCTION public.purchase_plan(uuid, uuid, bigint) TO service_role;');

    const depositDeactivateSnippet = 'UPDATE public.user_plans\n    SET is_active = false\n    WHERE profile_id = p_profile_id\n      AND is_active = true;';
    expect(depositBlock).toContain(depositDeactivateSnippet);
    expect(depositBlock.indexOf(depositDeactivateSnippet)).toBeLessThan(depositBlock.indexOf('INSERT INTO public.user_plans'));
    expect(depositBlock).toContain('PERFORM public.accrue_mining_earnings(p_profile_id);');
    expect(depositBlock).toContain('REVOKE ALL ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) FROM PUBLIC, anon, authenticated;');
    expect(depositBlock).toContain('GRANT EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) TO service_role;');
  });

  test('2. Multi-tier upgrade sequence keeps only current plan Active while preserving full upgrade history & balances', () => {
    const tiers = [
      { id: 'plan-starter', name: 'Starter', rate: 0.0125, price: 5 },
      { id: 'plan-bronze', name: 'Bronze', rate: 0.040625, price: 15 },
      { id: 'plan-silver', name: 'Silver', rate: 0.0875, price: 30 },
      { id: 'plan-gold', name: 'Gold', rate: 0.15625, price: 50 },
      { id: 'plan-platinum', name: 'Platinum', rate: 0.333333, price: 100 },
      { id: 'plan-diamond', name: 'Diamond', rate: 0.885417, price: 250 },
    ];

    type SimRow = { id: string; profile_id: string; plan_id: string; mining_rate: number; amount_paid: number; is_active: boolean };
    const simUserPlans: SimRow[] = [];
    let currentPlanId: string | null = null;
    let earnedAvx = 0;

    for (const tier of tiers) {
      // Simulate prior accrued reward preservation on upgrade
      earnedAvx += 1.25;
      // Deactivate previous plans for this user
      for (const row of simUserPlans) {
        if (row.profile_id === 'saanvi' && row.is_active) {
          row.is_active = false;
        }
      }
      currentPlanId = tier.id;
      simUserPlans.push({
        id: `up-${tier.id}`,
        profile_id: 'saanvi',
        plan_id: tier.id,
        mining_rate: tier.rate,
        amount_paid: tier.price,
        is_active: true,
      });
    }

    // All 6 historical plan rows preserved, AVX balance intact, only Diamond is is_active = true
    expect(simUserPlans).toHaveLength(6);
    expect(earnedAvx).toBe(7.5);
    expect(simUserPlans.filter((row) => row.is_active)).toHaveLength(1);
    expect(simUserPlans.find((row) => row.is_active)?.plan_id).toBe('plan-diamond');

    // UI status helper maps Diamond -> Active and Starter..Platinum -> Upgraded
    const statuses = simUserPlans.map((row) => ({
      planId: row.plan_id,
      ...resolveUserPlanStatus({
        isActive: row.is_active,
        planId: row.plan_id,
        currentProfilePlanId: currentPlanId,
      }),
    }));
    expect(statuses.filter((s) => s.isCurrentActive)).toEqual([
      { planId: 'plan-diamond', isCurrentActive: true, label: 'Active' },
    ]);
    expect(statuses.filter((s) => !s.isCurrentActive).every((s) => s.label === 'Upgraded')).toBe(true);

    // Even if an un-migrated row still had is_active = true for Starter while profile.plan_id = Diamond,
    // cross-checking currentProfilePlanId still displays Upgraded instead of falsely showing multiple Active plans
    expect(
      resolveUserPlanStatus({
        isActive: true,
        planId: 'plan-starter',
        currentProfilePlanId: 'plan-diamond',
      }),
    ).toEqual({ isCurrentActive: false, label: 'Upgraded' });

    // Inactive row on matching plan or without profile plan_id falls back cleanly to Inactive
    expect(
      resolveUserPlanStatus({
        isActive: false,
        planId: 'plan-diamond',
        currentProfilePlanId: 'plan-diamond',
      }),
    ).toEqual({ isCurrentActive: false, label: 'Inactive' });
    expect(
      resolveUserPlanStatus({
        isActive: true,
        planId: 'plan-ruby',
        currentProfilePlanId: null,
      }),
    ).toEqual({ isCurrentActive: true, label: 'Active' });
  });

  test('3. Admin API, AdminScreen User Plans / User Details, and SettingsScreen synchronize single active plan status', () => {
    const adminReadSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'),
      'utf8',
    );
    expect(adminReadSrc).toContain(
      "profile:profiles!profile_id(id, username, first_name, plan_id), plan:investment_plans!plan_id(name)",
    );

    const adminApiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/adminApi.ts'), 'utf8');
    expect(adminApiSrc).toContain("Pick<Profile, 'id' | 'username' | 'first_name' | 'plan_id'>");

    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    expect(adminScreenSrc).toContain('resolveUserPlanStatus');
    expect(adminScreenSrc).toContain('currentProfilePlanId: up.profile?.plan_id');
    expect(adminScreenSrc).toContain('currentProfilePlanId: detail.user.plan_id');

    const settingsScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/SettingsScreen.tsx'), 'utf8');
    expect(settingsScreenSrc).toContain('userPlan.plan_id === profile.plan_id');
  });
});

describe('Task Completion Requirement withdrawal setting & enforcement', () => {
  test('database migration adds default-OFF setting and enforces real task_completions check with exact priority order', () => {
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
    const timestamps = migrationFiles.map((name) => name.split('_')[0]);
    expect(new Set(timestamps).size).toBe(timestamps.length);

    const migrationSql = fs.readFileSync(
      path.join(migrationsDir, '20261220000000_task_completion_withdrawal_requirement.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS task_completion_requirement_enabled boolean NOT NULL DEFAULT false');
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS minimum_completed_tasks integer NOT NULL DEFAULT 1');
    expect(migrationSql).toContain('CHECK (minimum_completed_tasks >= 1 AND minimum_completed_tasks <= 10000)');

    // Enforce priority order inside public.request_withdrawal:
    // Minimum Withdrawal -> Deposit Requirement -> Next Plan Upgrade -> Task Completion Requirement
    const minIdx = migrationSql.indexOf("RETURN jsonb_build_object('error', 'MINIMUM_WITHDRAWAL'");
    const depositIdx = migrationSql.indexOf("RETURN jsonb_build_object('error', 'FREE_MEMBER_BLOCKED')");
    const upgradeIdx = migrationSql.indexOf("'error', 'NEXT_PLAN_UPGRADE_REQUIRED'");
    const taskCheckIdx = migrationSql.indexOf('IF v_require_task_completion IS TRUE THEN');
    const taskErrIdx = migrationSql.indexOf("'error', 'TASK_COMPLETION_REQUIRED'");
    const insertIdx = migrationSql.indexOf('INSERT INTO withdrawal_requests');
    const updateIdx = migrationSql.indexOf('UPDATE profiles');

    expect(minIdx).toBeGreaterThan(-1);
    expect(depositIdx).toBeGreaterThan(minIdx);
    expect(upgradeIdx).toBeGreaterThan(depositIdx);
    expect(taskCheckIdx).toBeGreaterThan(upgradeIdx);
    expect(taskErrIdx).toBeGreaterThan(taskCheckIdx);
    expect(insertIdx).toBeGreaterThan(taskErrIdx);
    expect(updateIdx).toBeGreaterThan(taskErrIdx);

    // Must count actual distinct task_completions rows in DB for p_profile_id
    expect(migrationSql).toContain('SELECT COUNT(DISTINCT tc.task_id)::integer');
    expect(migrationSql).toContain('FROM public.task_completions tc');
    expect(migrationSql).toContain('WHERE tc.profile_id = p_profile_id');

    // Preserve service_role-only execution lock
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;');
  });

  test('evaluateWithdrawalTaskCompletionRequirement enforces threshold only when ON', () => {
    // When OFF, zero completed tasks never blocks withdrawal
    expect(evaluateWithdrawalTaskCompletionRequirement(false, 5, 0)).toEqual({
      allowed: true,
      completedTasks: 0,
      requiredTasks: 5,
    });

    // When ON, unmet count blocks with exact required and completed counts
    expect(evaluateWithdrawalTaskCompletionRequirement(true, 3, 2)).toEqual({
      allowed: false,
      completedTasks: 2,
      requiredTasks: 3,
    });

    // Exact match or higher allows withdrawal
    expect(evaluateWithdrawalTaskCompletionRequirement(true, 3, 3)).toEqual({
      allowed: true,
      completedTasks: 3,
      requiredTasks: 3,
    });
    expect(evaluateWithdrawalTaskCompletionRequirement(true, 3, 7)).toEqual({
      allowed: true,
      completedTasks: 7,
      requiredTasks: 3,
    });

    // Sanitizes invalid thresholds to at least 1
    expect(evaluateWithdrawalTaskCompletionRequirement(true, 0, 0)).toEqual({
      allowed: false,
      completedTasks: 0,
      requiredTasks: 1,
    });
  });

  test('resolvePrimaryWithdrawalWarning enforces 4-tier priority order with Task Completion Requirement 4th', () => {
    // Priority 1: Minimum Withdrawal beats Deposit, Next Plan Upgrade, and Task Completion
    expect(resolvePrimaryWithdrawalWarning({
      amount: 2,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 3,
      completedTasksCount: 0,
    })).toBe('minimum_withdrawal');

    // Priority 2: Deposit Requirement beats Next Plan Upgrade and Task Completion
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 3,
      completedTasksCount: 0,
    })).toBe('deposit_required');

    // Priority 3: Task Completion Requirement beats Plan Upgrade Requirement when Deposit Requirement is met
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: true,
      totalDeposited: 50,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 3,
      completedTasksCount: 0,
    })).toBe('task_completion_required');

    // Priority 5: Plan Upgrade Requirement fires once Task Completion Requirement is satisfied
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: true,
      totalDeposited: 50,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 3,
      completedTasksCount: 3,
    })).toBe('next_plan_upgrade');

    // Priority 3: Task Completion Requirement fires when Priorities 1..2 are satisfied and completed < required
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: true,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: false,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 3,
      completedTasksCount: 2,
    })).toBe('task_completion_required');

    // Priority 3 also fires on highest plan (!hasNextPlan) when Plan Upgrade Requirement is ON
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: true,
      totalDeposited: 5000,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: false,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 2,
      completedTasksCount: 1,
    })).toBe('task_completion_required');

    // Passes when completed tasks >= required tasks
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: true,
      totalDeposited: 5000,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: false,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 2,
      completedTasksCount: 2,
    })).toBeNull();

    // Passes when Task Completion Requirement is OFF even with 0 completed tasks
    expect(resolvePrimaryWithdrawalWarning({
      amount: 5,
      minWithdrawal: 5,
      freeWithdrawalEnabled: true,
      freeWithdrawalOverride: null,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: false,
      hasNextPlan: false,
      taskCompletionRequirementEnabled: false,
      minimumCompletedTasks: 10,
      completedTasksCount: 0,
    })).toBeNull();
  });

  test('Edge Functions, AdminScreen placement, WithdrawScreen red AlertCircle warning, and EN/RU/ES translations are wired end-to-end', () => {
    expect(PUBLIC_CATALOG_SELECT_FIELDS.withdrawal_settings).toContain('task_completion_requirement_enabled');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.withdrawal_settings).toContain('minimum_completed_tasks');

    const publicCatalogSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/public-catalog/index.ts'), 'utf8');
    expect(publicCatalogSrc).toContain('task_completion_requirement_enabled: false');
    expect(publicCatalogSrc).toContain('minimum_completed_tasks: 1');

    const adminReadSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'), 'utf8');
    expect(adminReadSrc).toContain('task_completion_requirement_enabled');
    expect(adminReadSrc).toContain('minimum_completed_tasks');
    expect(adminReadSrc).toContain('taskCompletionSchemaOutdated');

    const adminWithdrawalActionSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-withdrawal-action/index.ts'), 'utf8');
    expect(adminWithdrawalActionSrc).toContain("body.action === 'update-task-completion-requirement'");
    expect(adminWithdrawalActionSrc).toContain('task_completion_requirement_enabled: body.enabled');
    expect(adminWithdrawalActionSrc).toContain('minimum_completed_tasks: minimumCompletedTasks');

    const requestWithdrawalSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/request-withdrawal/index.ts'), 'utf8');
    expect(requestWithdrawalSrc).toContain("TASK_COMPLETION_REQUIRED: 'TASK_COMPLETION_REQUIRED'");
    expect(requestWithdrawalSrc).toContain('evaluateWithdrawalTaskCompletionRequirement');
    expect(requestWithdrawalSrc).toContain(".from('task_completions')");
    expect(requestWithdrawalSrc).toContain(".eq('profile_id', body.profileId)");
    expect(requestWithdrawalSrc).toContain("error: 'TASK_COMPLETION_REQUIRED'");
    expect(requestWithdrawalSrc).toContain('completedTasks');
    expect(requestWithdrawalSrc).toContain('requiredTasks');

    // Admin UI placement: Free Withdrawal -> Minimum Withdrawal -> Task Completion Requirement -> Task Upgrade Requirement -> Plan Upgrade Requirement
    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    const freeIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Free Withdrawal</h3>');
    const minIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Minimum Withdrawal</h3>');
    const taskReqIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Task Completion Requirement</h3>');
    const taskUpgradeIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Task Upgrade Requirement</h3>');
    const upgradeIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Plan Upgrade Requirement</h3>');
    expect(freeIdx).toBeGreaterThan(-1);
    expect(minIdx).toBeGreaterThan(freeIdx);
    expect(taskReqIdx).toBeGreaterThan(minIdx);
    expect(taskUpgradeIdx).toBeGreaterThan(taskReqIdx);
    expect(upgradeIdx).toBeGreaterThan(taskUpgradeIdx);
    expect(adminScreenSrc).toContain('Minimum Completed Tasks');
    expect(adminScreenSrc).toContain('aria-label="Toggle task completion requirement"');

    // WithdrawScreen & API wiring
    const apiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/api.ts'), 'utf8');
    expect(apiSrc).toContain("'TASK_COMPLETION_REQUIRED'");
    expect(apiSrc).toContain('taskCompletionRequired');
    expect(apiSrc).toContain('completedTasks');
    expect(apiSrc).toContain('requiredTasks');

    const withdrawScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/WithdrawScreen.tsx'), 'utf8');
    expect(withdrawScreenSrc).toContain('fetchTaskCompletionsResult');
    expect(withdrawScreenSrc).toContain('showTaskCompletionNotice');
    expect(withdrawScreenSrc).toContain("result.error === 'TASK_COMPLETION_REQUIRED'");
    expect(withdrawScreenSrc).toContain('t.task_completion_required_title');

    // All 3 translations exist and carry {completed}/{required} placeholders
    for (const locale of ['en', 'ru', 'es'] as const) {
      expect(translations[locale].task_completion_required_title.length).toBeGreaterThan(5);
      expect(translations[locale].task_completion_required_desc_one).toContain('{required}');
      expect(translations[locale].task_completion_required_desc_one).toContain('{completed}');
      expect(translations[locale].task_completion_required_desc).toContain('{required}');
      expect(translations[locale].task_completion_required_desc).toContain('{completed}');
    }
  });
});

describe('Task Upgrade Requirement withdrawal setting & enforcement', () => {
  test('database migration adds task_upgrade_requirement_enabled, enforces 5-tier priority after fixed Task Completion Requirement, and locks RPC to service_role', () => {
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
    const timestamps = migrationFiles.map((name) => name.split('_')[0]);
    expect(new Set(timestamps).size).toBe(timestamps.length);

    const migrationSql = fs.readFileSync(
      path.join(migrationsDir, '20261221000000_task_upgrade_withdrawal_requirement.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS task_upgrade_requirement_enabled boolean NOT NULL DEFAULT false');

    // Enforce 5-tier priority order inside public.request_withdrawal:
    // Minimum Withdrawal -> Deposit Requirement -> Next Plan Upgrade -> Task Completion Requirement -> Task Upgrade Requirement
    const minIdx = migrationSql.indexOf("RETURN jsonb_build_object('error', 'MINIMUM_WITHDRAWAL'");
    const depositIdx = migrationSql.indexOf("RETURN jsonb_build_object('error', 'FREE_MEMBER_BLOCKED')");
    const upgradeIdx = migrationSql.indexOf("'error', 'NEXT_PLAN_UPGRADE_REQUIRED'");
    const taskCompletionCheckIdx = migrationSql.indexOf('IF v_require_task_completion IS TRUE THEN');
    const taskCompletionErrIdx = migrationSql.indexOf("'error', 'TASK_COMPLETION_REQUIRED'");
    const taskUpgradeCheckIdx = migrationSql.indexOf('IF v_require_task_upgrade IS TRUE THEN');
    const taskUpgradeErrIdx = migrationSql.indexOf("'error', 'TASK_UPGRADE_REQUIRED'");
    const insertIdx = migrationSql.indexOf('INSERT INTO withdrawal_requests');
    const updateIdx = migrationSql.indexOf('UPDATE profiles');

    expect(minIdx).toBeGreaterThan(-1);
    expect(depositIdx).toBeGreaterThan(minIdx);
    expect(upgradeIdx).toBeGreaterThan(depositIdx);
    expect(taskCompletionCheckIdx).toBeGreaterThan(upgradeIdx);
    expect(taskCompletionErrIdx).toBeGreaterThan(taskCompletionCheckIdx);
    expect(taskUpgradeCheckIdx).toBeGreaterThan(taskCompletionErrIdx);
    expect(taskUpgradeErrIdx).toBeGreaterThan(taskUpgradeCheckIdx);
    expect(insertIdx).toBeGreaterThan(taskUpgradeErrIdx);
    expect(updateIdx).toBeGreaterThan(taskUpgradeErrIdx);

    // Fixed Task Completion Requirement remains unchanged
    expect(migrationSql).toContain('SELECT COUNT(DISTINCT tc.task_id)::integer');
    // Task Upgrade Requirement excludes first_withdrawal before first paid withdrawal and respects channel_join_request channel_id
    expect(migrationSql).toContain("t.verification_type IS DISTINCT FROM 'first_withdrawal'");
    expect(migrationSql).toContain("t.verification_type IS DISTINCT FROM 'channel_join_request'");
    expect(migrationSql).toContain("'required_tasks', COALESCE(v_completed_eligible_tasks, 0) + 1");
    expect(migrationSql).toContain("'total_eligible_tasks', v_total_eligible_tasks");

    // Preserve service_role-only execution lock
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;');
  });

  test('countEligibleTaskProgress (backend and client) counts eligible active tasks accurately', () => {
    const sampleTasks = [
      { id: 't1', is_active: true, verification_type: null, verification_channel_id: null },
      { id: 't2', is_active: true, verification_type: 'channel_join_request', verification_channel_id: '-100111' },
      { id: 't3', is_active: true, verification_type: 'first_withdrawal', verification_channel_id: null },
      { id: 't4', is_active: false, verification_type: null, verification_channel_id: null },
      { id: 't5', is_active: true, verification_type: 'first_deposit', verification_channel_id: null },
    ];
    const completions = [
      { task_id: 't1', channel_id: null },
      // Mismatched channel_id for channel_join_request must not count as completed
      { task_id: 't2', channel_id: '-100999' },
      // Inactive task completion must not inflate eligible total/completed count
      { task_id: 't4', channel_id: null },
    ];

    const beforePaid = countEligibleTaskProgress({
      tasks: sampleTasks,
      completions,
      hasPaidWithdrawal: false,
    });
    const beforePaidClient = countEligibleTaskProgressClient({
      tasks: sampleTasks,
      completions,
      hasPaidWithdrawal: false,
    });
    // Eligible before paid withdrawal: t1, t2, t5 (3 total; only t1 completed)
    expect(beforePaid).toEqual({ totalEligibleTasks: 3, completedEligibleTasks: 1 });
    expect(beforePaidClient).toEqual(beforePaid);

    // Matching channel_id counts t2; after a paid withdrawal t3 is also eligible
    const afterPaid = countEligibleTaskProgress({
      tasks: sampleTasks,
      completions: [
        { task_id: 't1', channel_id: null },
        { task_id: 't2', channel_id: '-100111' },
        { task_id: 't5', channel_id: null },
      ],
      hasPaidWithdrawal: true,
    });
    const afterPaidClient = countEligibleTaskProgressClient({
      tasks: sampleTasks,
      completions: [
        { task_id: 't1', channel_id: null },
        { task_id: 't2', channel_id: '-100111' },
        { task_id: 't5', channel_id: null },
      ],
      hasPaidWithdrawal: true,
    });
    expect(afterPaid).toEqual({ totalEligibleTasks: 4, completedEligibleTasks: 3 });
    expect(afterPaidClient).toEqual(afterPaid);
  });

  test('evaluateWithdrawalTaskUpgradeRequirement progresses +1 until all eligible tasks are completed, and never applies when OFF', () => {
    // OFF -> never blocks
    expect(evaluateWithdrawalTaskUpgradeRequirement({
      enabled: false,
      completedEligibleTasks: 0,
      totalEligibleTasks: 8,
    })).toEqual({
      allowed: true,
      completedTasks: 0,
      requiredTasks: 0,
      totalEligibleTasks: 8,
    });

    // ON -> progressive +1 requirement
    expect(evaluateWithdrawalTaskUpgradeRequirement({
      enabled: true,
      completedEligibleTasks: 4,
      totalEligibleTasks: 7,
    })).toEqual({
      allowed: false,
      completedTasks: 4,
      requiredTasks: 5,
      totalEligibleTasks: 7,
    });

    expect(evaluateWithdrawalTaskUpgradeRequirement({
      enabled: true,
      completedEligibleTasks: 5,
      totalEligibleTasks: 7,
    })).toEqual({
      allowed: false,
      completedTasks: 5,
      requiredTasks: 6,
      totalEligibleTasks: 7,
    });

    expect(evaluateWithdrawalTaskUpgradeRequirement({
      enabled: true,
      completedEligibleTasks: 6,
      totalEligibleTasks: 7,
    })).toEqual({
      allowed: false,
      completedTasks: 6,
      requiredTasks: 7,
      totalEligibleTasks: 7,
    });

    // All eligible tasks completed -> no longer blocks withdrawals
    expect(evaluateWithdrawalTaskUpgradeRequirement({
      enabled: true,
      completedEligibleTasks: 7,
      totalEligibleTasks: 7,
    })).toEqual({
      allowed: true,
      completedTasks: 7,
      requiredTasks: 7,
      totalEligibleTasks: 7,
    });

    // Zero eligible tasks -> does not deadlock withdrawals
    expect(evaluateWithdrawalTaskUpgradeRequirement({
      enabled: true,
      completedEligibleTasks: 0,
      totalEligibleTasks: 0,
    })).toEqual({
      allowed: true,
      completedTasks: 0,
      requiredTasks: 0,
      totalEligibleTasks: 0,
    });
  });

  test('resolvePrimaryWithdrawalWarning tests both independent task settings, 5-tier priority order, and fixed+upgrade interaction', () => {
    const base = {
      amount: 10,
      minWithdrawal: 5,
      freeWithdrawalEnabled: false,
      freeWithdrawalOverride: null,
      verifiedDeposit: true,
      totalDeposited: 20,
      showNextPlanUpgradeRequirement: false,
      hasNextPlan: false,
    };

    // Priority 1..4 still take precedence over Task Upgrade Requirement
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      amount: 2,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 4,
      completedTasksCount: 0,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 0,
      totalEligibleTasksCount: 8,
    })).toBe('minimum_withdrawal');

    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      verifiedDeposit: false,
      totalDeposited: 0,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 4,
      completedTasksCount: 0,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 0,
      totalEligibleTasksCount: 8,
    })).toBe('deposit_required');

    // Priority 3: Fixed Task Completion Requirement beats Task Upgrade Requirement and Plan Upgrade Requirement
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 4,
      completedTasksCount: 0,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 0,
      totalEligibleTasksCount: 8,
    })).toBe('task_completion_required');

    // Priority 4: Task Upgrade Requirement beats Plan Upgrade Requirement once fixed minimum is satisfied (or OFF)
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 4,
      completedTasksCount: 4,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 4,
      totalEligibleTasksCount: 8,
    })).toBe('task_upgrade_required');

    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: false,
      minimumCompletedTasks: 4,
      completedTasksCount: 1,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 1,
      totalEligibleTasksCount: 8,
    })).toBe('task_upgrade_required');

    // Priority 5: Plan Upgrade Requirement fires once all eligible tasks are completed
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      showNextPlanUpgradeRequirement: true,
      hasNextPlan: true,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 4,
      completedTasksCount: 8,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 8,
      totalEligibleTasksCount: 8,
    })).toBe('next_plan_upgrade');

    // Interaction example with fixed minimum = 4, Task Upgrade Requirement = ON, 7 eligible tasks:
    // 3 completed => fixed minimum 4 required
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 4,
      completedTasksCount: 3,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 3,
      totalEligibleTasksCount: 7,
    })).toBe('task_completion_required');

    // 4 completed => fixed minimum satisfied -> upgrade requirement 5
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 4,
      completedTasksCount: 4,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 4,
      totalEligibleTasksCount: 7,
    })).toBe('task_upgrade_required');

    // 5 completed => upgrade requirement 6
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 4,
      completedTasksCount: 5,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 5,
      totalEligibleTasksCount: 7,
    })).toBe('task_upgrade_required');

    // 7 completed (all eligible tasks) => allowed
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 4,
      completedTasksCount: 7,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 7,
      totalEligibleTasksCount: 7,
    })).toBeNull();

    // Independent setting A: Fixed ON (min 4), Task Upgrade OFF -> 4 completed passes even if 7 eligible exist
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      taskCompletionRequirementEnabled: true,
      minimumCompletedTasks: 4,
      completedTasksCount: 4,
      taskUpgradeRequirementEnabled: false,
      completedEligibleTasksCount: 4,
      totalEligibleTasksCount: 7,
    })).toBeNull();

    // Independent setting B: Fixed OFF (min 4), Task Upgrade ON -> 2 completed (< 7 eligible) blocks with task_upgrade_required
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      taskCompletionRequirementEnabled: false,
      minimumCompletedTasks: 4,
      completedTasksCount: 2,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 2,
      totalEligibleTasksCount: 7,
    })).toBe('task_upgrade_required');

    // Independent setting B completed all eligible -> allowed
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      taskCompletionRequirementEnabled: false,
      minimumCompletedTasks: 4,
      completedTasksCount: 7,
      taskUpgradeRequirementEnabled: true,
      completedEligibleTasksCount: 7,
      totalEligibleTasksCount: 7,
    })).toBeNull();

    // Both OFF -> 0 completed allowed
    expect(resolvePrimaryWithdrawalWarning({
      ...base,
      taskCompletionRequirementEnabled: false,
      minimumCompletedTasks: 4,
      completedTasksCount: 0,
      taskUpgradeRequirementEnabled: false,
      completedEligibleTasksCount: 0,
      totalEligibleTasksCount: 7,
    })).toBeNull();
  });

  test('warning message format matches across Task Completion Required and Task Upgrade Required without literal placeholders', () => {
    // Exact template parity across EN, RU, and ES
    for (const locale of ['en', 'ru', 'es'] as const) {
      expect(translations[locale].task_upgrade_required_desc_one).toBe(
        translations[locale].task_completion_required_desc_one,
      );
      expect(translations[locale].task_upgrade_required_desc).toBe(
        translations[locale].task_completion_required_desc,
      );
    }

    // English prompt examples
    const taskCompletionMsg = formatTaskRequirementMessage(
      translations.en.task_completion_required_desc_one,
      translations.en.task_completion_required_desc,
      10,
      1,
    );
    const taskUpgradeMsg = formatTaskRequirementMessage(
      translations.en.task_upgrade_required_desc_one,
      translations.en.task_upgrade_required_desc,
      2,
      1,
    );

    expect(taskCompletionMsg).toBe('Complete at least 10 tasks to unlock withdrawals (1/10 completed).');
    expect(taskUpgradeMsg).toBe('Complete at least 2 tasks to unlock withdrawals (1/2 completed).');
    expect(taskCompletionMsg).not.toContain('{required}');
    expect(taskCompletionMsg).not.toContain('{completed}');
    expect(taskUpgradeMsg).not.toContain('{required}');
    expect(taskUpgradeMsg).not.toContain('{completed}');

    // Singular count (required = 1, completed = 0) replaces both {required} and {completed} cleanly across all locales
    for (const locale of ['en', 'ru', 'es'] as const) {
      const renderedOne = formatTaskRequirementMessage(
        translations[locale].task_upgrade_required_desc_one,
        translations[locale].task_upgrade_required_desc,
        1,
        0,
      );
      expect(renderedOne).not.toContain('{required}');
      expect(renderedOne).not.toContain('{completed}');
      expect(renderedOne).toContain('0');
      expect(renderedOne).toContain('1');
    }
  });

  test('migration 20261222000000, Edge Functions, Admin UI order & rename, WithdrawScreen warning, and EN/RU/ES translations are wired end-to-end', () => {
    expect(PUBLIC_CATALOG_SELECT_FIELDS.withdrawal_settings).toContain('task_upgrade_requirement_enabled');

    // Latest migration enforces:
    // 1. Minimum Withdrawal -> 2. Deposit Requirement -> 3. Fixed Task Completion -> 4. Task Upgrade -> 5. Plan Upgrade
    const reorderSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261222000000_reorder_withdrawal_requirement_priority.sql'),
      'utf8',
    );
    const sqlMinIdx = reorderSql.indexOf("RETURN jsonb_build_object('error', 'MINIMUM_WITHDRAWAL'");
    const sqlDepIdx = reorderSql.indexOf("RETURN jsonb_build_object('error', 'FREE_MEMBER_BLOCKED')");
    const sqlTaskCompIdx = reorderSql.indexOf("'error', 'TASK_COMPLETION_REQUIRED'");
    const sqlTaskUpgradeIdx = reorderSql.indexOf("'error', 'TASK_UPGRADE_REQUIRED'");
    const sqlPlanUpgradeIdx = reorderSql.indexOf("'error', 'NEXT_PLAN_UPGRADE_REQUIRED'");
    const sqlInsertIdx = reorderSql.indexOf('INSERT INTO withdrawal_requests');
    expect(sqlMinIdx).toBeGreaterThan(-1);
    expect(sqlDepIdx).toBeGreaterThan(sqlMinIdx);
    expect(sqlTaskCompIdx).toBeGreaterThan(sqlDepIdx);
    expect(sqlTaskUpgradeIdx).toBeGreaterThan(sqlTaskCompIdx);
    expect(sqlPlanUpgradeIdx).toBeGreaterThan(sqlTaskUpgradeIdx);
    expect(sqlInsertIdx).toBeGreaterThan(sqlPlanUpgradeIdx);
    expect(reorderSql).toContain('REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC, anon, authenticated;');
    expect(reorderSql).toContain('GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;');

    const publicCatalogSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/public-catalog/index.ts'), 'utf8');
    expect(publicCatalogSrc).toContain('task_upgrade_requirement_enabled: false');

    const adminReadSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'), 'utf8');
    expect(adminReadSrc).toContain('task_upgrade_requirement_enabled');
    expect(adminReadSrc).toContain('taskUpgradeSchemaOutdated');

    const adminWithdrawalActionSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-withdrawal-action/index.ts'), 'utf8');
    expect(adminWithdrawalActionSrc).toContain("body.action === 'update-task-upgrade-requirement'");
    expect(adminWithdrawalActionSrc).toContain('task_upgrade_requirement_enabled: body.enabled');

    const requestWithdrawalSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/request-withdrawal/index.ts'), 'utf8');
    expect(requestWithdrawalSrc).toContain("TASK_UPGRADE_REQUIRED: 'TASK_UPGRADE_REQUIRED'");
    expect(requestWithdrawalSrc).toContain('countEligibleTaskProgress');
    expect(requestWithdrawalSrc).toContain('evaluateWithdrawalTaskUpgradeRequirement');
    expect(requestWithdrawalSrc).toContain("error: 'TASK_UPGRADE_REQUIRED'");
    expect(requestWithdrawalSrc).toContain('totalEligibleTasks');

    // Priority order in request-withdrawal Edge Function precheck:
    // Task Completion Requirement -> Task Upgrade Requirement -> Plan Upgrade Requirement
    const rwTaskCompIdx = requestWithdrawalSrc.indexOf("error: 'TASK_COMPLETION_REQUIRED'");
    const rwTaskUpgradeIdx = requestWithdrawalSrc.indexOf("error: 'TASK_UPGRADE_REQUIRED'");
    const rwUpgradeIdx = requestWithdrawalSrc.indexOf("error: 'NEXT_PLAN_UPGRADE_REQUIRED'");
    expect(rwTaskCompIdx).toBeGreaterThan(-1);
    expect(rwTaskUpgradeIdx).toBeGreaterThan(rwTaskCompIdx);
    expect(rwUpgradeIdx).toBeGreaterThan(rwTaskUpgradeIdx);

    // Admin UI order: Free Withdrawal -> Minimum Withdrawal -> Task Completion Requirement -> Task Upgrade Requirement -> Plan Upgrade Requirement
    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    const freeIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Free Withdrawal</h3>');
    const minIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Minimum Withdrawal</h3>');
    const taskCompIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Task Completion Requirement</h3>');
    const taskUpgradeIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Task Upgrade Requirement</h3>');
    const upgradeIdx = adminScreenSrc.indexOf('<h3 className="text-base font-semibold text-white">Plan Upgrade Requirement</h3>');
    expect(freeIdx).toBeGreaterThan(-1);
    expect(minIdx).toBeGreaterThan(freeIdx);
    expect(taskCompIdx).toBeGreaterThan(minIdx);
    expect(taskUpgradeIdx).toBeGreaterThan(taskCompIdx);
    expect(upgradeIdx).toBeGreaterThan(taskUpgradeIdx);
    expect(adminScreenSrc).toContain('aria-label="Toggle task upgrade requirement"');
    expect(adminScreenSrc).toContain('aria-label="Toggle plan upgrade requirement"');

    const adminApiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/adminApi.ts'), 'utf8');
    expect(adminApiSrc).toContain('updateTaskUpgradeRequirement');
    expect(adminApiSrc).toContain('taskUpgradeSchemaOutdated');

    const apiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/api.ts'), 'utf8');
    expect(apiSrc).toContain("'TASK_UPGRADE_REQUIRED'");
    expect(apiSrc).toContain('task_upgrade_requirement_enabled');
    expect(apiSrc).toContain('taskUpgradeRequired');
    expect(apiSrc).toContain('totalEligibleTasks');

    const withdrawScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/WithdrawScreen.tsx'), 'utf8');
    expect(withdrawScreenSrc).toContain('fetchTasksResult');
    expect(withdrawScreenSrc).toContain('countEligibleTaskProgressClient');
    expect(withdrawScreenSrc).toContain('formatTaskRequirementMessage');
    expect(withdrawScreenSrc).toContain('showTaskUpgradeNotice');
    expect(withdrawScreenSrc).toContain("result.error === 'TASK_UPGRADE_REQUIRED'");
    expect(withdrawScreenSrc).toContain("case 'TASK_COMPLETION_REQUIRED': return t.task_completion_required_title;");
    expect(withdrawScreenSrc).toContain("case 'TASK_UPGRADE_REQUIRED': return t.task_completion_required_title;");
    expect(withdrawScreenSrc).not.toContain('t.task_upgrade_required_title');
    expect(withdrawScreenSrc).toContain('t.next_plan_upgrade_title');

    // Warning render priority in WithdrawScreen: Task Completion -> Task Upgrade -> Plan Upgrade
    const wsTaskCompIdx = withdrawScreenSrc.indexOf('showTaskCompletionNotice ? (');
    const wsTaskUpgradeIdx = withdrawScreenSrc.indexOf('showTaskUpgradeNotice ? (');
    const wsPlanUpgradeIdx = withdrawScreenSrc.indexOf('showNextPlanUpgradeNotice && upgradeNoticeDetails ? (');
    expect(wsTaskCompIdx).toBeGreaterThan(-1);
    expect(wsTaskUpgradeIdx).toBeGreaterThan(wsTaskCompIdx);
    expect(wsPlanUpgradeIdx).toBeGreaterThan(wsTaskUpgradeIdx);

    // Both Task Completion and Task Upgrade sections in WithdrawScreen display t.task_completion_required_title
    const taskCompCard = withdrawScreenSrc.slice(wsTaskCompIdx, wsTaskUpgradeIdx);
    const taskUpgradeCard = withdrawScreenSrc.slice(wsTaskUpgradeIdx, wsPlanUpgradeIdx);
    expect(taskCompCard).toContain('{t.task_completion_required_title}');
    expect(taskUpgradeCard).toContain('{t.task_completion_required_title}');

    // All 3 translations match Task Completion title, use Plan Upgrade Required, and carry {completed}/{required} placeholders
    expect(translations.en.task_completion_required_title).toBe('Task Completion Required');
    expect(translations.en.task_upgrade_required_title).toBe('Task Completion Required');
    expect(translations.en.next_plan_upgrade_title).toBe('Plan Upgrade Required');
    expect(translations.ru.next_plan_upgrade_title).toBe('Требуется повышение тарифа');
    expect(translations.es.next_plan_upgrade_title).toBe('Se requiere mejorar de plan');

    for (const locale of ['en', 'ru', 'es'] as const) {
      expect(translations[locale].task_upgrade_required_title).toBe(
        translations[locale].task_completion_required_title,
      );
      expect(translations[locale].task_upgrade_required_title).not.toContain('Task Upgrade Required');
      expect(translations[locale].next_plan_upgrade_title).not.toContain('Next Plan Upgrade Required');
      expect(translations[locale].task_upgrade_required_desc_one).toContain('{required}');
      expect(translations[locale].task_upgrade_required_desc_one).toContain('{completed}');
      expect(translations[locale].task_upgrade_required_desc).toContain('{required}');
      expect(translations[locale].task_upgrade_required_desc).toContain('{completed}');
    }
  });
});

describe('Referral Wallet Connection Requirement (OFF vs ON, first-time wallet tracking, DB/Backend/UI/i18n)', () => {
  test('helper functions preserve existing behavior when OFF and enforce first-time wallet connection when ON', () => {
    const joinedOnly = {
      id: 'ref-1',
      referrer_id: 'user-main',
      referred_id: 'ref-user-1',
      bonus_paid: false,
      created_at: '2026-12-23T00:00:00Z',
      referred_username: 'joined_only',
      referred_first_name: 'Joined',
      referred_last_name: null,
      referred_verified_deposit: false,
      referred_wallet_address: null,
      referred_first_wallet_connected_at: null,
      referred_total_deposited: 0,
      referred_has_confirmed_deposit: false,
    };

    const depositedNoWallet = {
      ...joinedOnly,
      id: 'ref-2',
      referred_id: 'ref-user-2',
      referred_username: 'dep_no_wallet',
      referred_verified_deposit: true,
      referred_total_deposited: 10,
      referred_has_confirmed_deposit: true,
    };

    const connectedFirstTime = {
      ...joinedOnly,
      id: 'ref-3',
      referred_id: 'ref-user-3',
      referred_username: 'connected_active',
      referred_wallet_address: 'uq_connected_wallet',
      referred_first_wallet_connected_at: '2026-12-23T01:00:00Z',
      referred_verified_deposit: true,
      referred_total_deposited: 15,
      referred_has_confirmed_deposit: true,
    };

    const connectedThenDisconnected = {
      ...joinedOnly,
      id: 'ref-4',
      referred_id: 'ref-user-4',
      referred_username: 'connected_then_disconnected',
      referred_wallet_address: null,
      referred_first_wallet_connected_at: '2026-12-23T00:30:00Z',
      referred_verified_deposit: false,
      referred_total_deposited: 0,
      referred_has_confirmed_deposit: false,
    };

    const allReferrals = [joinedOnly, depositedNoWallet, connectedFirstTime, connectedThenDisconnected];

    // OFF: Existing behavior preserved — all referrals appear and count immediately on join
    expect(isReferralCountedForSetting(joinedOnly, false)).toBe(true);
    expect(isReferralCountedForSetting(depositedNoWallet, false)).toBe(true);
    expect(filterVisibleReferrals(allReferrals, false).map((r) => r.id)).toEqual([
      'ref-1',
      'ref-2',
      'ref-3',
      'ref-4',
    ]);
    expect(countReferralTaskProgress(allReferrals, false)).toEqual({
      totalReferrals: 4,
      depositedReferrals: 2,
    });
    expect(computeClientReferralStats(allReferrals, false)).toEqual({
      total_referrals: 4,
      active_referrals: 2,
    });

    // ON: Only referrals who have connected a wallet for the first time count & appear
    // (including users who connected once and later disconnected)
    expect(hasReferredConnectedWallet(joinedOnly)).toBe(false);
    expect(hasReferredConnectedWallet(depositedNoWallet)).toBe(false);
    expect(hasReferredConnectedWallet(connectedFirstTime)).toBe(true);
    expect(hasReferredConnectedWallet(connectedThenDisconnected)).toBe(true);
    expect(hasProfileConnectedWallet({ wallet_address: null, first_wallet_connected_at: '2026-12-23T00:30:00Z' })).toBe(true);
    expect(hasProfileConnectedWallet({ wallet_address: null, first_wallet_connected_at: null })).toBe(false);

    expect(isReferralCountedForSetting(joinedOnly, true)).toBe(false);
    expect(isReferralCountedForSetting(depositedNoWallet, true)).toBe(false);
    expect(isReferralCountedForSetting(connectedFirstTime, true)).toBe(true);
    expect(isReferralCountedForSetting(connectedThenDisconnected, true)).toBe(true);

    expect(filterVisibleReferrals(allReferrals, true).map((r) => r.id)).toEqual([
      'ref-3',
      'ref-4',
    ]);
    expect(countReferralTaskProgress(allReferrals, true)).toEqual({
      totalReferrals: 2,
      depositedReferrals: 1,
    });
    expect(computeClientReferralStats(allReferrals, true)).toEqual({
      total_referrals: 2,
      active_referrals: 1,
    });

    // Backend shared helpers match
    expect(hasConnectedWalletForReferral({ wallet_address: null, first_wallet_connected_at: null })).toBe(false);
    expect(hasConnectedWalletForReferral({ wallet_address: null, first_wallet_connected_at: '2026-12-23T00:30:00Z' })).toBe(true);
    expect(hasConnectedWalletForReferral({ wallet_address: 'EQAbc', first_wallet_connected_at: null })).toBe(true);

    expect(isReferralCountedForRequirement({ wallet_address: null, first_wallet_connected_at: null }, false)).toBe(true);
    expect(isReferralCountedForRequirement({ wallet_address: null, first_wallet_connected_at: null }, true)).toBe(false);
    expect(isReferralCountedForRequirement({ wallet_address: null, first_wallet_connected_at: '2026-12-23T00:30:00Z' }, true)).toBe(true);

    expect(isReferralRewardEligible({ wallet_address: null, first_wallet_connected_at: null }, false)).toBe(true);
    expect(isReferralRewardEligible({ wallet_address: null, first_wallet_connected_at: null }, true)).toBe(false);
    expect(isReferralRewardEligible({ wallet_address: 'EQAbc', first_wallet_connected_at: '2026-12-23T00:30:00Z' }, true)).toBe(true);
  });

  test('public-catalog schema includes referral_settings with no PII fields', () => {
    expect(PUBLIC_CATALOG_RESOURCES).toContain('referral_settings');
    expect(PUBLIC_CATALOG_SELECT_FIELDS.referral_settings).toBe('id, wallet_connection_required');
    const parsed = parsePublicCatalogRequest({
      initData: 'auth_date=1700000000&hash=abc',
      resource: 'referral_settings',
    });
    expect(parsed.ok).toBe(true);
  });

  test('SQL migration configures referral_settings (default OFF), tracks first_wallet_connected_at permanently, and gates all referral RPCs securely', () => {
    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261223000000_referral_wallet_connection_requirement.sql'),
      'utf8',
    );

    // Table & security
    expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS public.referral_settings');
    expect(migrationSql).toContain('wallet_connection_required boolean NOT NULL DEFAULT false');
    expect(migrationSql).toContain("VALUES (1, false, 'system')");
    expect(migrationSql).toContain('ALTER TABLE public.referral_settings ENABLE ROW LEVEL SECURITY;');
    expect(migrationSql).toContain('REVOKE ALL PRIVILEGES ON TABLE public.referral_settings FROM PUBLIC, anon, authenticated;');

    // Permanent first-time wallet connection tracking
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS first_wallet_connected_at timestamptz DEFAULT NULL');
    expect(migrationSql).toContain('NEW.first_wallet_connected_at := COALESCE(OLD.first_wallet_connected_at, NEW.first_wallet_connected_at, now())');
    expect(migrationSql).toContain('first_wallet_connected_at = COALESCE(v_profile.first_wallet_connected_at, v_now)');

    // RPC enforcement across history, stats, tasks, 15% deposit bonus, and admin user counts
    expect(migrationSql).toContain('CREATE FUNCTION public.get_my_referrals');
    expect(migrationSql).toContain('out_referred_first_wallet_connected_at timestamp with time zone');
    expect(migrationSql).toContain('CREATE FUNCTION public.get_referral_stats');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.complete_task');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.credit_verified_deposit');
    expect(migrationSql).toContain('CREATE OR REPLACE FUNCTION public.admin_list_users');
    expect(migrationSql).toContain('NOT v_wallet_required');
    expect(migrationSql).toContain('rp.first_wallet_connected_at IS NOT NULL');

    // Least privilege function grants
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.get_my_referrals(uuid, bigint) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.get_my_referrals(uuid, bigint) TO service_role;');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.get_referral_stats(uuid, bigint) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.get_referral_stats(uuid, bigint) TO service_role;');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.complete_task(uuid, uuid, bigint, uuid) TO service_role;');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) TO service_role;');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.admin_list_users(text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.admin_list_users(text, text, text, integer, integer) TO service_role;');
  });

  test('Edge Functions and Frontend wire Admin toggle, Referral History, Referral Tasks, and EN/RU/ES translations consistently', () => {
    const adminReferralActionSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-referral-action/index.ts'),
      'utf8',
    );
    expect(adminReferralActionSrc).toContain('isAdminAuthorized(req)');
    expect(adminReferralActionSrc).toContain("body.action === 'update-wallet-connection-requirement'");
    expect(adminReferralActionSrc).toContain("typeof body.enabled !== 'boolean'");
    expect(adminReferralActionSrc).toContain('wallet_connection_required: body.enabled');

    const adminReadSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'),
      'utf8',
    );
    expect(adminReadSrc).toContain("if (resource === 'referral-settings')");
    expect(adminReadSrc).toContain("if (resource === 'user-referrals')");
    expect(adminReadSrc).toContain("if (resource === 'referrals')");
    expect(adminReadSrc).toContain('getReferralWalletConnectionRequired');
    expect(adminReadSrc).toContain('countQualifiedReferrals');
    expect(adminReadSrc).toContain('hasConnectedWalletForReferral');

    const publicCatalogSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/public-catalog/index.ts'),
      'utf8',
    );
    expect(publicCatalogSrc).toContain("parsed.resource === 'referral_settings'");
    expect(publicCatalogSrc).toContain('wallet_connection_required: false');

    const adminScreenSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/screens/AdminScreen.tsx'),
      'utf8',
    );
    expect(adminScreenSrc).toContain('fetchReferralSettings');
    expect(adminScreenSrc).toContain('updateReferralWalletConnectionRequirement');
    expect(adminScreenSrc).toContain('Referral Wallet Connection Requirement');
    expect(adminScreenSrc).toContain('aria-label="Toggle referral wallet connection requirement"');

    const adminHistorySrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/AdminReferralHistory.tsx'),
      'utf8',
    );
    expect(adminHistorySrc).toContain('walletConnectionRequired');

    const referralsScreenSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/screens/ReferralsScreen.tsx'),
      'utf8',
    );
    expect(referralsScreenSrc).toContain('fetchReferralDisplaySettings');
    expect(referralsScreenSrc).toContain('filterVisibleReferrals');
    expect(referralsScreenSrc).toContain('t.referral_wallet_requirement_title');
    expect(referralsScreenSrc).toContain('t.referral_wallet_requirement_notice');
    expect(referralsScreenSrc).toContain('{walletConnectionRequired && (');
    expect(referralsScreenSrc).toContain('<Wallet size={16} className="text-xvn-volt flex-shrink-0 mt-0.5" />');
    expect(referralsScreenSrc).toContain('text-xvn-silver/80 mt-0.5 leading-relaxed break-words');
    expect(referralsScreenSrc).not.toContain('bg-amber-500/10 border border-amber-500/25');

    const tasksScreenSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/screens/TasksScreen.tsx'),
      'utf8',
    );
    expect(tasksScreenSrc).toContain('fetchReferralDisplaySettings');
    expect(tasksScreenSrc).toContain('countReferralTaskProgress');
    expect(tasksScreenSrc).toContain('t.referral_wallet_required_task_hint');

    expect(translations.en.referral_wallet_requirement_title).toBe('Referral Wallet Requirement');
    expect(translations.en.referral_wallet_requirement_notice).toBe(
      'Only referrals who connect a wallet for the first time will appear in Referral History and count toward referral tasks and rewards.',
    );

    for (const locale of ['en', 'ru', 'es'] as const) {
      expect(translations[locale].referral_wallet_requirement_title.trim().length).toBeGreaterThan(5);
      expect(translations[locale].referral_wallet_requirement_notice.trim().length).toBeGreaterThan(10);
      expect(translations[locale].referral_wallet_required_task_hint.trim().length).toBeGreaterThan(10);
    }
  });
});

describe('12-Language AUREVIX i18n System & Dynamic Localization', () => {
  const EXPECTED_ORDER: LangCode[] = [
    'en',
    'ru',
    'es',
    'hi',
    'id',
    'pt-BR',
    'fr',
    'vi',
    'de',
    'uk',
    'tr',
    'bn',
  ];

  test('supports exactly the 12 required languages in exact order', () => {
    expect(languages.map((l) => l.code)).toEqual(EXPECTED_ORDER);
    expect(languages).toHaveLength(12);
    expect(Object.keys(translations)).toEqual(EXPECTED_ORDER);
    expect(Object.keys(faqTranslations)).toEqual(EXPECTED_ORDER);
  });

  test('every language defines every translation key cleanly with matching placeholders and zero legacy branding', () => {
    const enEntries = Object.entries(translations.en);
    const placeholderRegex = /\{[a-zA-Z0-9_]+\}/g;

    for (const code of EXPECTED_ORDER) {
      const dict = translations[code];
      expect(Object.keys(dict).sort()).toEqual(Object.keys(translations.en).sort());

      for (const [key, enVal] of enEntries) {
        const val = dict[key as keyof typeof dict];
        expect(typeof val).toBe('string');
        expect(val.trim().length).toBeGreaterThan(0);
        expect(val.toLowerCase()).not.toContain('mintrix');

        const enVars = Array.from(new Set(enVal.match(placeholderRegex) ?? [])).sort();
        const valVars = Array.from(new Set(val.match(placeholderRegex) ?? [])).sort();
        expect(valVars).toEqual(enVars);
      }
    }
  });

  test('FAQ translations cover all 18 entries across all 12 languages with valid placeholders', () => {
    const baseFaqs = faqTranslations.en;
    expect(baseFaqs).toHaveLength(18);

    for (const code of EXPECTED_ORDER) {
      const faqs = faqTranslations[code];
      expect(faqs).toHaveLength(baseFaqs.length);
      faqs.forEach((item, idx) => {
        expect(item.q.trim().length).toBeGreaterThan(2);
        expect(item.a.trim().length).toBeGreaterThan(5);
        expect(item.a.includes('{mining_plans}')).toBe(baseFaqs[idx].a.includes('{mining_plans}'));
        expect(item.a.includes('{minimum}')).toBe(baseFaqs[idx].a.includes('{minimum}'));
      });
    }
  });

  test('resolveSupportedLang maps browser and Telegram codes accurately across all 12 languages', () => {
    expect(resolveSupportedLang('en-US')).toBe('en');
    expect(resolveSupportedLang('ru-RU')).toBe('ru');
    expect(resolveSupportedLang('es-419')).toBe('es');
    expect(resolveSupportedLang('hi-IN')).toBe('hi');
    expect(resolveSupportedLang('id-ID')).toBe('id');
    expect(resolveSupportedLang('pt-BR')).toBe('pt-BR');
    expect(resolveSupportedLang('pt')).toBe('pt-BR');
    expect(resolveSupportedLang('fr-CA')).toBe('fr');
    expect(resolveSupportedLang('vi-VN')).toBe('vi');
    expect(resolveSupportedLang('de-DE')).toBe('de');
    expect(resolveSupportedLang('uk-UA')).toBe('uk');
    expect(resolveSupportedLang('tr-TR')).toBe('tr');
    expect(resolveSupportedLang('bn-BD')).toBe('bn');
    expect(resolveSupportedLang('ja')).toBeNull();
    expect(resolveSupportedLang('')).toBeNull();
  });

  test('dynamic translators, plan names/descriptions, FAQ mining plans, locales, and countdowns work in all 12 languages', () => {
    const samplePlans = [
      {
        id: 'p1',
        name: 'Starter',
        description: 'Great for beginners',
        price: 5,
        mining_rate: 0.05,
        daily_roi: 10,
        icon: 'rocket',
        is_active: true,
        sort_order: 1,
        duration_days: 30,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];

    for (const code of EXPECTED_ORDER) {
      const t = translations[code];
      expect(getLocaleTag(code).length).toBeGreaterThanOrEqual(4);

      const freeName = getPlanName('Free Plan', code);
      expect(freeName.trim().length).toBeGreaterThan(0);
      if (code !== 'en') {
        expect(freeName).not.toBe('Free Plan');
        expect(getPlanDescription('Starter cloud mining', code)).not.toBe('Starter cloud mining');
        expect(getPlanDescription('Basic auto-mining for all members', code)).not.toBe('Basic auto-mining for all members');
        expect(translateTaskText({ title: 'Join XEVION Announcements', description: 'Stay updated with official XEVION news' }, t).title).not.toBe('Join XEVION Announcements');
        expect(translateApiError('Insufficient AVX balance', t)).not.toBe('Insufficient AVX balance');
        expect(translateTransactionType('withdraw', t)).not.toBe('Withdraw');
        expect(translateTransactionType('deposit', t).trim().length).toBeGreaterThan(0);
        expect(translateTransactionStatus('pending', t)).not.toBe('Pending');
        expect(translateTransactionDescription('Daily login bonus', t, code)).not.toBe('Daily login bonus');
        expect(translateNotificationTitle('Deposit Confirmed', t)).not.toBe('Deposit Confirmed');
        expect(translateNotificationMessage('Mining Plan Activated', 'Your Gold mining plan is active and mining has started.', t, code)).not.toBe('Your Gold mining plan is active and mining has started.');
      }

      const faqAnswer = formatFaqMiningPlansAnswer(samplePlans, code, t.faq_plans_loading, t.faq_plans_unavailable);
      expect(faqAnswer).toContain('5 TON');
      expect(faqAnswer).toContain('10%');

      expect(formatCountdownLocalized(90_000_000, t).trim().length).toBeGreaterThan(2);
      expect(t.task_upgrade_required_title).toBe(t.task_completion_required_title);
    }
  });

  test('FAQ labels are properly localized across all 12 languages and paid withdrawal txHash & API errors localize cleanly', () => {
    expect(translations.en.faq).toBe('FAQ');
    expect(translations.en.faq_title).toBe('FAQ');

    for (const code of EXPECTED_ORDER) {
      const t = translations[code];
      expect(t.faq.trim().length).toBeGreaterThan(0);
      expect(t.faq_title.trim().length).toBeGreaterThan(0);
      if (code !== 'en') {
        expect(t.faq).not.toBe('FAQ');
        expect(t.faq_title).not.toBe('FAQ');
      }

      expect(t.wd_chat_paid_3).toContain('{txHash}');
      expect(translateApiError('Request could not be completed', t)).toBe(t.err_load_failed);
      expect(translateApiError('Open XEVION in Telegram to continue.', t)).toBe(t.err_telegram_feature);
      expect(translateApiError('Telegram session is invalid or expired', t)).toBe(t.wd_err_identity);
      expect(translateApiError('Telegram verification service is unavailable', t)).toBe(t.err_verification_unavailable);
      expect(translateApiError('Telegram account could not be verified', t)).toBe(t.verification_failed);
      expect(translateApiError('Amount must be positive', t)).toBe(t.wd_err_amount_invalid);
      expect(translateApiError('Transaction hash required', t)).toBe(t.tx_failed);
    }

    const notificationsSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/NotificationsScreen.tsx'), 'utf8');
    expect(notificationsSrc).toContain('\\{txHash\\}');

    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    const adminReferralSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/AdminReferralHistory.tsx'), 'utf8');
    expect(adminScreenSrc).not.toContain('useLanguage');
    expect(adminReferralSrc).not.toContain('useLanguage');
  });

  test('automatic mining and Spin & Win FAQ entries reflect updated wording across all 12 languages without duplicates', () => {
    expect(faqTranslations.en[2].q).toBe('How does automatic mining work?');
    expect(faqTranslations.en[2].a).toBe(
      'Mining runs automatically while your TON wallet is connected. Your rate comes from your active plan; accounts without a paid plan use the Free plan rate of 0.05 AVX per day. Mining continues to accumulate while your TON wallet remains connected, even when you leave the app. Your accumulated earnings are credited when you return to the app.',
    );
    expect(faqTranslations.en[15].q).toBe('How does Spin & Win work?');
    expect(faqTranslations.en[15].a).toBe(
      'You receive one regular spin per day. The wheel selects a prize from the available AVX rewards and credits it to your account. Bonus spins, when available, can be used in addition to the regular daily spin — claim them from the Spin screen when a grant appears, and each bonus spin is marked in Spin History. Spin History shows each result, whether it was a bonus spin, and its credit status.',
    );

    const removedSpinPhrases = [
      'special spin access',
      'big-tier prize',
      'специальный доступ',
      'гарантирующий крупный приз',
      'acceso especial',
      'विशेष स्पिन एक्सेस',
      'akses putaran khusus',
      'acesso especial',
      'accès spécial',
      'quyền quay đặc biệt',
      'besonderen Zugang',
      'спеціальний доступ',
      'özel erişim',
      'বিশেষ স্পিন অ্যাক্সেস',
    ];

    const removedMiningPhrases = [
      'live estimate',
      'elapsed mining time',
      'примерную оценку',
      'следующем клейме',
      'estimación en vivo',
      'लाइव अनुमान',
      'perkiraan langsung',
      'estimativa ao vivo',
      'estimation en direct',
      'ước tính trực tiếp',
      'Live-Schätzung',
      'живу оцінку',
      'canlı bir tahmin',
      'লাইভ অনুমান',
    ];

    for (const code of EXPECTED_ORDER) {
      const faqs = faqTranslations[code];
      expect(faqs).toHaveLength(faqTranslations.en.length);
      const uniqueQuestions = new Set(faqs.map((item) => item.q));
      expect(uniqueQuestions.size).toBe(faqs.length);

      const miningFaq = faqs[2];
      const spinFaq = faqs[15];
      expect(miningFaq.a).toMatch(/0\.05 AVX|০\.০৫ AVX/);
      for (const phrase of removedMiningPhrases) {
        expect(miningFaq.a.toLowerCase()).not.toContain(phrase.toLowerCase());
      }
      for (const phrase of removedSpinPhrases) {
        expect(spinFaq.a.toLowerCase()).not.toContain(phrase.toLowerCase());
      }
    }
  });

  test('wallet and tasks FAQ entries reflect updated wording across all 12 languages without duplicates', () => {
    expect(faqTranslations.en[11].q).toBe('What wallet can I use?');
    expect(faqTranslations.en[11].a).toBe(
      'Use a TON-compatible wallet that supports TON Connect, such as Tonkeeper, MyTonWallet, or another compatible wallet. Your connected wallet is used for TON deposits and withdrawal requests.',
    );
    expect(faqTranslations.en[16].q).toBe('What are tasks?');
    expect(faqTranslations.en[16].a).toBe(
      'Tasks are activities published by XEVION, such as joining our official channel @XevionNetwork or completing a social action. Open the Tasks section to view available tasks, follow the provided link when required, and claim the displayed AVX or TON reward. Channel-join tasks are verified automatically, so you must actually join the channel before the reward can be credited. Once completed, a task is marked as completed and cannot be claimed again.',
    );

    const removedWalletSwapPhrases = [
      'swaps',
      'обмена',
      'intercambios',
      'स्वैप',
      'swap',
      'trocas',
      'échanges',
      'hoán đổi',
      'Tauschvorgänge',
      'обміну',
      'takas',
      'সোয়াপ',
    ];

    for (const code of EXPECTED_ORDER) {
      const faqs = faqTranslations[code];
      expect(faqs).toHaveLength(faqTranslations.en.length);
      const walletFaq = faqs[11];
      const tasksFaq = faqs[16];

      expect(walletFaq.a).toMatch(/TON[- ]Connect/);
      for (const phrase of removedWalletSwapPhrases) {
        expect(walletFaq.a.toLowerCase()).not.toContain(phrase.toLowerCase());
      }

      expect(tasksFaq.a).toContain('@XevionNetwork');
      expect(tasksFaq.a).toContain('AVX');
      expect(tasksFaq.a).toContain('TON');
    }
  });

  test('SwapScreen unavailable notice uses unified XEVION notice banner styling matching ReferralsScreen, keeps AlertCircle icon, and works in Dark & Light modes', () => {
    const swapScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/SwapScreen.tsx'), 'utf8');
    const referralsScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/ReferralsScreen.tsx'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8');

    expect(referralsScreenSrc).toContain('xvn-notice-banner flex items-start gap-2.5');
    expect(swapScreenSrc).toContain('xvn-notice-banner mb-5 flex items-start gap-2.5');
    expect(swapScreenSrc).toContain('gap-2.5');
    expect(swapScreenSrc).toContain('<AlertCircle size={16} className="text-xvn-volt flex-shrink-0 mt-0.5" />');
    expect(swapScreenSrc).toContain('<p className="text-xs font-semibold text-xvn-volt break-words">{t.swap_disabled_title}</p>');
    expect(swapScreenSrc).toContain('<p className="text-[11px] text-xvn-silver/80 mt-0.5 leading-relaxed break-words">{t.swap_disabled_notice}</p>');
    expect(swapScreenSrc.indexOf('{t.swap_disabled_title}')).toBeLessThan(swapScreenSrc.lastIndexOf('{t.swap_disabled_notice}'));

    expect(cssSrc).toContain('.xvn-notice-banner');
    expect(cssSrc).toContain('html.light .xvn-notice-banner');
    expect(cssSrc).toContain('html:not(.light) .text-xvn-volt');
    expect(cssSrc).toContain('html:not(.light) .text-xvn-silver\\/80');
    expect(cssSrc).toContain('html.light .text-xvn-volt');
    expect(cssSrc).toContain('html.light .text-xvn-silver\\/80');

    expect(translations.en.swap_disabled_title).toBe('Swap Coming Soon');
    expect(translations.en.swap_disabled_notice).toBe('Swaps are temporarily unavailable. Coming soon!');
    for (const code of EXPECTED_ORDER) {
      expect(translations[code].swap_disabled_title.trim().length).toBeGreaterThan(2);
      expect(translations[code].swap_disabled_notice.trim().length).toBeGreaterThan(5);
    }
  });
});

describe('Final production-readiness audit invariants', () => {
  const EXPECTED_ORDER = languages.map((item) => item.code);

  test('every deployed Supabase Edge Function declares verify_jwt = false in supabase/config.toml', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const functionsDir = path.join(process.cwd(), 'supabase/functions');
    const functionNames = fs
      .readdirSync(functionsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== '_shared')
      .map((entry) => entry.name)
      .sort();

    const configToml = fs.readFileSync(path.join(process.cwd(), 'supabase/config.toml'), 'utf8');
    for (const fnName of functionNames) {
      expect(configToml).toMatch(new RegExp(`\\[functions\\.${fnName}\\]\\s*\\nverify_jwt\\s*=\\s*false`));
    }
  });

  test('dynamic SQL transaction descriptions and notification payloads localize across all non-English languages', () => {
    for (const code of EXPECTED_ORDER) {
      const t = translations[code];
      const localizedDeposit = translateTransactionDescription('Verified TON deposit', t, code);
      const localizedPlan = translateTransactionDescription('Mining plan purchase: Gold', t, code);
      const localizedRefTx = translateTransactionDescription('15% referral bonus from deposit', t, code);
      const localizedTaskTx = translateTransactionDescription('Task: Follow XEVION on X', t, code);
      const localizedSwap1 = translateTransactionDescription('Swap AVX->TON', t, code);
      const localizedSwap2 = translateTransactionDescription('Swap TON->AVX', t, code);
      const localizedDailyTx = translateTransactionDescription('Daily reward - Day 3', t, code);
      const localizedSpinTx = translateTransactionDescription('Spin & Win reward', t, code);

      const localizedRefTitle = translateNotificationTitle('Referral Reward Credited', t);
      const localizedWdTitle = translateNotificationTitle('📥 Withdrawal Request Received', t);
      const localizedDepositBody = translateNotificationMessage(
        'Deposit Confirmed',
        'Your deposit of 10.0000 TON has been verified on the TON blockchain and credited to your balance.',
        t,
        code,
      );
      const localizedRefBody = translateNotificationMessage(
        'Referral Reward Credited',
        '@alice made an eligible deposit and your 15% referral reward of 1.5000 TON has been credited to your balance.',
        t,
        code,
      );
      const localizedSupportBody = translateNotificationMessage(
        '💬 New Support Reply',
        'The XEVION Support Team has replied to your message.',
        t,
        code,
      );

      expect(localizedDepositBody).toContain('10.0000');
      expect(localizedRefBody).toContain('1.5000');
      expect(localizedDailyTx).toContain('3');

      if (code !== 'en') {
        expect(localizedDeposit).not.toBe('Verified TON deposit');
        expect(localizedPlan).not.toBe('Mining plan purchase: Gold');
        expect(localizedRefTx).not.toBe('15% referral bonus from deposit');
        expect(localizedTaskTx).not.toBe('Task: Follow XEVION on X');
        expect(localizedSwap1).not.toBe('Swap AVX->TON');
        expect(localizedSwap2).not.toBe('Swap TON->AVX');
        expect(localizedDailyTx).not.toBe('Daily reward - Day 3');
        expect(localizedSpinTx).not.toBe('Spin & Win reward');
        expect(localizedRefTitle).not.toBe('Referral Reward Credited');
        expect(localizedWdTitle).not.toBe('Withdrawal Request Received');
        expect(localizedDepositBody).not.toContain('has been verified on the TON blockchain');
        expect(localizedRefBody).not.toContain('made an eligible deposit');
        expect(localizedSupportBody).not.toBe('The XEVION Support Team has replied to your message.');
      }
    }
  });

  test('initTelegram resolves active Light or Dark theme colors instead of forcing hardcoded dark color', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const telegramSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/telegram.ts'), 'utf8');
    expect(telegramSrc).not.toContain('#0a0e27');
    expect(telegramSrc).toContain('#F4F7FA');
    expect(telegramSrc).toContain('#080B10');
  });

  test('ALREADY_PROCESSING deposits return pending without HTTP 500 or failed monitor retries while preserving legitimate pending retries', () => {
    expect(isAlreadyProcessingDepositError('ALREADY_PROCESSING')).toBe(true);
    expect(isAlreadyProcessingDepositError('ALREADY_CREDITED')).toBe(false);
    expect(isTerminalDepositCreditError('ALREADY_PROCESSING')).toBe(false);

    // HTTP 200 pending ALREADY_PROCESSING must stay pending (not failed) in monitor and UI helpers
    expect(
      classifyDepositMonitorOutcome(true, 200, {
        status: 'pending',
        message: 'This transaction is already being processed',
      }),
    ).toEqual({
      outcome: 'pending',
      message: 'This transaction is already being processed',
    });

    // Even if a legacy/mixed payload carries ALREADY_PROCESSING, do not mark as failed retry
    expect(
      classifyDepositMonitorOutcome(false, 500, {
        status: 'pending',
        error: 'ALREADY_PROCESSING',
      }),
    ).toEqual({
      outcome: 'pending',
      message: 'This transaction is already being processed',
    });

    // Legitimate unconfirmed pending retry remains pending
    expect(
      classifyDepositMonitorOutcome(true, 200, {
        status: 'pending',
        message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.',
      }),
    ).toEqual({
      outcome: 'pending',
      message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.',
    });

    // Confirmed and genuine failures still classify accurately
    expect(
      classifyDepositMonitorOutcome(true, 200, { status: 'confirmed', amount: 10 }),
    ).toEqual({
      outcome: 'confirmed',
      message: 'Confirmed',
    });
    expect(
      classifyDepositMonitorOutcome(false, 500, {
        status: 'pending',
        error: 'Deposit processing temporarily unavailable',
      }),
    ).toEqual({
      outcome: 'failed',
      message: 'Deposit processing temporarily unavailable',
    });
    expect(
      classifyDepositMonitorOutcome(false, 400, {
        status: 'failed',
        error: 'Deposit amount is below the required minimum.',
      }),
    ).toEqual({
      outcome: 'failed',
      message: 'Deposit amount is below the required minimum.',
    });

    const verifyDepositSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/verify-deposit/index.ts'),
      'utf8',
    );
    const alreadyProcessingMatches = verifyDepositSrc.match(/isAlreadyProcessingDepositError\(msg\)/g) ?? [];
    expect(alreadyProcessingMatches.length).toBe(2);
    expect(verifyDepositSrc).toContain(
      "return jsonResponse({ status: 'pending', message: 'This transaction is already being processed' });",
    );

    const monitorSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/process-pending-deposits/index.ts'),
      'utf8',
    );
    expect(monitorSrc).toContain('classifyDepositMonitorOutcome(');

    const adminUserActionSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-user-action/index.ts'),
      'utf8',
    );
    expect(adminUserActionSrc).toContain('isAlreadyProcessingDepositError(rawMessage)');

    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261223000000_referral_wallet_connection_requirement.sql'),
      'utf8',
    );
    const creditStart = migrationSql.indexOf('CREATE OR REPLACE FUNCTION public.credit_verified_deposit');
    const creditSql = migrationSql.slice(creditStart);
    expect(creditSql.indexOf('WHERE profile_id = p_profile_id AND tx_hash = p_tx_hash')).toBeLessThan(
      creditSql.indexOf("RETURN jsonb_build_object('error', 'ALREADY_PROCESSING'"),
    );
  });

  test('all Edge Functions are configured in supabase/config.toml', () => {
    const fnDirs = fs
      .readdirSync(path.join(process.cwd(), 'supabase/functions'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== '_shared')
      .map((entry) => entry.name)
      .sort();
    const configToml = fs.readFileSync(path.join(process.cwd(), 'supabase/config.toml'), 'utf8');

    expect(fnDirs.length).toBe(23);
    for (const fnName of fnDirs) {
      expect(configToml).toContain(`[functions.${fnName}]`);
    }
  });

  test('Bonus Spins Granted Telegram and In-App notifications convert deadlines to recipient local time in 12-hour AM/PM format without UTC across timezones and languages', () => {
    const isoDeadline = '2026-12-02T15:18:00.000Z';
    const sqlDeadline = '2026-12-02 15:18 UTC';
    const inAppRawSingular = `You received 1 bonus spin. Claim them before ${sqlDeadline}.`;
    const inAppRawPlural = `You received 3 bonus spins. Claim them before ${sqlDeadline}.`;
    const inAppRawAnytime = 'You received 2 bonus spins. Claim them anytime from Spin & Win.';

    expect(parseBonusSpinDeadline(sqlDeadline)?.toISOString()).toBe(isoDeadline);
    expect(parseBackendBonusSpinDeadline(sqlDeadline)?.toISOString()).toBe(isoDeadline);
    expect(isValidIanaTimeZone('Asia/Karachi')).toBe(true);
    expect(isValidBackendIanaTimeZone('America/New_York')).toBe(true);
    expect(isValidIanaTimeZone('Not/A_Zone')).toBe(false);
    expect(normalizeClientTimeZone('  Europe/London  ')).toBe('Europe/London');
    expect(normalizeClientTimeZone('Invalid/Zone')).toBeNull();

    const timeZoneExpectations: Array<{ tz: string; expectedDeadline: string; inputIso?: string; inputSql?: string }> = [
      { tz: 'Asia/Karachi', expectedDeadline: 'Dec 2, 2026, 08:18 PM' },
      { tz: 'Asia/Kolkata', expectedDeadline: 'Dec 2, 2026, 08:48 PM' },
      { tz: 'America/New_York', expectedDeadline: 'Dec 2, 2026, 10:18 AM' },
      { tz: 'America/Los_Angeles', expectedDeadline: 'Dec 2, 2026, 07:18 AM' },
      { tz: 'Europe/London', expectedDeadline: 'Dec 2, 2026, 03:18 PM' },
      { tz: 'Asia/Tokyo', expectedDeadline: 'Dec 3, 2026, 12:18 AM' },
      { tz: 'Pacific/Auckland', expectedDeadline: 'Dec 3, 2026, 04:18 AM' },
      { tz: 'UTC', expectedDeadline: 'Dec 2, 2026, 03:18 PM' },
      {
        tz: 'Asia/Karachi',
        inputIso: '2026-12-02T20:15:00Z',
        inputSql: '2026-12-02 20:15 UTC',
        expectedDeadline: 'Dec 3, 2026, 01:15 AM',
      },
      {
        tz: 'UTC',
        inputIso: '2026-12-02T00:05:00Z',
        inputSql: '2026-12-02 00:05 UTC',
        expectedDeadline: 'Dec 2, 2026, 12:05 AM',
      },
    ];

    for (const item of timeZoneExpectations) {
      const targetIso = item.inputIso ?? isoDeadline;
      const targetSql = item.inputSql ?? sqlDeadline;
      const backendFormatted = formatBackendBonusSpinLocalDeadline(targetIso, item.tz);
      const frontendFormatted = formatBonusSpinLocalDeadline(targetSql, item.tz);

      expect(backendFormatted).toBe(item.expectedDeadline);
      expect(frontendFormatted).toBe(item.expectedDeadline);
      expect(backendFormatted).not.toContain('UTC');
      expect(backendFormatted).toMatch(/\b(AM|PM)$/);

      const telegramSingular = formatBonusSpinTelegramMessage({
        amount: 1,
        claimDeadline: targetIso,
        recipientTimeZone: item.tz,
      });
      const inAppSingular = translateNotificationMessage(
        'Bonus Spins Available',
        `You received 1 bonus spin. Claim them before ${targetSql}.`,
        translations.en,
        'en',
        item.tz,
      );

      expect(telegramSingular).toBe([
        '<b>🎁 Bonus Spins Available</b>',
        '',
        'You received <b>1</b> bonus spin from XEVION.',
        `⏳ Claim by <b>${item.expectedDeadline}</b>.`,
        '',
        'Tap below to claim your bonus and use it in Pulse Wheel.',
      ].join('\n'));
      expect(inAppSingular).toBe(`You received 1 bonus spin. Claim them before ${item.expectedDeadline}.`);
      expect(telegramSingular).not.toContain('UTC');
      expect(inAppSingular).not.toContain('UTC');
      expect(telegramSingular).toContain(item.expectedDeadline);
      expect(inAppSingular).toContain(item.expectedDeadline);
    }

    const telegramPlural = formatBonusSpinTelegramMessage({
      amount: 3,
      claimDeadline: isoDeadline,
      recipientTimeZone: 'Asia/Karachi',
    });
    expect(telegramPlural).toContain('You received <b>3</b> bonus spins from XEVION.');
    expect(telegramPlural).toContain('⏳ Claim by <b>Dec 2, 2026, 08:18 PM</b>.');

    const telegramAnytime = formatBonusSpinTelegramMessage({
      amount: 2,
      claimDeadline: null,
      recipientTimeZone: 'Asia/Karachi',
    });
    expect(telegramAnytime).toContain('♾️ Claim anytime from Pulse Wheel.');
    expect(telegramAnytime).not.toContain('UTC');

    for (const lang of EXPECTED_ORDER) {
      const t = translations[lang];
      const localizedDeadline = translateNotificationMessage(
        'Bonus Spins Available',
        inAppRawPlural,
        t,
        lang,
        'America/New_York',
      );
      const localizedAnytime = translateNotificationMessage(
        'Bonus Spins Available',
        inAppRawAnytime,
        t,
        lang,
        'America/New_York',
      );
      expect(localizedDeadline).toContain('Dec 2, 2026, 10:18 AM');
      expect(localizedDeadline).toContain('3');
      expect(localizedDeadline).not.toContain('UTC');
      expect(localizedAnytime).toContain('2');
      expect(localizedAnytime).not.toContain('UTC');
    }

    expect(
      translateNotificationMessage('Bonus Spins Available', inAppRawSingular, translations.en, 'en', 'Asia/Karachi'),
    ).toBe('You received 1 bonus spin. Claim them before Dec 2, 2026, 08:18 PM.');
    expect(
      translateNotificationMessage('Bonus Spins Available', inAppRawPlural, translations.en, 'en', 'Asia/Karachi'),
    ).toBe('You received 3 bonus spins. Claim them before Dec 2, 2026, 08:18 PM.');

    // Verify Dark Mode, Light Mode, backend timezone sync, and unchanged DB expiry/claim logic
    const notificationsScreenSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/screens/NotificationsScreen.tsx'),
      'utf8',
    );
    const cssSrc = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8');
    const adminUserActionSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-user-action/index.ts'),
      'utf8',
    );
    const verifyAuthSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/verify-auth/index.ts'),
      'utf8',
    );
    const manageNotificationsSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/manage-notifications/index.ts'),
      'utf8',
    );

    expect(notificationsScreenSrc).toContain('notification-item-read');
    expect(notificationsScreenSrc).toContain('xvn-desk-panel border-xvn-teal/40');
    expect(notificationsScreenSrc).not.toContain('glass-card');
    expect(notificationsScreenSrc).toContain('getClientTimeZone() ?? profile?.timezone ?? null');
    expect(cssSrc).toContain('html.light .notification-item');
    expect(cssSrc).toContain('html.light .notification-item-read .notification-message');
    expect(cssSrc).toContain('html.light .notification-item:not(.notification-item-read) .notification-message');
    const bonusSpinTelegramSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/_shared/bonusSpinTelegram.ts'),
      'utf8',
    );
    expect(adminUserActionSrc).toContain('buildBonusSpinTelegramPayload(');
    expect(bonusSpinTelegramSrc).toContain('formatBonusSpinTelegramMessage(');
    expect(adminUserActionSrc).not.toContain('UTC');
    expect(verifyAuthSrc).toContain('normalizeClientTimeZone(');
    expect(manageNotificationsSrc).toContain('normalizeClientTimeZone(');
  });

  test('Batched Chat-only All users notifications paginate without skips, prevent duplicates, and preserve formatting', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    expect(NOTIFICATION_BATCH_SIZE).toBe(250);

    // 1. Keyset cursor slicing across large datasets (>250, exact 250, remainder) -> zero skipped or duplicate users
    const allUsers = Array.from({ length: 610 }, (_, idx) => ({
      id: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      tg_id: 10_000 + idx,
    }));

    const deliveredIds: string[] = [];
    let cursor: string | null = null;
    let batchRuns = 0;
    while (true) {
      batchRuns += 1;
      const filtered = cursor === null
        ? allUsers
        : allUsers.filter((u) => u.id > cursor!);
      const fetched = filtered.slice(0, NOTIFICATION_BATCH_SIZE + 1);
      const page = sliceKeysetBatchPage(fetched, NOTIFICATION_BATCH_SIZE);
      deliveredIds.push(...page.rows.map((u) => u.id));
      if (!page.hasMore || !page.nextCursor) break;
      cursor = page.nextCursor;
    }

    expect(batchRuns).toBe(3); // 250 + 250 + 110
    expect(deliveredIds).toEqual(allUsers.map((u) => u.id));
    expect(new Set(deliveredIds).size).toBe(610);

    // Exact multiple of batchSize (250) should NOT set hasMore = true
    const exactPage = sliceKeysetBatchPage(allUsers.slice(0, NOTIFICATION_BATCH_SIZE), NOTIFICATION_BATCH_SIZE);
    expect(exactPage.rows.length).toBe(NOTIFICATION_BATCH_SIZE);
    expect(exactPage.hasMore).toBe(false);
    expect(exactPage.nextCursor).toBeNull();

    // 2. Deterministic idempotency keys
    expect(buildNotificationEventKey('camp-1', 'user-1')).toBe('campaign:camp-1:user-1');
    expect(buildNotificationBatchKey('send-1', null)).toBe('send-1:all:start');
    expect(buildNotificationBatchKey('send-1', 'user-250')).toBe('send-1:all:user-250');

    // 3. Preserves exact Chat-only Telegram payload format & HTML escaping
    expect(
      formatAnnouncementTelegramPayload({
        title: 'Maintenance <Alert>',
        message: 'Check balances & claim rewards.',
        appUrl: 'https://xevion-network.pages.dev',
      }),
    ).toEqual({
      text: '<b>Maintenance &lt;Alert&gt;</b>\n\nCheck balances &amp; claim rewards.',
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[
          { text: 'Open XEVION', web_app: { url: 'https://xevion-network.pages.dev' } },
        ]],
      },
    });
    expect(
      formatAnnouncementTelegramPayload({
        title: 'Plain Notice',
        message: 'Body text',
        appUrl: null,
      }),
    ).toEqual({
      text: '<b>Plain Notice</b>\n\nBody text',
      parse_mode: 'HTML',
    });

    // 4. Partitioning prevents duplicate Telegram sends while retrying missed users
    const batchSample = [
      { id: 'u1', tg_id: 101 },
      { id: 'u2', tg_id: 102 },
      { id: 'u3', tg_id: null },
      { id: 'u4', tg_id: 104 },
    ];
    const existingRows = [
      { id: 'n1', profile_id: 'u1', telegram_message_id: 9001 }, // already delivered on Telegram -> must NOT duplicate
      { id: 'n2', profile_id: 'u2', telegram_message_id: null }, // DB inserted before mid-batch crash -> retry Telegram
      { id: 'n3', profile_id: 'u3', telegram_message_id: null }, // no tg_id -> skip Telegram
    ];
    const partitioned = partitionNotificationBatchRecipients(batchSample, existingRows, 'chat');
    expect(partitioned.missingProfileIds).toEqual(['u4']);
    expect(partitioned.skippedAlreadyDeliveredCount).toBe(1);
    expect(partitioned.telegramRecipientsToSend).toEqual([
      { recipient: { id: 'u2', tg_id: 102 }, notificationId: 'n2' },
    ]);

    const botOnlyPartition = partitionNotificationBatchRecipients(batchSample, existingRows, 'bot');
    expect(botOnlyPartition.missingProfileIds).toEqual(['u4']);
    expect(botOnlyPartition.skippedAlreadyDeliveredCount).toBe(3);
    expect(botOnlyPartition.telegramRecipientsToSend).toEqual([]);

    // 5. Pacing & pending send key stability
    expect(computeRemainingPaceDelayMs(300, NOTIFICATION_TELEGRAM_PACE_MS)).toBe(700);
    expect(computeRemainingPaceDelayMs(1200, NOTIFICATION_TELEGRAM_PACE_MS)).toBe(0);

    const keyA = buildNotificationSendKey({
      targetType: 'all',
      deliveryChannel: 'chat',
      title: '  Update  ',
      message: '  Details  ',
    });
    const keyB = buildNotificationSendKey({
      targetType: 'all',
      deliveryChannel: 'chat',
      title: 'Update',
      message: 'Details',
    });
    const keyC = buildNotificationSendKey({
      targetType: 'all',
      deliveryChannel: 'chat',
      title: 'Update 2',
      message: 'Details',
    });
    expect(keyA).toBe(keyB);
    expect(keyA).not.toBe(keyC);

    // 6. Verify backend, API, UI, and migration wiring
    const manageNotificationsSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/manage-notifications/index.ts'),
      'utf8',
    );
    const adminNotificationsSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/adminNotifications.ts'),
      'utf8',
    );
    const adminScreenSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/screens/AdminScreen.tsx'),
      'utf8',
    );
    const migrationSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261225000000_add_notification_campaign_send_id.sql'),
      'utf8',
    );

    expect(manageNotificationsSrc).toContain("if (announcement.targetType === 'all' && body?.allMembers === true)");
    expect(manageNotificationsSrc).toContain('sliceKeysetBatchPage');
    expect(manageNotificationsSrc).toContain('partitionNotificationBatchRecipients');
    expect(manageNotificationsSrc).toContain('formatAnnouncementTelegramPayload');
    expect(manageNotificationsSrc).toContain('telegramResponse.status === 429');
    expect(manageNotificationsSrc).toContain(".in('delivery_channel', ['both', 'bot'])");
    expect(adminNotificationsSrc).toContain('allMembers: true');
    expect(adminNotificationsSrc).toContain('afterId: cursor');
    expect(adminNotificationsSrc).toContain('`${sendId}:all:${cursor ?? \'start\'}`');
    expect(adminScreenSrc).toContain('NotificationBatchList');
    expect(adminScreenSrc).toContain('loadPendingNotificationSend');
    expect(adminScreenSrc).toContain('This announcement will be sent only to Telegram chat and will not appear in the in-app notification center.');
    expect(migrationSrc).toContain('ADD COLUMN IF NOT EXISTS send_id text');
    expect(migrationSrc).toContain('idx_notification_campaigns_send_id');
  });

  test('Bonus Spins deadline sent at 9:46 PM Bangladesh time with 1-hour expiry displays 10:46 PM in Telegram and In-App notifications, handles WebView timezone quirks, and leaves other features unchanged', () => {
    // 9:46 PM Bangladesh time (Asia/Dhaka, UTC+6) = 15:46 UTC; +1 hour expiry = 16:46 UTC = 10:46 PM BDT
    const expiryIso = '2026-12-05T16:46:00.000Z';
    const expiryPostgresIso = '2026-12-05T16:46:12.345678+00:00';
    const expiryShortPostgresOffset = '2026-12-05 16:46:00+00';
    const expirySqlUtc = '2026-12-05 16:46 UTC';

    expect(parseBonusSpinDeadline(expiryIso)?.toISOString()).toBe(expiryIso);
    expect(parseBonusSpinDeadline(expirySqlUtc)?.toISOString()).toBe(expiryIso);
    expect(parseBonusSpinDeadline(expiryShortPostgresOffset)?.toISOString()).toBe(expiryIso);
    expect(parseBackendBonusSpinDeadline(expiryIso)?.toISOString()).toBe(expiryIso);
    expect(parseBackendBonusSpinDeadline(expirySqlUtc)?.toISOString()).toBe(expiryIso);
    expect(parseBackendBonusSpinDeadline(expiryShortPostgresOffset)?.toISOString()).toBe(expiryIso);

    for (const tz of ['Asia/Dhaka', 'Asia/Dacca', 'Etc/GMT-6', '+06:00', 'UTC+6', 'GMT+06:00']) {
      expect(formatBonusSpinLocalDeadline(expiryIso, tz)).toBe('Dec 5, 2026, 10:46 PM');
      expect(formatBonusSpinLocalDeadline(expirySqlUtc, tz)).toBe('Dec 5, 2026, 10:46 PM');
      expect(formatBackendBonusSpinLocalDeadline(expiryPostgresIso, tz)).toBe('Dec 5, 2026, 10:46 PM');
    }

    const telegramMsg = formatBonusSpinTelegramMessage({
      amount: 1,
      claimDeadline: expiryPostgresIso,
      recipientTimeZone: 'Asia/Dhaka',
    });
    expect(telegramMsg).toBe([
      '<b>🎁 Bonus Spins Available</b>',
      '',
      'You received <b>1</b> bonus spin from XEVION.',
      '⏳ Claim by <b>Dec 5, 2026, 10:46 PM</b>.',
      '',
      'Tap below to claim your bonus and use it in Pulse Wheel.',
    ].join('\n'));
    expect(telegramMsg).not.toContain('04:46 PM');
    expect(telegramMsg).not.toContain('UTC');

    const inAppMsg = translateNotificationMessage(
      'Bonus Spins Available',
      `You received 1 bonus spin. Claim them before ${expirySqlUtc}.`,
      translations.en,
      'en',
      'Asia/Dhaka',
    );
    expect(inAppMsg).toBe('You received 1 bonus spin. Claim them before Dec 5, 2026, 10:46 PM.');
    expect(inAppMsg).not.toContain('04:46 PM');
    expect(inAppMsg).not.toContain('UTC');

    // WebView edge-case: Intl reports UTC/empty/undefined while device offset is -360 (Bangladesh UTC+6)
    const OriginalDateTimeFormat = Intl.DateTimeFormat;
    const originalGetTimezoneOffset = Date.prototype.getTimezoneOffset;
    try {
      Date.prototype.getTimezoneOffset = () => -360;
      for (const spoofedZone of ['UTC', '', undefined]) {
        const FakeDateTimeFormat = function (
          locales?: Intl.LocalesArgument,
          options?: Intl.DateTimeFormatOptions,
        ) {
          const instance = new OriginalDateTimeFormat(locales, options);
          if (!options || !options.timeZone) {
            const origResolved = instance.resolvedOptions.bind(instance);
            instance.resolvedOptions = () => ({
              ...origResolved(),
              timeZone: spoofedZone as string,
            });
          }
          return instance;
        } as unknown as typeof Intl.DateTimeFormat;
        FakeDateTimeFormat.supportedLocalesOf = OriginalDateTimeFormat.supportedLocalesOf;
        Intl.DateTimeFormat = FakeDateTimeFormat;

        const detectedTz = getClientTimeZone();
        expect(detectedTz).toBe('Etc/GMT-6');
        expect(formatBonusSpinLocalDeadline(expirySqlUtc)).toBe('Dec 5, 2026, 10:46 PM');
        expect(
          translateNotificationMessage(
            'Bonus Spins Available',
            `You received 1 bonus spin. Claim them before ${expirySqlUtc}.`,
            translations.en,
            'en',
            detectedTz,
          ),
        ).toBe('You received 1 bonus spin. Claim them before Dec 5, 2026, 10:46 PM.');
        expect(
          formatBonusSpinTelegramMessage({
            amount: 1,
            claimDeadline: expiryIso,
            recipientTimeZone: normalizeClientTimeZone(detectedTz),
          }),
        ).toContain('⏳ Claim by <b>Dec 5, 2026, 10:46 PM</b>.');
      }

      // Fractional offset WebView fallback (India +05:30 -> offset -330 -> Asia/Kolkata -> 10:16 PM)
      Date.prototype.getTimezoneOffset = () => -330;
      expect(getClientTimeZone()).toBe('Asia/Kolkata');
      expect(formatBonusSpinLocalDeadline(expirySqlUtc)).toBe('Dec 5, 2026, 10:16 PM');

      // Genuine UTC+0 stays UTC
      Date.prototype.getTimezoneOffset = () => 0;
      expect(getClientTimeZone()).toBe('UTC');
      expect(formatBonusSpinLocalDeadline(expirySqlUtc)).toBe('Dec 5, 2026, 04:46 PM');
    } finally {
      Intl.DateTimeFormat = OriginalDateTimeFormat;
      Date.prototype.getTimezoneOffset = originalGetTimezoneOffset;
    }

    expect(resolveIanaTimeZoneFromOffsetMinutes(360)).toBe('Etc/GMT-6');
    expect(resolveIanaTimeZoneFromOffsetMinutes(-300)).toBe('Etc/GMT+5');
    expect(isUtcAliasTimeZone('UTC')).toBe(true);
    expect(isUtcAliasTimeZone('Asia/Dhaka')).toBe(false);

    // Verify backend/client timezone sync wiring and chunked lookup without changing claim/expiry or other notifications
    const rpcSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/rpc/index.ts'), 'utf8');
    const apiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/api.ts'), 'utf8');
    const useProfileSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useProfile.tsx'), 'utf8');
    const adminUserActionSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-user-action/index.ts'), 'utf8');
    const verifyAuthSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/verify-auth/index.ts'), 'utf8');
    const manageNotificationsSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/manage-notifications/index.ts'), 'utf8');
    const bonusGrantMigrationSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261105134219_bonus_grant_batch_idempotency.sql'),
      'utf8',
    );

    expect(rpcSrc).toContain('normalizeClientTimeZone(body.timezone)');
    expect(rpcSrc).toContain('isUtcAliasTimeZone(');
    expect(apiSrc).toContain('syncProfileTimeZoneIfNeeded');
    expect(apiSrc).toContain('shouldSyncTimeZone');
    expect(useProfileSrc).toContain('syncProfileTimeZoneIfNeeded(');
    expect(adminUserActionSrc).toContain('PROFILE_LOOKUP_CHUNK_SIZE');
    expect(adminUserActionSrc).not.toContain('UTC');
    expect(verifyAuthSrc).toContain('isUtcAliasTimeZone(');
    expect(manageNotificationsSrc).toContain('isUtcAliasTimeZone(');
    // DB claim_deadline & expiry storage remain unchanged
    expect(bonusGrantMigrationSrc).toContain("v_claim_deadline := CASE");
    expect(bonusGrantMigrationSrc).toContain("AT TIME ZONE 'UTC'");

    // Shared date/time utilities and unrelated notifications remain unchanged
    expect(getAppDateKey(new Date('2026-12-05T23:59:59.000Z'))).toBe('2026-12-05');
    expect(typeof formatDate('2026-12-05T16:46:00.000Z', 'en')).toBe('string');
    expect(typeof formatTime('2026-12-05T16:46:00.000Z', 'en')).toBe('string');
    expect(typeof formatDateTime('2026-12-05T16:46:00.000Z', 'en')).toBe('string');
    expect(timeUntilTomorrow()).toMatch(/^\d+h \d+m$/);
    expect(
      translateNotificationMessage(
        'Deposit Confirmed',
        'Your 10 TON deposit was verified on-chain and credited to your balance.',
        translations.en,
        'en',
        'Asia/Dhaka',
      ),
    ).toBe('Your 10 TON deposit has been verified and credited to your balance.');
  });
});

describe('AUREVIX audit fixes: deposit retry, non-blocking history, plan overpayment, referral parity, startup speed, and unused asset cleanup', () => {
  test('1. Deposit verification enforces bounded wall-clock budgets, capped 429 backoff, and local recovery for unacknowledged BOC submissions', () => {
    const verifyDepositSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/verify-deposit/index.ts'),
      'utf8',
    );
    expect(verifyDepositSrc).toContain('USER_INITIAL_POLL_BUDGET_MS = 40_000');
    expect(verifyDepositSrc).toContain('USER_RETRY_POLL_BUDGET_MS = 16_000');
    expect(verifyDepositSrc).toContain('MAX_RATE_LIMIT_SLEEP_MS = 10_000');
    expect(verifyDepositSrc).toContain('const remainingBeforeSleep = deadline - Date.now();');
    expect(verifyDepositSrc).toContain('await syncAlreadyConfirmedDepositNotification(supabase, profile.tg_id, txHash);');

    // Local recovery persistence for unacknowledged deposit submissions
    const storageMap = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => { storageMap.set(k, v); },
        removeItem: (k: string) => { storageMap.delete(k); },
      },
    });

    try {
      const now = 1_700_000_000_000;
      savePendingDepositSubmission({
        profileId: 'prof-1',
        txHash: 'boc-tx-1',
        token: 'TON',
        amount: 10,
        receivingAddress: 'EQReceiver',
        senderAddress: 'EQSender',
        planId: 'plan-1',
        createdAt: now,
      });
      // Expired entry (>24h) should be pruned
      savePendingDepositSubmission({
        profileId: 'prof-1',
        txHash: 'boc-expired',
        token: 'TON',
        amount: 5,
        receivingAddress: 'EQReceiver',
        createdAt: now - 25 * 60 * 60 * 1000,
      });

      const pending = getPendingDepositSubmissions('prof-1', now);
      expect(pending.map((item) => item.txHash)).toEqual(['boc-tx-1']);

      expect(shouldClearPendingDepositRecovery({ error: null, status: 'pending' }, new Error('network drop'))).toBe(false);
      expect(shouldClearPendingDepositRecovery({ error: null, status: 'pending' }, null)).toBe(true);
      expect(shouldClearPendingDepositRecovery({ error: null, status: 'confirmed' }, null)).toBe(true);
      expect(shouldClearPendingDepositRecovery({ error: 'Rejected', status: 'failed' }, new Error('http 400'))).toBe(true);

      removePendingDepositSubmission('prof-1', 'boc-tx-1');
      expect(getPendingDepositSubmissions('prof-1', now)).toEqual([]);
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prevStorage });
      }
    }

    const apiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/api.ts'), 'utf8');
    expect(apiSrc).toContain('savePendingDepositSubmission(');
    expect(apiSrc).toContain('retryPendingDepositsWithOutcome');
    expect(apiSrc).toContain('await Promise.all(');
  });

  test('2. DepositScreen renders deposit history immediately before launching background pending-deposit retries', () => {
    const depositScreenSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/screens/DepositScreen.tsx'),
      'utf8',
    );
    const loadHistoryIdx = depositScreenSrc.indexOf('const loadHistory = useCallback');
    const fetchIdx = depositScreenSrc.indexOf('const result = await fetchDepositVerificationsResult(profileId, profileTgId);', loadHistoryIdx);
    const setHistoryIdx = depositScreenSrc.indexOf('setHistory(uniqueDeposits(result.data));', fetchIdx);
    const retryIdx = depositScreenSrc.indexOf('void retryPendingDepositsWithOutcome(profileId, profileTgId, loadedDeposits)', setHistoryIdx);

    expect(loadHistoryIdx).toBeGreaterThan(-1);
    expect(fetchIdx).toBeGreaterThan(loadHistoryIdx);
    expect(setHistoryIdx).toBeGreaterThan(fetchIdx);
    expect(retryIdx).toBeGreaterThan(setHistoryIdx);
  });

  test('3. SQL migration 20261226000000 credits plan overpayment to ton_balance safely and aligns get_referral_stats OFF parity', () => {
    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261226000000_fix_plan_overpayment_and_referral_stats.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('v_excess := GREATEST(p_amount - v_plan.price, 0);');
    expect(migrationSql).toContain('ton_balance = ton_balance + v_excess');
    expect(migrationSql).toContain("VALUES (p_profile_id, 'deposit', v_excess, 'completed', 'Verified TON deposit', p_tx_hash, p_token);");
    expect(migrationSql).toContain("'deposit:' || p_tx_hash || ':excess'");
    expect(migrationSql).toContain("'excess_amount', v_excess");

    // Referral stats OFF branch no longer drops depositors who disconnected their wallet
    const statsSection = migrationSql.slice(migrationSql.indexOf('CREATE OR REPLACE FUNCTION public.get_referral_stats'));
    const offBranch = statsSection.slice(statsSection.indexOf('ELSE'));
    expect(offBranch).toContain('SELECT count(DISTINCT r.referred_id) INTO v_active_referrals');
    expect(offBranch).not.toContain('referred_profile.wallet_address');

    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.credit_verified_deposit(uuid, text, text, numeric, text, bigint, uuid, text) TO service_role;');
    expect(migrationSql).toContain('REVOKE ALL ON FUNCTION public.get_referral_stats(uuid, bigint) FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT EXECUTE ON FUNCTION public.get_referral_stats(uuid, bigint) TO service_role;');
  });

  test('4. Admin referral read and ReferralsScreen match deposit-based active status when wallet requirement is OFF', () => {
    const adminReadSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'),
      'utf8',
    );
    expect(adminReadSrc).toContain('active: walletRequirement.required ? (walletConnected && hasConfirmedDeposit) : hasConfirmedDeposit');

    const referralsScreenSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/screens/ReferralsScreen.tsx'),
      'utf8',
    );
    expect(referralsScreenSrc).toContain('fetchReferralsResult');
    expect(referralsScreenSrc).toContain('const isActive = walletConnectionRequired');
    expect(referralsScreenSrc).toContain('hasReferredConnectedWallet(ref) && ref.referred_has_confirmed_deposit');
  });

  test('5. Mini App startup uses React.lazy code splitting, vendor manualChunks, verify-auth miningRate, and non-blocking profile load', () => {
    const verifyAuthSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/verify-auth/index.ts'),
      'utf8',
    );
    expect(verifyAuthSrc).toContain('fetchPlanMiningRate');
    expect(verifyAuthSrc).toContain('miningRate,');

    const useProfileSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/hooks/useProfile.tsx'),
      'utf8',
    );
    expect(useProfileSrc).toContain('getVerifiedProfileMiningRate(p.id)');
    expect(useProfileSrc).toContain('const isInitialLoad = !hasProfileRef.current;');

    const appSrc = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain("const AdminScreen = lazy(() => import('@/screens/AdminScreen')");
    expect(appSrc).toContain("const DepositScreen = lazy(() => import('@/screens/DepositScreen')");
    expect(appSrc).toContain('<Suspense fallback=');

    const viteConfigSrc = fs.readFileSync(path.join(process.cwd(), 'vite.config.ts'), 'utf8');
    expect(viteConfigSrc).toContain('manualChunks');
    expect(viteConfigSrc).toContain('vendor-tonconnect');
    expect(viteConfigSrc).toContain('vendor-supabase');
  });

  test('6. Unreferenced 49 MB public/assets/aistudio screenshot directory has been removed', () => {
    const aistudioDir = path.join(process.cwd(), 'public/assets/aistudio');
    if (fs.existsSync(aistudioDir)) {
      const files = fs.readdirSync(aistudioDir);
      const legacyRepoFiles = files.filter((file) => /^Screenshot_2026120[1-4]-/.test(file));
      expect(legacyRepoFiles).toEqual([]);
      const totalBytes = files.reduce((sum, file) => sum + fs.statSync(path.join(aistudioDir, file)).size, 0);
      expect(totalBytes).toBeLessThan(2 * 1024 * 1024);
    }
  });
});

describe('Bonus Spins Telegram timezone tracking, old-message updates, ownership checks, and resilient retries', () => {
  type MockDeliveryRow = BonusSpinDeliveryRecord & {
    last_edit_error?: string | null;
    last_edited_at?: string | null;
    created_at?: string;
    updated_at?: string;
  };

  function createMockDeliverySupabase(seed?: {
    deliveries?: MockDeliveryRow[];
    grants?: BonusSpinGrantVerificationRow[];
    notifications?: Array<{ id: string; profile_id: string; event_key: string; telegram_message_id: number | null }>;
  }): {
    client: BonusSpinDeliverySupabaseClient;
    deliveries: MockDeliveryRow[];
    grants: BonusSpinGrantVerificationRow[];
    notifications: Array<{ id: string; profile_id: string; event_key: string; telegram_message_id: number | null }>;
  } {
    const deliveries: MockDeliveryRow[] = (seed?.deliveries ?? []).map((row) => ({
      ...row,
      edit_disabled: row.edit_disabled ?? false,
    }));
    const grants: BonusSpinGrantVerificationRow[] = [...(seed?.grants ?? [])];
    const notifications = [...(seed?.notifications ?? [])];

    const client: BonusSpinDeliverySupabaseClient = {
      from(table: string) {
        if (table === 'bonus_spin_telegram_deliveries') {
          const filters: Array<(row: MockDeliveryRow) => boolean> = [];
          let pendingUpdate: Partial<MockDeliveryRow> | null = null;
          let upsertPayload: Record<string, unknown> | null = null;
          let singleMode = false;
          let rowLimit = Infinity;

          const executeSelect = () => {
            const matched = deliveries.filter((row) => filters.every((fn) => fn(row))).slice(0, rowLimit);
            return singleMode ? { data: matched[0] ?? null, error: null } : { data: matched, error: null };
          };

          const executeUpdate = () => {
            const matched = deliveries.filter((row) => filters.every((fn) => fn(row)));
            for (const row of matched) {
              Object.assign(row, pendingUpdate);
            }
            return { data: matched, error: null };
          };

          const builder: Record<string, unknown> = {
            select() {
              return builder;
            },
            upsert(payload: Record<string, unknown>) {
              upsertPayload = payload;
              const existing = deliveries.find((d) => d.grant_id === payload.grant_id);
              if (existing) {
                Object.assign(existing, payload);
              } else {
                deliveries.push({
                  id: `del-${deliveries.length + 1}`,
                  grant_id: String(payload.grant_id),
                  profile_id: String(payload.profile_id),
                  tg_id: Number(payload.tg_id),
                  telegram_chat_id: Number(payload.telegram_chat_id),
                  telegram_message_id: Number(payload.telegram_message_id),
                  rendered_timezone: String(payload.rendered_timezone),
                  claim_deadline: (payload.claim_deadline as string | null) ?? null,
                  reply_markup: (payload.reply_markup as MockDeliveryRow['reply_markup']) ?? null,
                  edit_disabled: false,
                  last_edit_error: null,
                  last_edited_at: null,
                  created_at: new Date().toISOString(),
                  updated_at: String(payload.updated_at ?? new Date().toISOString()),
                });
              }
              return Promise.resolve({ data: upsertPayload, error: null });
            },
            update(patch: Partial<MockDeliveryRow>) {
              pendingUpdate = patch;
              return builder;
            },
            eq(col: keyof MockDeliveryRow, val: unknown) {
              filters.push((row) => row[col] === val);
              return builder;
            },
            neq(col: keyof MockDeliveryRow, val: unknown) {
              filters.push((row) => row[col] !== val);
              return builder;
            },
            not(col: keyof MockDeliveryRow, op: string, val: unknown) {
              if (op === 'is' && val === null) {
                filters.push((row) => row[col] !== null && row[col] !== undefined);
              }
              return builder;
            },
            order() {
              return builder;
            },
            limit(n: number) {
              rowLimit = n;
              return builder;
            },
            maybeSingle() {
              singleMode = true;
              return Promise.resolve(executeSelect());
            },
            then(onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
              const result = pendingUpdate ? executeUpdate() : executeSelect();
              return Promise.resolve(result).then(onFulfilled, onRejected);
            },
          };
          return builder;
        }

        if (table === 'bonus_spin_grants') {
          const filters: Array<(row: BonusSpinGrantVerificationRow) => boolean> = [];
          const builder: Record<string, unknown> = {
            select() {
              return builder;
            },
            in(col: keyof BonusSpinGrantVerificationRow, vals: unknown[]) {
              filters.push((row) => vals.includes(row[col]));
              return builder;
            },
            eq(col: keyof BonusSpinGrantVerificationRow, val: unknown) {
              filters.push((row) => row[col] === val);
              return builder;
            },
            then(onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
              const matched = grants.filter((row) => filters.every((fn) => fn(row)));
              return Promise.resolve({ data: matched, error: null }).then(onFulfilled, onRejected);
            },
          };
          return builder;
        }

        if (table === 'notifications') {
          const filters: Array<(row: { id: string; profile_id: string; event_key: string; telegram_message_id: number | null }) => boolean> = [];
          let pendingUpdate: Record<string, unknown> | null = null;
          const builder: Record<string, unknown> = {
            update(patch: Record<string, unknown>) {
              pendingUpdate = patch;
              return builder;
            },
            eq(col: 'event_key' | 'profile_id', val: unknown) {
              filters.push((row) => row[col] === val);
              return builder;
            },
            is(col: 'telegram_message_id', val: unknown) {
              filters.push((row) => row[col] === val);
              return builder;
            },
            then(onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
              if (pendingUpdate) {
                for (const row of notifications.filter((r) => filters.every((fn) => fn(r)))) {
                  Object.assign(row, pendingUpdate);
                }
              }
              return Promise.resolve({ data: null, error: null }).then(onFulfilled, onRejected);
            },
          };
          return builder;
        }

        throw new Error(`Unexpected table: ${table}`);
      },
    };

    return { client, deliveries, grants, notifications };
  }

  test('falls back safely to UTC when timezone is missing or invalid and formats date/time across global timezones', () => {
    expect(resolveEffectiveBonusSpinTimeZone(null)).toBe('UTC');
    expect(resolveEffectiveBonusSpinTimeZone(undefined)).toBe('UTC');
    expect(resolveEffectiveBonusSpinTimeZone('')).toBe('UTC');
    expect(resolveEffectiveBonusSpinTimeZone('Mars/Olympus_Mons')).toBe('UTC');
    expect(resolveEffectiveBonusSpinTimeZone('Invalid/Zone; DROP TABLE')).toBe('UTC');
    expect(resolveEffectiveBonusSpinTimeZone('Asia/Dhaka')).toBe('Asia/Dhaka');
    expect(resolveEffectiveBonusSpinTimeZone('America/New_York')).toBe('America/New_York');

    // Screenshot repro case: 1-hour expiry at 18:19 UTC -> Dec 5, 2026, 06:19 PM UTC -> Dec 6, 2026, 12:19 AM BDT
    const utcPayload = buildBonusSpinTelegramPayload({
      amount: 1,
      claimDeadline: '2026-12-05T18:19:00.000Z',
      recipientTimeZone: 'not-a-valid-tz',
      claimUrl: 'https://aurevix.app/#bonus-grant=g-1',
    });
    expect(utcPayload.text).toContain('⏳ Claim by <b>Dec 5, 2026, 06:19 PM</b>.');
    expect(utcPayload.reply_markup).toEqual({
      inline_keyboard: [[{ text: 'Claim Bonus Spins', web_app: { url: 'https://aurevix.app/#bonus-grant=g-1' } }]],
    });

    // Bangladesh (UTC+6) crosses midnight forward into Dec 6
    const dhakaPayload = buildBonusSpinTelegramPayload({
      amount: 1,
      claimDeadline: '2026-12-05T18:19:00.000Z',
      recipientTimeZone: 'Asia/Dhaka',
      claimUrl: 'https://aurevix.app/#bonus-grant=g-1',
    });
    expect(dhakaPayload.text).toContain('⏳ Claim by <b>Dec 6, 2026, 12:19 AM</b>.');

    // US Eastern (UTC-5 in December) stays Dec 5 afternoon
    const nyPayload = buildBonusSpinTelegramPayload({
      amount: 1,
      claimDeadline: '2026-12-05T18:19:00.000Z',
      recipientTimeZone: 'America/New_York',
      claimUrl: 'https://aurevix.app/#bonus-grant=g-1',
    });
    expect(nyPayload.text).toContain('⏳ Claim by <b>Dec 5, 2026, 01:19 PM</b>.');

    // Japan (UTC+9) crosses into Dec 6 early morning
    const tokyoPayload = buildBonusSpinTelegramPayload({
      amount: 1,
      claimDeadline: '2026-12-05T18:19:00.000Z',
      recipientTimeZone: 'Asia/Tokyo',
      claimUrl: 'https://aurevix.app/#bonus-grant=g-1',
    });
    expect(tokyoPayload.text).toContain('⏳ Claim by <b>Dec 6, 2026, 03:19 AM</b>.');
  });

  test('updates previously sent Bonus Spin Telegram messages across date boundaries when user timezone changes, preserving wording, emojis, Claim button, and callback_data', async () => {
    const preservedMarkup = {
      inline_keyboard: [[
        { text: 'Claim Bonus Spins', web_app: { url: 'https://aurevix.app/#bonus-grant=grant-1' } },
        { text: 'Check Status', callback_data: 'bonus_claim:grant-1' },
      ]],
    };
    const { client, deliveries } = createMockDeliverySupabase({
      deliveries: [{
        id: 'del-1',
        grant_id: 'grant-1',
        profile_id: 'prof-1',
        tg_id: 777001,
        telegram_chat_id: 777001,
        telegram_message_id: 9001,
        rendered_timezone: 'UTC',
        claim_deadline: '2026-12-05T19:19:00.000Z',
        reply_markup: preservedMarkup,
        edit_disabled: false,
      }],
      grants: [{
        id: 'grant-1',
        profile_id: 'prof-1',
        amount: 2,
        status: 'granted',
        remaining: 2,
        claim_deadline: '2026-12-05T19:19:00.000Z',
      }],
    });

    const editCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const mockFetch = async (input: string, init: RequestInit) => {
      editCalls.push({ url: input, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ ok: true, result: { message_id: 9001 } }), { status: 200 });
    };

    // 1. User opens Mini App in Asia/Dhaka (19:19 UTC -> Dec 6, 2026, 01:19 AM)
    const dhakaSummary = await syncBonusSpinTelegramMessagesForProfile({
      supabase: client,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://aurevix.app',
      profileId: 'prof-1',
      tgId: 777001,
      targetTimeZone: 'Asia/Dhaka',
      fetchImpl: mockFetch,
    });

    expect(dhakaSummary).toEqual({
      checked: 1,
      edited: 1,
      skippedUnchanged: 0,
      skippedInvalid: 0,
      failed: 0,
    });
    expect(editCalls).toHaveLength(1);
    expect(editCalls[0].url).toBe('https://api.telegram.org/bot123456:TESTTOKEN_ABCDEFGHIJKLMNOP/editMessageText');
    expect(editCalls[0].body.chat_id).toBe(777001);
    expect(editCalls[0].body.message_id).toBe(9001);
    expect(editCalls[0].body.parse_mode).toBe('HTML');
    expect(editCalls[0].body.reply_markup).toEqual(preservedMarkup);
    expect(editCalls[0].body.text).toBe([
      '<b>🎁 Bonus Spins Available</b>',
      '',
      'You received <b>2</b> bonus spins from XEVION.',
      '⏳ Claim by <b>Dec 6, 2026, 01:19 AM</b>.',
      '',
      'Tap below to claim your bonus and use it in Pulse Wheel.',
    ].join('\n'));
    expect(deliveries[0].rendered_timezone).toBe('Asia/Dhaka');

    // 2. User travels to America/New_York (19:19 UTC -> Dec 5, 2026, 02:19 PM, crosses date backward)
    const nySummary = await syncBonusSpinTelegramMessagesForProfile({
      supabase: client,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://xevion.network',
      profileId: 'prof-1',
      tgId: 777001,
      targetTimeZone: 'America/New_York',
      fetchImpl: mockFetch,
    });

    expect(nySummary.edited).toBe(1);
    expect(editCalls).toHaveLength(2);
    expect(editCalls[1].body.text).toContain('⏳ Claim by <b>Dec 5, 2026, 02:19 PM</b>.');
    expect(editCalls[1].body.reply_markup).toEqual(preservedMarkup);
    expect(deliveries[0].rendered_timezone).toBe('America/New_York');
  });

  test('verifies user ID, chat ID, message ID, and bonus spin record ownership/status before editing', async () => {
    const baseDelivery = {
      grant_id: 'g-own',
      profile_id: 'prof-owner',
      tg_id: 5001,
      telegram_chat_id: 5001,
      telegram_message_id: 42,
      edit_disabled: false,
    };
    const activeGrant: BonusSpinGrantVerificationRow = {
      id: 'g-own',
      profile_id: 'prof-owner',
      amount: 1,
      status: 'granted',
      remaining: 1,
      claim_deadline: '2026-12-05T19:00:00.000Z',
    };

    expect(verifyBonusSpinDeliveryOwnership({
      delivery: baseDelivery,
      grant: activeGrant,
      profileId: 'prof-owner',
      tgId: 5001,
    })).toBe(true);

    // Mismatched profile_id, tg_id, telegram_chat_id, invalid message_id, disabled edit, missing/other/claimed grant
    expect(verifyBonusSpinDeliveryOwnership({ delivery: baseDelivery, grant: activeGrant, profileId: 'prof-attacker', tgId: 5001 })).toBe(false);
    expect(verifyBonusSpinDeliveryOwnership({ delivery: baseDelivery, grant: activeGrant, profileId: 'prof-owner', tgId: 9999 })).toBe(false);
    expect(verifyBonusSpinDeliveryOwnership({ delivery: { ...baseDelivery, telegram_chat_id: 9999 }, grant: activeGrant, profileId: 'prof-owner', tgId: 5001 })).toBe(false);
    expect(verifyBonusSpinDeliveryOwnership({ delivery: { ...baseDelivery, telegram_message_id: 0 }, grant: activeGrant, profileId: 'prof-owner', tgId: 5001 })).toBe(false);
    expect(verifyBonusSpinDeliveryOwnership({ delivery: { ...baseDelivery, edit_disabled: true }, grant: activeGrant, profileId: 'prof-owner', tgId: 5001 })).toBe(false);
    expect(verifyBonusSpinDeliveryOwnership({ delivery: baseDelivery, grant: null, profileId: 'prof-owner', tgId: 5001 })).toBe(false);
    expect(verifyBonusSpinDeliveryOwnership({ delivery: baseDelivery, grant: { ...activeGrant, profile_id: 'prof-other' }, profileId: 'prof-owner', tgId: 5001 })).toBe(false);
    expect(verifyBonusSpinDeliveryOwnership({ delivery: baseDelivery, grant: { ...activeGrant, status: 'claimed', remaining: 0 }, profileId: 'prof-owner', tgId: 5001 })).toBe(false);
    expect(verifyBonusSpinDeliveryOwnership({ delivery: baseDelivery, grant: { ...activeGrant, status: 'expired' }, profileId: 'prof-owner', tgId: 5001 })).toBe(false);
    expect(verifyBonusSpinDeliveryOwnership({ delivery: baseDelivery, grant: { ...activeGrant, status: 'revoked' }, profileId: 'prof-owner', tgId: 5001 })).toBe(false);
    expect(verifyBonusSpinDeliveryOwnership({ delivery: baseDelivery, grant: { ...activeGrant, claim_deadline: null }, profileId: 'prof-owner', tgId: 5001 })).toBe(false);

    const { client } = createMockDeliverySupabase({
      deliveries: [
        { ...baseDelivery, id: 'd-mismatch-chat', grant_id: 'g-1', telegram_chat_id: 8888, rendered_timezone: 'UTC', claim_deadline: '2026-12-05T19:00:00.000Z' },
        { ...baseDelivery, id: 'd-claimed', grant_id: 'g-2', rendered_timezone: 'UTC', claim_deadline: '2026-12-05T19:00:00.000Z' },
      ],
      grants: [
        { ...activeGrant, id: 'g-1' },
        { ...activeGrant, id: 'g-2', status: 'claimed', remaining: 0 },
      ],
    });

    let telegramCalls = 0;
    const summary = await syncBonusSpinTelegramMessagesForProfile({
      supabase: client,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://aurevix.app',
      profileId: 'prof-owner',
      tgId: 5001,
      targetTimeZone: 'Asia/Dhaka',
      fetchImpl: async () => {
        telegramCalls += 1;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });
    expect(summary.skippedInvalid).toBe(2);
    expect(summary.edited).toBe(0);
    expect(telegramCalls).toBe(0);
  });

  test('prevents duplicate deliveries and unnecessary repeated edits across equivalent or unchanged timezones', async () => {
    const { client, deliveries, notifications } = createMockDeliverySupabase({
      deliveries: [],
      grants: [{
        id: 'grant-dup',
        profile_id: 'prof-dup',
        amount: 1,
        status: 'granted',
        remaining: 1,
        claim_deadline: '2026-12-05T16:46:00.000Z',
      }],
      notifications: [{
        id: 'notif-1',
        profile_id: 'prof-dup',
        event_key: 'bonus_grant:grant-dup',
        telegram_message_id: null,
      }],
    });

    expect(await hasRecordedBonusSpinDelivery(client, 'grant-dup')).toBe(false);
    await recordBonusSpinTelegramDelivery(client, {
      grantId: 'grant-dup',
      profileId: 'prof-dup',
      tgId: 12345,
      telegramChatId: 12345,
      telegramMessageId: 555,
      renderedTimeZone: 'Etc/GMT-6',
      claimDeadline: '2026-12-05T16:46:00.000Z',
      replyMarkup: buildBonusSpinReplyMarkup('https://aurevix.app/#bonus-grant=grant-dup'),
    });
    expect(await hasRecordedBonusSpinDelivery(client, 'grant-dup')).toBe(true);
    expect(notifications[0].telegram_message_id).toBe(555);

    // Equivalent offset timezone (Etc/GMT-6 -> Asia/Dhaka) renders exact same text -> skips Telegram API call
    let editCalls = 0;
    const eqSummary = await syncBonusSpinTelegramMessagesForProfile({
      supabase: client,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://aurevix.app',
      profileId: 'prof-dup',
      tgId: 12345,
      targetTimeZone: 'Asia/Dhaka',
      fetchImpl: async () => {
        editCalls += 1;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });
    expect(editCalls).toBe(0);
    expect(eqSummary.skippedUnchanged).toBe(1);
    expect(deliveries[0].rendered_timezone).toBe('Asia/Dhaka');

    // Subsequent sync with same Asia/Dhaka returns immediately with 0 checked
    const repeatSummary = await syncBonusSpinTelegramMessagesForProfile({
      supabase: client,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://aurevix.app',
      profileId: 'prof-dup',
      tgId: 12345,
      targetTimeZone: 'Asia/Dhaka',
      fetchImpl: async () => {
        editCalls += 1;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });
    expect(repeatSummary.checked).toBe(0);
    expect(editCalls).toBe(0);
  });

  test('handles Telegram 429 rate limits, transient 5xx/network errors, not-modified responses, and permanent edit errors safely without breaking claims or startup', async () => {
    const sleepDurations: number[] = [];
    let sendAttempt = 0;
    const sendRes = await sendBonusSpinTelegramMessageWithRetry({
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      chatId: 900,
      text: 'Test message',
      sleepImpl: async (ms) => {
        sleepDurations.push(ms);
      },
      fetchImpl: async () => {
        sendAttempt += 1;
        if (sendAttempt === 1) {
          return new Response(JSON.stringify({ ok: false, parameters: { retry_after: 2 } }), { status: 429 });
        }
        return new Response(JSON.stringify({ ok: true, result: { message_id: 777, chat: { id: 900 } } }), { status: 200 });
      },
    });
    expect(sendRes).toEqual({ ok: true, chatId: 900, messageId: 777 });
    expect(sleepDurations).toEqual([2000]);

    // "message is not modified" treated as clean no-op
    expect(isTelegramNotModifiedDescription('Bad Request: message is not modified: specified new message content and reply markup are exactly the same')).toBe(true);
    expect(isTelegramPermanentEditDescription('Bad Request: message to edit not found')).toBe(true);
    expect(isTelegramPermanentEditDescription('Forbidden: bot was blocked by the user')).toBe(true);
    expect(isTelegramPermanentEditDescription('Bad Request: message_id_invalid')).toBe(true);
    expect(isTelegramPermanentEditDescription('Too Many Requests: retry later')).toBe(false);

    // Edit retries once on 429
    const editSleeps: number[] = [];
    let editAttempts = 0;
    const retryEditResult = await editBonusSpinTelegramMessageWithRetry({
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      chatId: 900,
      messageId: 777,
      text: 'Updated',
      sleepImpl: async (ms) => {
        editSleeps.push(ms);
      },
      fetchImpl: async () => {
        editAttempts += 1;
        if (editAttempts === 1) {
          return new Response(JSON.stringify({ ok: false, description: 'Too Many Requests' }), {
            status: 429,
            headers: { 'Retry-After': '3' },
          });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });
    expect(retryEditResult).toEqual({ ok: true });
    expect(editSleeps).toEqual([3000]);

    // Transient failure keeps rendered_timezone unchanged & edit_disabled = false; permanent error sets edit_disabled = true
    const { client, deliveries } = createMockDeliverySupabase({
      deliveries: [
        {
          id: 'del-transient',
          grant_id: 'g-transient',
          profile_id: 'prof-err',
          tg_id: 3003,
          telegram_chat_id: 3003,
          telegram_message_id: 101,
          rendered_timezone: 'UTC',
          claim_deadline: '2026-12-05T19:00:00.000Z',
        },
        {
          id: 'del-perm',
          grant_id: 'g-perm',
          profile_id: 'prof-err',
          tg_id: 3003,
          telegram_chat_id: 3003,
          telegram_message_id: 102,
          rendered_timezone: 'UTC',
          claim_deadline: '2026-12-05T19:00:00.000Z',
        },
      ],
      grants: [
        { id: 'g-transient', profile_id: 'prof-err', amount: 1, status: 'granted', remaining: 1, claim_deadline: '2026-12-05T19:00:00.000Z' },
        { id: 'g-perm', profile_id: 'prof-err', amount: 1, status: 'granted', remaining: 1, claim_deadline: '2026-12-05T19:00:00.000Z' },
      ],
    });

    const errSummary = await syncBonusSpinTelegramMessagesForProfile({
      supabase: client,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://aurevix.app',
      profileId: 'prof-err',
      tgId: 3003,
      targetTimeZone: 'Asia/Dhaka',
      sleepImpl: async () => {},
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init.body)) as { message_id: number };
        if (body.message_id === 101) {
          return new Response(JSON.stringify({ ok: false, description: 'Internal Server Error' }), { status: 500 });
        }
        return new Response(JSON.stringify({ ok: false, description: 'Bad Request: message to edit not found' }), { status: 400 });
      },
    });
    expect(errSummary.failed).toBe(2);
    expect(deliveries[0].rendered_timezone).toBe('UTC');
    expect(deliveries[0].edit_disabled).toBe(false);
    expect(deliveries[1].rendered_timezone).toBe('UTC');
    expect(deliveries[1].edit_disabled).toBe(true);

    // scheduleBackgroundTask safely swallows rejections so startup never throws
    expect(() => scheduleBackgroundTask(Promise.reject(new Error('non-blocking background failure')))).not.toThrow();
  });

  test('verifies migration 20261227000000, endpoint wiring, and strict isolation of claims, expiry, and unrelated notifications', () => {
    const migrationSql = fs.readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261227000000_track_bonus_spin_telegram_deliveries.sql'),
      'utf8',
    );
    expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS public.bonus_spin_telegram_deliveries');
    expect(migrationSql).toContain('CONSTRAINT bonus_spin_telegram_deliveries_grant_unique UNIQUE (grant_id)');
    expect(migrationSql).toContain('CONSTRAINT bonus_spin_telegram_deliveries_chat_msg_unique UNIQUE (telegram_chat_id, telegram_message_id)');
    expect(migrationSql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(migrationSql).toContain('REVOKE ALL PRIVILEGES ON TABLE public.bonus_spin_telegram_deliveries FROM PUBLIC, anon, authenticated;');
    expect(migrationSql).toContain('GRANT ALL PRIVILEGES ON TABLE public.bonus_spin_telegram_deliveries TO service_role;');
    expect(migrationSql).not.toContain('claim_bonus_spin_grant');
    expect(migrationSql).not.toContain('expire_bonus_spins');

    const adminUserActionSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/admin-user-action/index.ts'), 'utf8');
    const verifyAuthSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/verify-auth/index.ts'), 'utf8');
    const rpcSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/rpc/index.ts'), 'utf8');
    const manageNotificationsSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/manage-notifications/index.ts'), 'utf8');
    const depositNotificationsSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/_shared/depositNotifications.ts'), 'utf8');

    expect(adminUserActionSrc).toContain('sendBonusSpinTelegramMessageWithRetry');
    expect(adminUserActionSrc).toContain('recordBonusSpinTelegramDelivery');
    expect(adminUserActionSrc).toContain('alreadyDeliveredGrantIds');
    expect(verifyAuthSrc).toContain('scheduleBackgroundTask(');
    expect(verifyAuthSrc).toContain('syncBonusSpinTelegramMessagesForProfile(');
    expect(rpcSrc).toContain('scheduleBackgroundTask(');
    expect(rpcSrc).toContain('syncBonusSpinTelegramMessagesForProfile(');
    expect(manageNotificationsSrc).toContain('scheduleBackgroundTask(');
    expect(manageNotificationsSrc).toContain('syncBonusSpinTelegramMessagesForProfile(');

    // Unrelated Telegram notifications stay untouched
    expect(depositNotificationsSrc).not.toContain('bonus_spin_telegram_deliveries');
    expect(depositNotificationsSrc).not.toContain('syncBonusSpinTelegramMessagesForProfile');
  });

  test('executes multi-message Bonus Spins edits concurrently, coalesces duplicate/superseded timezone updates, and removes client/server launch delays', async () => {
    // 1. Concurrent editing across multiple tracked Bonus Spin messages for the same user
    const { client: concurrentClient, deliveries: concurrentDeliveries } = createMockDeliverySupabase({
      deliveries: [1, 2, 3].map((idx) => ({
        id: `del-c-${idx}`,
        grant_id: `g-c-${idx}`,
        profile_id: 'prof-concurrent',
        tg_id: 4444,
        telegram_chat_id: 4444,
        telegram_message_id: 1000 + idx,
        rendered_timezone: 'UTC',
        claim_deadline: '2026-12-05T19:19:00.000Z',
        edit_disabled: false,
      })),
      grants: [1, 2, 3].map((idx) => ({
        id: `g-c-${idx}`,
        profile_id: 'prof-concurrent',
        amount: idx,
        status: 'granted',
        remaining: idx,
        claim_deadline: '2026-12-05T19:19:00.000Z',
      })),
    });

    let activeFetches = 0;
    let maxObservedConcurrentFetches = 0;
    let releaseFetches!: () => void;
    const gatePromise = new Promise<void>((resolve) => {
      releaseFetches = resolve;
    });
    const fetchCalls: number[] = [];

    const concurrentSyncPromise = syncBonusSpinTelegramMessagesForProfile({
      supabase: concurrentClient,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://aurevix.app',
      profileId: 'prof-concurrent',
      tgId: 4444,
      targetTimeZone: 'Asia/Dhaka',
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init.body)) as { message_id: number };
        fetchCalls.push(body.message_id);
        activeFetches += 1;
        maxObservedConcurrentFetches = Math.max(maxObservedConcurrentFetches, activeFetches);
        await gatePromise;
        activeFetches -= 1;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });

    // Wait briefly so all 3 concurrent edit requests enter in-flight together before releasing
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(maxObservedConcurrentFetches).toBe(3);

    // Duplicate same-timezone call while in-flight coalesces onto the same work (zero extra Telegram calls)
    let duplicateFetchCalls = 0;
    const duplicateCoalescedPromise = syncBonusSpinTelegramMessagesForProfile({
      supabase: concurrentClient,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://aurevix.app',
      profileId: 'prof-concurrent',
      tgId: 4444,
      targetTimeZone: 'Asia/Dhaka',
      fetchImpl: async () => {
        duplicateFetchCalls += 1;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });

    releaseFetches();
    const [concurrentSummary, duplicateSummary] = await Promise.all([
      concurrentSyncPromise,
      duplicateCoalescedPromise,
    ]);
    expect(concurrentSummary.edited).toBe(3);
    expect(duplicateSummary).toEqual(concurrentSummary);
    expect(duplicateFetchCalls).toBe(0);
    expect(fetchCalls).toHaveLength(3);
    expect(concurrentDeliveries.every((d) => d.rendered_timezone === 'Asia/Dhaka')).toBe(true);

    // 2. Rapid timezone flips mid-flight skip obsolete intermediate timezones and converge on latest
    const { client: raceClient, deliveries: raceDeliveries } = createMockDeliverySupabase({
      deliveries: [{
        id: 'del-race',
        grant_id: 'g-race',
        profile_id: 'prof-race',
        tg_id: 5555,
        telegram_chat_id: 5555,
        telegram_message_id: 8888,
        rendered_timezone: 'UTC',
        claim_deadline: '2026-12-05T19:19:00.000Z',
        edit_disabled: false,
      }],
      grants: [{
        id: 'g-race',
        profile_id: 'prof-race',
        amount: 1,
        status: 'granted',
        remaining: 1,
        claim_deadline: '2026-12-05T19:19:00.000Z',
      }],
    });

    let releaseFirstRace!: () => void;
    const firstRaceGate = new Promise<void>((resolve) => {
      releaseFirstRace = resolve;
    });
    const editedTexts: string[] = [];

    const firstRace = syncBonusSpinTelegramMessagesForProfile({
      supabase: raceClient,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://aurevix.app',
      profileId: 'prof-race',
      tgId: 5555,
      targetTimeZone: 'Asia/Dhaka',
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init.body)) as { text: string };
        editedTexts.push(body.text);
        await firstRaceGate;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });
    await new Promise((resolve) => setTimeout(resolve, 15));

    const intermediateRace = syncBonusSpinTelegramMessagesForProfile({
      supabase: raceClient,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://aurevix.app',
      profileId: 'prof-race',
      tgId: 5555,
      targetTimeZone: 'America/New_York',
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init.body)) as { text: string };
        editedTexts.push(body.text);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });

    const latestRace = syncBonusSpinTelegramMessagesForProfile({
      supabase: raceClient,
      botToken: '123456:TESTTOKEN_ABCDEFGHIJKLMNOP',
      appUrl: 'https://aurevix.app',
      profileId: 'prof-race',
      tgId: 5555,
      targetTimeZone: 'Asia/Tokyo',
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init.body)) as { text: string };
        editedTexts.push(body.text);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });

    releaseFirstRace();
    const [res1, res2, res3] = await Promise.all([firstRace, intermediateRace, latestRace]);
    expect(res1.edited).toBe(1);
    expect(res2.edited).toBe(0); // Skipped obsolete intermediate America/New_York
    expect(res3.edited).toBe(1); // Applied latest Asia/Tokyo immediately
    expect(editedTexts).toHaveLength(2);
    expect(editedTexts[0]).toContain('Dec 6, 2026, 01:19 AM');
    expect(editedTexts[1]).toContain('Dec 6, 2026, 04:19 AM');
    expect(raceDeliveries[0].rendered_timezone).toBe('Asia/Tokyo');

    // 3. Verify client/server optimization wiring (no 30s cross-timezone block, Telegram activated listener, parallel verify-auth scheduling)
    const apiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/api.ts'), 'utf8');
    const useProfileSrc = fs.readFileSync(path.join(process.cwd(), 'src/hooks/useProfile.tsx'), 'utf8');
    const verifyAuthSrc = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/verify-auth/index.ts'), 'utf8');

    expect(apiSrc).toContain('lastFailedResumeTimeZoneSync');
    expect(apiSrc).not.toContain('lastResumeTimeZoneAttemptAt');
    expect(useProfileSrc).toContain("tg?.onEvent?.('activated', syncTimeZone)");
    expect(useProfileSrc).toContain('window.setInterval(syncTimeZone, 2000)');

    const syncScheduleIdx = verifyAuthSrc.indexOf('scheduleBackgroundTask(');
    const miningRateAwaitIdx = verifyAuthSrc.indexOf('miningRate = await fetchPlanMiningRate(');
    expect(syncScheduleIdx).toBeGreaterThan(-1);
    expect(miningRateAwaitIdx).toBeGreaterThan(syncScheduleIdx);
  });
});

describe('Final bot and admin dashboard audit fixes', () => {
  test('reply-support broadcasts support:replied on edit_reply and falls back to sendMessage when editMessageText cannot edit', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const replySupportSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/reply-support/index.ts'),
      'utf8',
    );

    expect(replySupportSrc).toContain(".select('telegram_message_id, tg_id, profile_id')");
    expect(replySupportSrc).toContain("editDescription.includes('message to edit not found')");
    expect(replySupportSrc).toContain("editDescription.includes('message is not modified')");
    expect(replySupportSrc).toContain("sendTelegramMessage('sendMessage')");
    const editReplyStart = replySupportSrc.indexOf("if (action === 'edit_reply')");
    const editReplyBroadcastIdx = replySupportSrc.indexOf("broadcastSupportEvent(supabase, message.profile_id, 'support:replied'", editReplyStart);
    expect(editReplyStart).toBeGreaterThan(-1);
    expect(editReplyBroadcastIdx).toBeGreaterThan(editReplyStart);
  });

  test('manage-notifications respects notifications_enabled on Telegram sends and paginates PATCH/DELETE lookups', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const manageNotificationsSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/manage-notifications/index.ts'),
      'utf8',
    );

    expect(manageNotificationsSrc).toContain('notifications_enabled !== false');
    expect(manageNotificationsSrc).toContain('recipient.notifications_enabled === false');
    expect(manageNotificationsSrc).toContain('fetchAllCampaignNotificationsForTelegram');
    expect(manageNotificationsSrc).toContain('fetchProfileTgIdsMap');
    expect(manageNotificationsSrc).toContain("telegramDescription.includes('message is not modified')");
  });

  test('telegram-webhook replies with Open XEVION button in private chats for unrecognized commands/messages', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const webhookSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/telegram-webhook/index.ts'),
      'utf8',
    );

    expect(webhookSrc).toContain("const isPrivateChat = chatType === 'private' || (!chatType && chatId > 0);");
    expect(webhookSrc).toContain("if (!isPrivateChat || !trimmedText || !botToken || !appUrl)");
    expect(webhookSrc).toContain("Tap below to open the XEVION Mini App for mining, rewards, tasks, and Support.");
    expect(webhookSrc).toContain("text: 'Open XEVION'");
    expect(webhookSrc).toContain('Welcome to XEVION NETWORK');
    expect(webhookSrc).toContain('Power. Mine. Evolve.');
  });

  test('admin-read counts pending and approved withdrawals in stats and paginates bonus-spin-grants all-time totals', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const adminReadSrc = fs.readFileSync(
      path.join(process.cwd(), 'supabase/functions/admin-read/index.ts'),
      'utf8',
    );

    expect(adminReadSrc).toContain(".in('status', ['pending', 'approved'])");
    expect(adminReadSrc).toContain('sumPaginatedBonusSpinGrants(supabase)');
    expect(adminReadSrc).not.toContain(".from('bonus_spin_grants').select('amount').limit(100000)");
  });

  test('adminApi and AdminScreen surface load errors, show edit-reply errors in modal, and run deposit retries non-blocking', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const adminApiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/adminApi.ts'), 'utf8');
    const adminScreenSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');

    expect(adminApiSrc).toContain('fetchAdminDepositsResult');
    expect(adminApiSrc).toContain('fetchAdminWithdrawalsResult');
    expect(adminApiSrc).toContain('fetchAdminSupportMessagesResult');
    expect(adminScreenSrc).toContain('fetchAdminDepositsResult(filter)');
    expect(adminScreenSrc).toContain('fetchAdminWithdrawalsResult(filter)');
    expect(adminScreenSrc).toContain('fetchAdminSupportMessagesResult(filter)');
    expect(adminScreenSrc).toContain('editReplyError');
    expect(adminScreenSrc).toContain('historyError');
    expect(adminScreenSrc).not.toContain("if (filter === 'all' || filter === 'pending') await retryAdminPendingDeposits();");
  });

  test('XEVION network removes all Dice code/assets and provides native 12-language copy without legacy branding', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    expect(fs.existsSync(path.join(process.cwd(), 'src/components/XevionDiceCard.tsx'))).toBe(false);

    const diceFilesToCheck = [
      'src/screens/TasksScreen.tsx',
      'src/screens/DashboardScreen.tsx',
      'src/lib/xevionCopy.ts',
      'src/lib/xevionProgression.ts',
      'src/index.css',
      'index.html',
    ];
    for (const relPath of diceFilesToCheck) {
      const content = fs.readFileSync(path.join(process.cwd(), relPath), 'utf8').toLowerCase();
      expect(content).not.toContain('xeviondicecard');
      expect(content).not.toContain('dicetumble');
      expect(content).not.toContain('arena_tab_dice');
      expect(content).not.toMatch(/\bdice\b/);
    }

    const publicFiles = fs.readdirSync(path.join(process.cwd(), 'public'));
    for (const fileName of publicFiles) {
      expect(fileName.toLowerCase()).not.toContain('aurevix');
    }

    const enCopy = getXevionCopy('en');
    const enKeys = Object.keys(enCopy).sort();
    const expectedCodes = languages.map((item) => item.code);
    expect(expectedCodes.length).toBe(12);
    for (const code of expectedCodes) {
      const pack = getXevionCopy(code);
      expect(Object.keys(pack).sort()).toEqual(enKeys);
      expect(pack.cmd_kicker.trim().length).toBeGreaterThan(2);
      expect(pack.arena_title.trim().length).toBeGreaterThan(2);
      expect(pack.vault_fund.trim().length).toBeGreaterThan(2);
      if (code !== 'en') {
        expect(pack.cmd_kicker).not.toBe(enCopy.cmd_kicker);
        expect(pack.vault_fund).not.toBe(enCopy.vault_fund);
      }
    }
  });
});

describe('XEVION frontend finalization and acceptance regression tests', () => {
  test('undefined xvn-deep and xvn-carbon gradient tokens are eliminated from SettingsScreen, SwapScreen, and entire src/', () => {
    const collectFiles = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const results: string[] = [];
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...collectFiles(fullPath));
        } else if (/\.(ts|tsx|css|html)$/.test(entry.name)) {
          results.push(fullPath);
        }
      }
      return results;
    };

    const settingsSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/SettingsScreen.tsx'), 'utf8');
    const swapSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/SwapScreen.tsx'), 'utf8');

    expect(settingsSrc).not.toContain('xvn-deep');
    expect(settingsSrc).not.toContain('xvn-carbon');
    expect(swapSrc).not.toContain('xvn-deep');
    expect(swapSrc).not.toContain('xvn-carbon');

    for (const filePath of collectFiles(path.join(process.cwd(), 'src'))) {
      const content = fs.readFileSync(filePath, 'utf8');
      expect(content).not.toContain('xvn-deep');
      expect(content).not.toContain('xvn-carbon');
    }
  });

  test('VaultAllocationBar renders independent AVX and TON asset balances without arbitrary 10:1 TON conversion weighting', () => {
    const vaultSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/xevion/VaultAllocationBar.tsx'),
      'utf8',
    );

    expect(vaultSrc).not.toContain('safeTon * 10');
    expect(vaultSrc).not.toMatch(/\*\s*10\b/);
    expect(vaultSrc).toContain('AVX');
    expect(vaultSrc).toContain('TON');
    expect(vaultSrc).toContain('formatBalance(safeAvx)');
    expect(vaultSrc).toContain('formatBalance(safeTon)');
  });

  test('isSameUtcDay handles YYYY-MM-DD, ISO timestamps across UTC midnight/offsets, invalid dates, and Spin/Rewards usage', () => {
    const nowUtc = new Date('2026-12-06T00:30:00.000Z');

    expect(isSameUtcDay('2026-12-06', nowUtc)).toBe(true);
    expect(isSameUtcDay('2026-12-05', nowUtc)).toBe(false);
    expect(isSameUtcDay('2026-12-06T00:00:01Z', nowUtc)).toBe(true);
    expect(isSameUtcDay('2026-12-05T23:59:59Z', nowUtc)).toBe(false);
    // 2026-12-05T22:30:00-03:00 equals 2026-12-06T01:30:00Z -> same UTC day
    expect(isSameUtcDay('2026-12-05T22:30:00-03:00', nowUtc)).toBe(true);
    // 2026-12-06T01:30:00+04:00 equals 2026-12-05T21:30:00Z -> previous UTC day
    expect(isSameUtcDay('2026-12-06T01:30:00+04:00', nowUtc)).toBe(false);
    // Invalid calendar dates and empty/null inputs must return false cleanly
    expect(isSameUtcDay('2026-02-30', nowUtc)).toBe(false);
    expect(isSameUtcDay('not-a-date', nowUtc)).toBe(false);
    expect(isSameUtcDay('', nowUtc)).toBe(false);
    expect(isSameUtcDay(null, nowUtc)).toBe(false);
    expect(isSameUtcDay(undefined, nowUtc)).toBe(false);

    const spinSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/SpinScreen.tsx'), 'utf8');
    const rewardsSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/RewardsScreen.tsx'), 'utf8');
    expect(spinSrc).toContain('isSameUtcDay(profile.last_spin_at)');
    expect(rewardsSrc).toContain('isSameUtcDay(claimedTodayDate)');
    expect(rewardsSrc).toContain('isSameUtcDay(profile.last_daily_claim)');
  });

  test('NotificationsScreen opens detailNotification sheet on mobile taps and normalizes legacy AUREVIX/MNX strings safely', () => {
    const notificationsSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/screens/NotificationsScreen.tsx'),
      'utf8',
    );
    const clickIdx = notificationsSrc.indexOf('const handleNotificationClick');
    const clickSlice = notificationsSrc.slice(clickIdx, clickIdx + 600);

    expect(clickIdx).toBeGreaterThan(-1);
    expect(clickSlice).toContain('setDetailNotification(notification)');
    expect(clickSlice).not.toContain('window.innerWidth < 1024');

    expect(normalizeLegacyNotificationTitle('📥 Welcome to AUREVIX!')).toBe('Welcome to XEVION!');
    expect(
      normalizeLegacyNotificationMessage(
        'Welcome to AUREVIX!',
        'Start earning MNX rewards with AUREVIX on Mintrix.',
      ),
    ).toBe('Start earning AVX rewards with XEVION on XEVION.');
    expect(
      normalizeLegacyNotificationMessage(
        'Mining Plan Activated',
        "Your 'Gold' mining plan is active. Your TON payment was verified successfully and mining has started.",
      ),
    ).toBe('Your Gold mining plan is active and mining has started.');
    expect(
      normalizeLegacyNotificationMessage('System Update', 'Arbitrary custom admin announcement without legacy tags.'),
    ).toBe('Arbitrary custom admin announcement without legacy tags.');
  });

  test('MiningScreen displays TON/AVX units, UTC cycle ticker, and resolveComputeNodeIcon distinguishes default tiers while honoring custom Admin icons', () => {
    const miningSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/MiningScreen.tsx'), 'utf8');
    expect(miningSrc).toContain('{plan.price} TON');
    expect(miningSrc).toContain('{t.avx_per_daily}');
    expect(miningSrc).toContain('useInterval(');
    expect(miningSrc).toContain('setUtcNowMs(Date.now())');

    const defaultPlanNames = [
      'Free Plan',
      'Starter',
      'Bronze',
      'Silver',
      'Gold',
      'Platinum',
      'Diamond',
      'Emerald',
      'Ruby',
      'Whale',
    ];
    const resolvedIcons = defaultPlanNames.map((name, idx) =>
      resolveComputeNodeIcon(null, name, idx),
    );
    expect(new Set(resolvedIcons).size).toBe(10);

    // Custom admin override away from tier default icon must take precedence
    const customOverride = resolveComputeNodeIcon('coins', 'Free Plan', 0);
    const defaultFree = resolveComputeNodeIcon(null, 'Free Plan', 0);
    expect(customOverride).not.toBe(defaultFree);
  });

  test('DashboardScreen fetches transactions via fetchTransactionsResult and handles loading, error+retry, empty, and list states', () => {
    const dashboardSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/DashboardScreen.tsx'), 'utf8');
    expect(dashboardSrc).toContain('fetchTransactionsResult(');
    expect(dashboardSrc).toContain('txLoading');
    expect(dashboardSrc).toContain('txError');
    expect(dashboardSrc).toContain('t.retry');
    expect(dashboardSrc).toContain('t.no_transactions');
    expect(dashboardSrc).toContain('recentTx.map(');
  });

  test('AdminScreen and AdminReferralHistory use XEVION design system tokens with zero glass-card or bg-navy- leftovers', () => {
    const adminSrc = fs.readFileSync(path.join(process.cwd(), 'src/screens/AdminScreen.tsx'), 'utf8');
    const adminRefSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/AdminReferralHistory.tsx'),
      'utf8',
    );

    expect(adminSrc).toContain('xvn-surface-panel');
    expect(adminSrc).toContain('xvn-hairline-border');
    expect(adminSrc).toContain('--xvn-surface');
    expect(adminSrc).not.toContain('glass-card');
    expect(adminSrc).not.toContain('bg-navy-');

    expect(adminRefSrc).toContain('xvn-surface-panel');
    expect(adminRefSrc).toContain('xvn-hairline-border');
    expect(adminRefSrc).not.toContain('glass-card');
    expect(adminRefSrc).not.toContain('bg-navy-');
  });
});

describe('XEVION Phase 1 repository independence and branding regression suite', () => {
  test('Edge functions contain zero active user-facing AUREVIX or Mintrix branding while preserving legacy TON safety guards', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const functionsDir = path.join(process.cwd(), 'supabase/functions');
    const tsFiles: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(fullPath);
        else if (entry.isFile() && entry.name.endsWith('.ts')) tsFiles.push(fullPath);
      }
    };
    walk(functionsDir);

    for (const filePath of tsFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      expect(content.toLowerCase()).not.toContain('aurevix');
      expect(content.toLowerCase()).not.toContain('mintrix');
    }

    const readFn = (relPath: string) => fs.readFileSync(path.join(functionsDir, relPath), 'utf8');

    const webhookSrc = readFn('telegram-webhook/index.ts');
    expect(webhookSrc).toContain('Welcome to XEVION');
    expect(webhookSrc).toContain('Welcome to XEVION NETWORK — Cloud Mining & AVX Rewards');
    expect(webhookSrc).toContain('Pulse Wheel');
    expect(webhookSrc).toContain('Power. Mine. Evolve.');
    expect(webhookSrc).toContain("text: 'Open XEVION'");

    const setupWebhookSrc = readFn('setup-telegram-webhook/index.ts');
    expect(setupWebhookSrc).toContain("description: 'Open XEVION and start earning'");
    expect(setupWebhookSrc).toContain("description: 'Open XEVION again'");
    expect(setupWebhookSrc).toContain('XEVION NETWORK — Power. Mine. Evolve.');
    expect(setupWebhookSrc).toContain('Pulse Wheel');
    expect(setupWebhookSrc).toContain("text: 'Open XEVION'");

    const depositNotifSrc = readFn('_shared/depositNotifications.ts');
    expect(depositNotifSrc).toContain('with XEVION!');
    expect(depositNotifSrc).toContain('in your XEVION account.');
    expect(depositNotifSrc).toContain("isPlan ? 'Mine' : 'XEVION'");

    const manageNotifSrc = readFn('manage-notifications/index.ts');
    expect(manageNotifSrc).toContain("text: 'Open XEVION'");

    const requestWithdrawalSrc = readFn('request-withdrawal/index.ts');
    expect(requestWithdrawalSrc).toContain("text: 'Open XEVION'");

    const processWithdrawalV2Src = readFn('process-withdrawal-v2/index.ts');
    expect(processWithdrawalV2Src).toContain("text: 'Open XEVION'");
    expect(processWithdrawalV2Src).toContain('Thank you for being part of XEVION.');
    expect(processWithdrawalV2Src).toContain('Please contact XEVION Support if you have questions.');

    const processWithdrawalSrc = readFn('process-withdrawal/index.ts');
    expect(processWithdrawalSrc).toContain("text: 'Open XEVION'");
    expect(processWithdrawalSrc).toContain('Thank you for being part of XEVION.');
    expect(processWithdrawalSrc).toContain('Please contact XEVION Support if you have questions.');

    const replySupportSrc = readFn('reply-support/index.ts');
    expect(replySupportSrc).toContain('XEVION Support Reply Edge Function');
    expect(replySupportSrc).toContain('The XEVION Support Team has replied to your message.');
    expect(replySupportSrc).toContain('Open XEVION Support');
    expect(replySupportSrc).toContain('Thank you for being part of XEVION!');

    const verifyAuthSrc = readFn('verify-auth/index.ts');
    expect(verifyAuthSrc).toContain('Please reopen XEVION.');
    expect(verifyAuthSrc).toContain('Could not initialize your XEVION profile. Please try again.');

    const adminTaskActionSrc = readFn('admin-task-action/index.ts');
    expect(adminTaskActionSrc).toContain("'XEVION Channel'");

    // Legacy TON address guard must remain intact in _shared/core.ts, _shared/config.ts, verify-deposit, and src/lib/config.ts
    const legacyAddress = 'UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E';
    expect(readFn('_shared/core.ts')).toContain(legacyAddress);
    expect(readFn('_shared/config.ts')).toContain(legacyAddress);
    expect(readFn('verify-deposit/index.ts')).toContain(legacyAddress);
    expect(readFn('verify-deposit/index.ts')).toContain('XEVION receiving address');
    const frontendConfigSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/config.ts'), 'utf8');
    expect(frontendConfigSrc).toContain(legacyAddress);
  });

  test('Preserved historical MNX schema contracts and localizeDynamic notification normalizer remain intact', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const localizeSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/localizeDynamic.ts'), 'utf8');
    expect(localizeSrc).toContain('Welcome to AUREVIX');
    expect(localizeSrc).toContain('applyLegacyPhraseNormalization');
    expect(localizeSrc).toContain('\\bMintrix\\b');

    const apiSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/api.ts'), 'utf8');
    expect(apiSrc).toContain("'swap_mnx_ton'");
    expect(apiSrc).toContain('eligible_mnx');
  });

  test('SQL migration 20261228000000 is strictly forward-only, rebrands notifications/tasks/settings, and isolates deposit monitor Vault secrets', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const migrationsDir = path.join(process.cwd(), 'supabase/migrations');
    const files = fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql')).sort();
    const timestamps = files.map((name) => name.split('_')[0]);
    expect(new Set(timestamps).size).toBe(timestamps.length);
    expect(files[files.length - 1]).toBe('20261228000000_xevion_independence_and_branding.sql');

    const migration = fs.readFileSync(
      path.join(migrationsDir, '20261228000000_xevion_independence_and_branding.sql'),
      'utf8',
    );

    expect(migration).toContain("ton_receiving_address = 'REPLACE_WITH_XEVION_TON_ADDRESS'");
    expect(migration).toContain("updated_by = 'xevion-isolation'");

    const cwStart = migration.indexOf('CREATE OR REPLACE FUNCTION public.create_welcome_notification()');
    const cwEnd = migration.indexOf('REVOKE ALL ON FUNCTION public.create_welcome_notification()');
    const cwBody = migration.slice(cwStart, cwEnd);
    expect(cwBody).toContain("'Welcome to XEVION'");
    expect(cwBody).not.toContain('Mintrix');

    // Priority order & branding preserved inside request_withdrawal
    const rwStart = migration.indexOf('CREATE OR REPLACE FUNCTION public.request_withdrawal(');
    const rwEnd = migration.indexOf('REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint)');
    const rwBody = migration.slice(rwStart, rwEnd);
    expect(rwBody).toContain("'— XEVION Team'");
    expect(rwBody).not.toContain('— AUREVIX Team');
    const p1 = rwBody.indexOf("'MINIMUM_WITHDRAWAL'");
    const p2 = rwBody.indexOf("'FREE_MEMBER_BLOCKED'");
    const p3 = rwBody.indexOf("'TASK_COMPLETION_REQUIRED'");
    const p4 = rwBody.indexOf("'TASK_UPGRADE_REQUIRED'");
    const p5 = rwBody.indexOf("'NEXT_PLAN_UPGRADE_REQUIRED'");
    expect(p1).toBeGreaterThan(-1);
    expect(p2).toBeGreaterThan(p1);
    expect(p3).toBeGreaterThan(p2);
    expect(p4).toBeGreaterThan(p3);
    expect(p5).toBeGreaterThan(p4);

    // Branding inside process_withdrawal_admin
    const pwaStart = migration.indexOf('CREATE OR REPLACE FUNCTION public.process_withdrawal_admin(');
    const pwaEnd = migration.indexOf('REVOKE ALL ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text)');
    const pwaBody = migration.slice(pwaStart, pwaEnd);
    expect(pwaBody).toContain('Contact XEVION Support if you need assistance.');
    expect(pwaBody).not.toContain('Contact AUREVIX Support');

    // Service-role-only execution locks
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.create_welcome_notification() FROM PUBLIC, anon, authenticated;');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC, anon, authenticated;');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM PUBLIC, anon, authenticated;');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) TO service_role;');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.invoke_deposit_monitor() FROM PUBLIC, anon, authenticated;');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.invoke_deposit_monitor() TO postgres, service_role;');

    // Vault secrets & cron isolation strictly XEVION
    const idmStart = migration.indexOf('CREATE OR REPLACE FUNCTION public.invoke_deposit_monitor()');
    const idmEnd = migration.indexOf('REVOKE ALL ON FUNCTION public.invoke_deposit_monitor()');
    const idmBody = migration.slice(idmStart, idmEnd);
    expect(idmBody).toContain("WHERE name = 'xevion_deposit_monitor_url'");
    expect(idmBody).toContain("WHERE name = 'xevion_deposit_monitor_key'");
    expect(idmBody).not.toContain('aurevix_deposit_monitor_url');
    expect(idmBody).not.toContain('aurevix_deposit_monitor_key');
    expect(idmBody).toContain("v_clean_url ~* 'aurevix'");
    expect(migration).toContain("'xevion-deposit-monitor'");
  });

  test('GitHub Actions workflows fail closed without XEVION_DEPLOY_ENABLED and enforce XEVION targets', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const ciWorkflow = fs.readFileSync(path.join(process.cwd(), '.github/workflows/ci-deploy.yml'), 'utf8');
    expect(ciWorkflow).toContain('name: XEVION CI and Deploy');
    expect(ciWorkflow).toContain('group: xevion-ci-deploy-${{ github.ref }}');
    expect(ciWorkflow).toContain("vars.XEVION_DEPLOY_ENABLED == 'true'");
    expect(ciWorkflow).toContain('XEVION_EXPECTED_SUPABASE_PROJECT_REF');
    expect(ciWorkflow).toContain('if [ "$SUPABASE_PROJECT_REF" != "$XEVION_EXPECTED_SUPABASE_PROJECT_REF" ]; then');
    expect(ciWorkflow).toContain('if [ "$CLOUDFLARE_PAGES_PROJECT" = "aurevix-app" ]; then');
    expect(ciWorkflow).toContain('if [ "$CLOUDFLARE_PAGES_PROJECT" != "xevion-network" ]; then');
    expect(ciWorkflow).toContain('Link XEVION Supabase project');
    expect(ciWorkflow).toContain('if [ "$normalized_supabase_url" != "$expected_supabase_url" ]; then');
    expect(ciWorkflow).not.toContain('Link AUREVIX Supabase project');

    const keepaliveWorkflow = fs.readFileSync(path.join(process.cwd(), '.github/workflows/supabase-keepalive.yml'), 'utf8');
    expect(keepaliveWorkflow).toContain('name: XEVION Supabase Keep-Alive');
    expect(keepaliveWorkflow).toContain('group: xevion-supabase-keepalive');
    expect(keepaliveWorkflow).toContain("if: vars.XEVION_DEPLOY_ENABLED == 'true'");
    expect(keepaliveWorkflow).toContain('XEVION_EXPECTED_SUPABASE_PROJECT_REF');
    expect(keepaliveWorkflow).toContain('if [ "$base_url" != "$expected_url" ]; then');
    expect(keepaliveWorkflow).not.toContain('aurevix');
  });

  test('Static headers, deploy state, and .bolt/memory.md are clean of Mintrix/AUREVIX links and properly serve xevion-icon.svg', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');

    const headers = fs.readFileSync(path.join(process.cwd(), 'public/_headers'), 'utf8');
    expect(headers).toContain('/tonconnect-manifest.json');
    expect(headers).toContain('/tonconnect-icon.png');
    expect(headers).toContain('/xevion-icon.svg');
    expect(headers).toContain('Content-Type: image/svg+xml; charset=utf-8');

    const deployState = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'supabase/functions-deploy-state.json'), 'utf8'),
    ) as { projectId?: string };
    expect(deployState.projectId).toBe('');

    const boltMemory = fs.readFileSync(path.join(process.cwd(), '.bolt/memory.md'), 'utf8');
    expect(boltMemory).toContain('XEVION NETWORK');
    expect(boltMemory).not.toContain('MintrixEarnBot');
    expect(boltMemory).not.toContain('-1004404231326');
  });
});




