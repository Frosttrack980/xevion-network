import { supabase } from './supabase';
import type { Profile, Notification, Transaction, Task, TaskCompletion, Referral, InvestmentPlan, UserPlan, DepositVerification, WithdrawalRequest, SpinPrize, SpinHistory, SwapTransaction, SwapSettings } from './supabase';
import { APP_CONFIG, getOfficialChannelUrl } from './config';
import { getTGUser, getStartParam, getInitData, initTelegram, clearCachedInitData, isInsideTelegram, isDemoMode } from './telegram';
import { getClientTimeZone, isValidTonAddress } from './format';
import {
  filterDepositsForRetry,
  getPendingDepositSubmissions,
  removePendingDepositSubmission,
  resolveVerifyDepositInvokeResult,
  savePendingDepositSubmission,
  shouldClearPendingDepositRecovery,
} from './depositHelpers';
import { createAsyncCoalescer, createTrailingCooldown, promiseWithTimeout } from './requestCache';
import { computeSwapQuote, DEFAULT_SWAP_SETTINGS, normalizeSwapSettings } from './swapHelpers';
import { miningClaimProfilePatch, miningClaimRate, walletMutationProfilePatch, type MiningClaimResult, type WalletMutationResult } from './miningHelpers';

const DEMO_PROFILE_ID = '00000000-0000-0000-0000-000000000001';
const DEMO_ACTION_ERROR = 'Open XEVION in Telegram to use this feature.';
const REFERRAL_KEY = 'xevion_referral_code';

const FAST_REQUEST_TIMEOUT_MS = 12_000;
const AUTH_REQUEST_TIMEOUT_MS = 15_000;
const DEPOSIT_SUBMIT_TIMEOUT_MS = 55_000;
const DEPOSIT_RETRY_TIMEOUT_MS = 25_000;
const PENDING_DEPOSIT_COOLDOWN_MS = 25_000;

const catalogCache = createAsyncCoalescer<{ data: Record<string, unknown> | null; error: string | null }>(30_000, 40);
const withdrawalMinCache = createAsyncCoalescer<number | null>(30_000, 4);
const userReadCache = createAsyncCoalescer<unknown>(2_000, 120);
const miningClaimCoalescer = createAsyncCoalescer<MiningClaimResult>(0, 20);
const pendingDepositCooldowns = new Map<string, ReturnType<typeof createTrailingCooldown>>();
const verifiedProfileMiningRateMap = new Map<string, number>();
let syncedProfileTimeZoneKey: string | null = null;

export function getVerifiedProfileMiningRate(profileId: string | null | undefined): number | null {
  if (!profileId) return null;
  const rate = verifiedProfileMiningRateMap.get(profileId);
  return typeof rate === 'number' && Number.isFinite(rate) ? rate : null;
}

function invalidateUserReadCaches(profileId?: string) {
  if (profileId) {
    userReadCache.invalidatePrefix(`${profileId}:`);
  } else {
    userReadCache.invalidate();
  }
}

function getPendingDepositCooldown(profileId: string) {
  let entry = pendingDepositCooldowns.get(profileId);
  if (!entry) {
    entry = createTrailingCooldown(PENDING_DEPOSIT_COOLDOWN_MS);
    pendingDepositCooldowns.set(profileId, entry);
  }
  return entry;
}

function getReferralCode(): string | null {
  if (typeof window === 'undefined') return null;
  const startParam = getStartParam();
  const fromLink = startParam?.startsWith('ref_') ? startParam.slice(4) : null;
  if (fromLink) {
    try { localStorage.setItem(REFERRAL_KEY, fromLink); } catch { /* ignore */ }
    return fromLink;
  }
  try {
    const stored = localStorage.getItem(REFERRAL_KEY);
    return stored || null;
  } catch {
    return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function verifiedRpc<T = any>(rpc: string, params: Record<string, unknown>): Promise<{ data: T | null; error: string | null }> {
  const initData = getInitData();
  if (!initData) return { data: null, error: DEMO_ACTION_ERROR };
  const tgId = typeof params.p_tg_id === 'number' && Number.isSafeInteger(params.p_tg_id) ? params.p_tg_id : null;
  const clientTimeZone = getClientTimeZone();
  const syncKey = tgId !== null && clientTimeZone ? `${tgId}:${clientTimeZone}` : null;
  const shouldSyncTimeZone = Boolean(syncKey && syncedProfileTimeZoneKey !== syncKey);
  try {
    const { data, error } = await promiseWithTimeout(
      supabase.functions.invoke('rpc', {
        body: {
          initData,
          rpc,
          params,
          ...(shouldSyncTimeZone && clientTimeZone ? { timezone: clientTimeZone } : {}),
        },
      }),
      FAST_REQUEST_TIMEOUT_MS,
      'Request timed out',
    );
    if (error) {
      const message = await readInvokeErrorMessage(error, 'Request could not be completed');
      return { data: null, error: message };
    }
    if (shouldSyncTimeZone && syncKey) {
      syncedProfileTimeZoneKey = syncKey;
    }
    if (data?.error) {
      return {
        data: null,
        error: typeof data.message === 'string' ? data.message : data.error,
      };
    }
    return { data: (data?.data ?? null) as T | null, error: null };
  } catch {
    return { data: null, error: 'Request could not be completed' };
  }
}

type PublicCatalogResource =
  | 'investment_plans'
  | 'tasks'
  | 'spin_prizes'
  | 'deposit_settings'
  | 'swap_settings'
  | 'withdrawal_settings'
  | 'referral_settings';

export type PublicReferralSettings = {
  id: number;
  wallet_connection_required: boolean;
};

export type PublicWithdrawalSettings = {
  id: number;
  minimum_withdrawal_ton: number | null;
  free_withdrawal_enabled: boolean;
  show_next_plan_upgrade_requirement: boolean;
  task_completion_requirement_enabled: boolean;
  minimum_completed_tasks: number;
  task_upgrade_requirement_enabled: boolean;
};

export type DepositSettings = {
  id: number;
  ton_receiving_address: string | null;
  updated_at?: string | null;
};

function getDemoPlans(): InvestmentPlan[] {
  const now = new Date().toISOString();
  return [
    { id: 'plan-free', name: 'Free Plan', description: 'Starter cloud mining', icon: 'pickaxe', mining_rate: 0.05 / 24, price: 0, daily_roi: 5, duration_days: 0, is_active: true, sort_order: 0, created_at: now },
    { id: 'plan-starter', name: 'Starter', description: 'Entry boost plan', icon: 'rocket', mining_rate: 0.0125, price: 5, daily_roi: 6, duration_days: 0, is_active: true, sort_order: 1, created_at: now },
    { id: 'plan-bronze', name: 'Bronze', description: 'Bronze mining tier', icon: 'award', mining_rate: 0.040625, price: 15, daily_roi: 6.5, duration_days: 0, is_active: true, sort_order: 2, created_at: now },
    { id: 'plan-silver', name: 'Silver', description: 'Silver mining tier', icon: 'star', mining_rate: 0.0875, price: 30, daily_roi: 7, duration_days: 0, is_active: true, sort_order: 3, created_at: now },
    { id: 'plan-gold', name: 'Gold', description: 'Gold mining tier', icon: 'crown', mining_rate: 0.15625, price: 50, daily_roi: 7.5, duration_days: 0, is_active: true, sort_order: 4, created_at: now },
  ];
}

function getDemoTasks(): Task[] {
  return [
    { id: 'task-1', title: 'Join XEVION Announcements', description: 'Stay updated with official XEVION news', reward: 0.5, reward_currency: 'AVX', action_url: getOfficialChannelUrl() || null, icon: 'send', is_active: true, verification_type: null, verification_channel_id: null, verification_channel_username: null, verification_requirement: null, sort_order: 1 },
    { id: 'task-2', title: 'Follow XEVION on X', description: 'Follow our official X account', reward: 0.3, reward_currency: 'AVX', action_url: 'https://x.com', icon: 'twitter', is_active: true, verification_type: null, verification_channel_id: null, verification_channel_username: null, verification_requirement: null, sort_order: 2 },
  ];
}

async function invokePublicCatalog<T extends Record<string, unknown>>(
  resource: PublicCatalogResource,
  extra?: { planId?: string },
  fallbackError = 'Could not load catalog data. Please try again.',
  bypassCache = false,
): Promise<{ data: T | null; error: string | null }> {
  const initData = getInitData();
  if (!initData) {
    return { data: null, error: 'Open XEVION in Telegram to continue.' };
  }
  const cacheKey = extra?.planId ? `${resource}:${extra.planId}` : resource;
  const result = await catalogCache.run(
    cacheKey,
    async () => {
      try {
        const { data, error } = await promiseWithTimeout(
          supabase.functions.invoke('public-catalog', {
            body: { initData, resource, ...(extra ?? {}) },
          }),
          FAST_REQUEST_TIMEOUT_MS,
          fallbackError,
        );
        if (error) {
          const message = await readInvokeErrorMessage(error, fallbackError);
          return { data: null, error: message };
        }
        if (!data || typeof data !== 'object' || (data as { error?: unknown }).error) {
          const msg = typeof (data as { error?: unknown } | null)?.error === 'string'
            ? (data as { error: string }).error
            : fallbackError;
          return { data: null, error: msg };
        }
        return { data: data as Record<string, unknown>, error: null };
      } catch {
        return { data: null, error: fallbackError };
      }
    },
    { bypassCache, shouldCache: (res) => res.error === null && res.data !== null },
  );
  return { data: result.data as T | null, error: result.error };
}
const DEMO_BALANCES_KEY = 'xevion_demo_balances_v2';
const DEMO_SWAP_HISTORY_KEY = 'xevion_demo_swap_history';

type DemoBalances = { balance: number; ton_balance: number };

function readDemoBalances(): DemoBalances {
  if (typeof sessionStorage === 'undefined') return { balance: 1240, ton_balance: 2500 };
  try {
    const stored = JSON.parse(sessionStorage.getItem(DEMO_BALANCES_KEY) ?? 'null') as Partial<DemoBalances> | null;
    if (typeof stored?.balance === 'number' && typeof stored.ton_balance === 'number') return stored as DemoBalances;
  } catch {
    // Use the default demo balances.
  }
  return { balance: 1240, ton_balance: 2500 };
}

function getDemoProfile(): Profile {
  const now = new Date().toISOString();
  return {
    id: DEMO_PROFILE_ID,
    tg_id: 999999999,
    username: 'demouser',
    first_name: 'Demo',
    last_name: 'User',
    photo_url: null,
    balance: readDemoBalances().balance,
    mining_power: 0.42,
    energy: 86,
    max_energy: 100,
    last_mine_at: now,
    total_mined: 8420,
    referral_code: 'demo2026',
    referred_by: null,
    daily_streak: 7,
    last_daily_claim: null,
    last_spin_at: null,
    spin_count: 3,
    created_at: now,
    plan_id: null,
    total_deposited: 25,
    withdrawable_balance: 18.5,
    wallet_address: null,
    first_wallet_connected_at: null,
    withdrawal_verified: false,
    verified_deposit: true,
    bonus_spins: 2,
    notifications_enabled: true,
    is_banned: false,
    ton_balance: readDemoBalances().ton_balance,
    eligible_mnx: 18.5,
    eligible_ton: Math.max(readDemoBalances().ton_balance - 250, 0),
    free_withdrawal_override: null,
  };
}

async function readInvokeErrorMessage(error: unknown, fallback: string): Promise<string> {
  if (error && typeof error === 'object' && 'context' in error) {
    const context = (error as { context?: unknown }).context;
    if (context && typeof (context as Response).clone === 'function') {
      try {
        const payload = await (context as Response).clone().json() as { error?: unknown; message?: unknown } | null;
        if (typeof payload?.error === 'string' && payload.error.trim()) return payload.error;
        if (typeof payload?.message === 'string' && payload.message.trim()) return payload.message;
      } catch {
        // Ignore non-JSON error bodies and fall back to default message.
      }
    }
  }
  return fallback;
}

export async function getOrCreateProfile(): Promise<Profile | null> {
  initTelegram();
  const initData = getInitData();
  if (!isInsideTelegram()) return getDemoProfile();
  if (!initData) throw new Error('Telegram session data is missing. Open XEVION from the bot menu.');

  const tgUser = getTGUser();

  let existing: Profile | null = null;
  let verifiedTgId: number | null = null;
  try {
    const { data: verifyResult, error: verifyError } = await promiseWithTimeout(
      supabase.functions.invoke('verify-auth', {
        body: {
          initData,
          referralCode: getReferralCode(),
          expectedBotUsername: APP_CONFIG.telegramBotUsername || undefined,
          timezone: getClientTimeZone() || undefined,
        },
      }),
      AUTH_REQUEST_TIMEOUT_MS,
      'Telegram verification timed out. Please try again.',
    );
    if (verifyError) {
      clearCachedInitData();
      throw new Error(await readInvokeErrorMessage(verifyError, 'Telegram verification service is unavailable'));
    }
    if (!verifyResult?.valid) {
      clearCachedInitData();
      throw new Error(verifyResult?.error ?? 'Telegram session is invalid or expired');
    }
    if (typeof verifyResult.user?.id !== 'number' || (tgUser && verifyResult.user.id !== tgUser.id)) {
      clearCachedInitData();
      throw new Error('Telegram account could not be verified');
    }
    verifiedTgId = verifyResult.user.id;
    // verify-auth now returns the caller's profile row via the service role, so
    // we never need a direct anon SELECT on profiles (which is now denied).
    if (verifyResult.profile) {
      existing = verifyResult.profile as Profile;
      if (typeof verifyResult.miningRate === 'number' && Number.isFinite(verifyResult.miningRate)) {
        verifiedProfileMiningRateMap.set(existing.id, verifyResult.miningRate);
      }
    } else if (typeof verifyResult.error === 'string' && verifyResult.error.trim()) {
      throw new Error(verifyResult.error);
    }
  } catch (error) {
    throw error instanceof Error ? error : new Error('Telegram verification failed');
  }

  const refCode = getReferralCode();

  if (existing) {
    if (refCode && (existing.referred_by || refCode === String(verifiedTgId) || refCode === existing.referral_code)) {
      try { localStorage.removeItem(REFERRAL_KEY); } catch { /* ignore */ }
    } else if (refCode && !existing.referred_by && verifiedTgId !== null) {
      const applyParams = {
        p_new_profile_id: existing.id,
        p_referral_code: refCode,
        p_tg_id: verifiedTgId,
      };
      let result = await verifiedRpc('apply_referral', applyParams);
      if (result.error) result = await verifiedRpc('apply_referral', applyParams);
      const isTerminalReferralError = result.error === 'Referral already applied'
        || result.error === 'Cannot refer yourself'
        || result.error === 'Invalid referral code';
      if (result.error && !isTerminalReferralError) {
        console.warn('apply_referral failed:', result.error);
      } else {
        try { localStorage.removeItem(REFERRAL_KEY); } catch { /* ignore */ }
        if (!result.error) {
          // Re-fetch the profile so referred_by reflects the applied referral
          const { data: refreshed } = await supabase.functions.invoke('verify-auth', {
            body: { initData, timezone: getClientTimeZone() || undefined },
          });
          if (refreshed?.profile) {
            existing = refreshed.profile as Profile;
            if (typeof refreshed.miningRate === 'number' && Number.isFinite(refreshed.miningRate)) {
              verifiedProfileMiningRateMap.set(existing.id, refreshed.miningRate);
            }
          }
        }
      }
    }
    const resolvedTz = getClientTimeZone();
    if (resolvedTz && existing.timezone === resolvedTz && verifiedTgId !== null) {
      syncedProfileTimeZoneKey = `${verifiedTgId}:${resolvedTz}`;
    } else {
      syncedProfileTimeZoneKey = null;
    }
    return existing as Profile;
  }

  // New Telegram users have their profile created server-side by verify-auth
  // (profiles INSERT is no longer granted to anon/authenticated). If verify-auth
  // could not create it, we cannot proceed.
  throw new Error('Could not create your profile. Please reopen XEVION from Telegram and try again.');
}

let resumeTimeZoneSyncInFlight: Promise<string | null> | null = null;
let lastFailedResumeTimeZoneSync: { key: string; at: number } | null = null;
const FAILED_TIMEZONE_RETRY_BACKOFF_MS = 5_000;

export async function syncProfileTimeZoneIfNeeded(profile: Profile | null): Promise<string | null> {
  if (!profile || isDemoMode() || !isInsideTelegram()) return null;
  const initData = getInitData();
  const clientTimeZone = getClientTimeZone();
  if (!initData || !clientTimeZone) return null;
  const syncKey = `${profile.tg_id}:${clientTimeZone}`;
  if (profile.timezone === clientTimeZone || syncedProfileTimeZoneKey === syncKey) {
    syncedProfileTimeZoneKey = syncKey;
    return null;
  }
  if (resumeTimeZoneSyncInFlight) return resumeTimeZoneSyncInFlight;
  const now = Date.now();
  if (
    lastFailedResumeTimeZoneSync
    && lastFailedResumeTimeZoneSync.key === syncKey
    && now - lastFailedResumeTimeZoneSync.at < FAILED_TIMEZONE_RETRY_BACKOFF_MS
  ) {
    return null;
  }

  resumeTimeZoneSyncInFlight = (async () => {
    try {
      const { data, error } = await promiseWithTimeout(
        supabase.functions.invoke('verify-auth', {
          body: {
            initData,
            expectedBotUsername: APP_CONFIG.telegramBotUsername || undefined,
            timezone: clientTimeZone,
          },
        }),
        FAST_REQUEST_TIMEOUT_MS,
        'Request timed out',
      );
      if (!error && data?.valid && data?.profile) {
        lastFailedResumeTimeZoneSync = null;
        const updatedTz = (data.profile as Profile).timezone ?? clientTimeZone;
        if (updatedTz) {
          syncedProfileTimeZoneKey = `${profile.tg_id}:${updatedTz}`;
        }
        return updatedTz;
      }
      lastFailedResumeTimeZoneSync = { key: syncKey, at: Date.now() };
    } catch {
      lastFailedResumeTimeZoneSync = { key: syncKey, at: Date.now() };
    } finally {
      resumeTimeZoneSyncInFlight = null;
    }
    return null;
  })();

  return resumeTimeZoneSyncInFlight;
}

export async function fetchNotifications(profileId: string): Promise<{ data: Notification[]; error: string | null }> {
  if (!profileId) return { data: [], error: null };
  if (!getInitData() && !isDemoMode()) return { data: [], error: null };
  if (!getInitData() && isDemoMode()) {
    return {
      data: [{
        id: 'demo-welcome-notification',
        profile_id: profileId,
        title: 'Welcome to XEVION',
        message: 'Your notifications will appear here. Stay tuned for rewards, updates, and account activity.',
        type: 'info',
        delivery_channel: 'both',
        support_message_id: null,
        campaign_id: null,
        event_key: null,
        withdrawal_request_id: null,
        read_at: null,
        recalled_at: null,
        created_at: new Date().toISOString(),
      }],
      error: null,
    };
  }
  return userReadCache.run(
    `${profileId}:notifications`,
    async () => {
      try {
        const { data, error } = await promiseWithTimeout(
          supabase.functions.invoke('manage-notifications', {
            body: {
              initData: getInitData(),
              action: 'list',
              timezone: getClientTimeZone() || undefined,
            },
          }),
          FAST_REQUEST_TIMEOUT_MS,
          'Could not load notifications',
        );
        if (error || data?.error) return { data: [], error: 'Could not load notifications' };
        return { data: (data?.notifications ?? []) as Notification[], error: null };
      } catch {
        return { data: [], error: 'Could not load notifications' };
      }
    },
    { shouldCache: (res) => (res as { error: string | null }).error === null },
  ) as Promise<{ data: Notification[]; error: string | null }>;
}

export async function markNotificationRead(notificationId: string): Promise<{ error: string | null }> {
  if (!getInitData()) return { error: null };
  try {
    const { data, error } = await promiseWithTimeout(
      supabase.functions.invoke('manage-notifications', {
        body: { initData: getInitData(), action: 'read', notificationId },
      }),
      FAST_REQUEST_TIMEOUT_MS,
    );
    if (!error && !data?.error) invalidateUserReadCaches();
    return { error: error || data?.error ? 'Could not update notification' : null };
  } catch {
    return { error: 'Could not update notification' };
  }
}

export async function markAllNotificationsRead(): Promise<{ error: string | null }> {
  if (!getInitData()) return { error: null };
  try {
    const { data, error } = await promiseWithTimeout(
      supabase.functions.invoke('manage-notifications', {
        body: { initData: getInitData(), action: 'read_all' },
      }),
      FAST_REQUEST_TIMEOUT_MS,
    );
    if (!error && !data?.error) invalidateUserReadCaches();
    return { error: error || data?.error ? 'Could not update notifications' : null };
  } catch {
    return { error: 'Could not update notifications' };
  }
}

export async function fetchTransactionsResult(
  profileId: string,
  tgId: number,
  type?: Transaction['type'],
  offset = 0,
  limit = 50,
  options: { bypassCache?: boolean } = {},
): Promise<{ data: Transaction[]; error: string | null }> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) {
    return { data: [], error: null };
  }

  return userReadCache.run(
    `${profileId}:transactions:${type ?? 'all'}:${offset}:${limit}`,
    async () => {
      const { data, error } = await verifiedRpc<Transaction[]>('get_my_transactions', {
        p_profile_id: profileId,
        p_tg_id: tgId,
        p_type: type ?? null,
        p_limit: limit,
        p_offset: offset,
      });
      if (error) {
        return { data: [], error: 'Could not load activity' };
      }
      const rows = (data ?? []).map((row) => {
        const value = row as Transaction & {
          out_id?: string;
          out_profile_id?: string;
          out_type?: Transaction['type'];
          out_amount?: number;
          out_status?: Transaction['status'];
          out_description?: string | null;
          out_created_at?: string;
          out_tx_hash?: string | null;
          out_token?: string | null;
          out_admin_note?: string | null;
        };
        return {
          id: value.id ?? value.out_id ?? '',
          profile_id: value.profile_id ?? value.out_profile_id ?? profileId,
          type: value.type ?? value.out_type ?? 'verification',
          amount: Number(value.amount ?? value.out_amount ?? 0),
          status: value.status ?? value.out_status ?? 'failed',
          description: value.description ?? value.out_description ?? null,
          created_at: value.created_at ?? value.out_created_at ?? '',
          tx_hash: value.tx_hash ?? value.out_tx_hash ?? null,
          token: value.token ?? value.out_token ?? null,
          admin_note: value.admin_note ?? value.out_admin_note ?? null,
        };
      });
      return { data: rows, error: null };
    },
    {
      bypassCache: options.bypassCache,
      shouldCache: (result) => (result as { error: string | null }).error === null,
    },
  ) as Promise<{ data: Transaction[]; error: string | null }>;
}

export async function fetchTransactions(
  profileId: string,
  tgId: number,
  type?: Transaction['type'],
  offset = 0,
  limit = 50,
): Promise<Transaction[]> {
  const result = await fetchTransactionsResult(profileId, tgId, type, offset, limit);
  return result.data;
}

export async function fetchTasksResult(bypassCache = false): Promise<{ data: Task[]; error: string | null }> {
  if (isDemoMode()) return { data: getDemoTasks(), error: null };
  const { data, error } = await invokePublicCatalog<{ items?: Task[] }>(
    'tasks',
    undefined,
    'Could not load tasks. Please try again.',
    bypassCache,
  );
  if (error) {
    return { data: [], error };
  }
  return { data: Array.isArray(data?.items) ? data.items : [], error: null };
}

export async function fetchTasks(): Promise<Task[]> {
  const result = await fetchTasksResult();
  return result.data;
}

export async function fetchTaskCompletionsResult(
  profileId: string,
  tgId: number,
): Promise<{ data: TaskCompletion[]; error: string | null }> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) return { data: [], error: null };
  return userReadCache.run(
    `${profileId}:task_completions`,
    async () => {
      const { data, error } = await verifiedRpc<Array<TaskCompletion & {
        out_id?: string;
        out_profile_id?: string;
        out_task_id?: string;
        out_completed_at?: string;
        out_verified_at?: string | null;
        out_channel_id?: string | null;
        out_reward?: number | null;
        out_reward_currency?: string | null;
      }>>('get_my_task_completions', {
        p_profile_id: profileId,
        p_tg_id: tgId,
      });
      if (error) {
        return { data: [], error: 'Could not load task progress. Please try again.' };
      }
      return {
        data: (data ?? []).map((row) => {
          const rawCurrency = row.reward_currency ?? row.out_reward_currency ?? null;
          return {
            id: row.id ?? row.out_id ?? '',
            profile_id: row.profile_id ?? row.out_profile_id ?? profileId,
            task_id: row.task_id ?? row.out_task_id ?? '',
            completed_at: row.completed_at ?? row.out_completed_at ?? '',
            channel_id: row.channel_id ?? row.out_channel_id ?? null,
            reward: row.reward ?? row.out_reward ?? null,
            reward_currency: rawCurrency ? (rawCurrency.toUpperCase() === 'TON' ? 'TON' : 'AVX') : null,
          };
        }),
        error: null,
      };
    },
    { shouldCache: (res) => (res as { error: string | null }).error === null },
  ) as Promise<{ data: TaskCompletion[]; error: string | null }>;
}

export async function fetchTaskCompletions(profileId: string, tgId: number): Promise<TaskCompletion[]> {
  const result = await fetchTaskCompletionsResult(profileId, tgId);
  return result.data;
}

export async function fetchReferralsResult(
  referrerId: string,
  tgId: number,
): Promise<{ data: Referral[]; error: string | null }> {
  if (isDemoMode() || referrerId === DEMO_PROFILE_ID) return { data: [], error: null };
  return userReadCache.run(
    `${referrerId}:referrals`,
    async () => {
      const { data, error } = await verifiedRpc<Array<Referral & {
        out_id?: string;
        out_referrer_id?: string;
        out_referred_id?: string;
        out_bonus_paid?: boolean;
        out_created_at?: string;
        out_referred_username?: string | null;
        out_referred_first_name?: string | null;
        out_referred_last_name?: string | null;
        out_referred_verified_deposit?: boolean;
        out_referred_wallet_address?: string | null;
        out_referred_total_deposited?: number;
        out_referred_has_confirmed_deposit?: boolean;
        out_referred_first_wallet_connected_at?: string | null;
      }>>('get_my_referrals', {
        p_profile_id: referrerId,
        p_tg_id: tgId,
      });
      if (error) return { data: [], error: 'Could not load referrals.' };
      return {
        data: (data ?? []).map((row) => ({
          id: row.id ?? row.out_id ?? '',
          referrer_id: row.referrer_id ?? row.out_referrer_id ?? referrerId,
          referred_id: row.referred_id ?? row.out_referred_id ?? '',
          bonus_paid: row.bonus_paid ?? row.out_bonus_paid ?? false,
          created_at: row.created_at ?? row.out_created_at ?? '',
          referred_username: row.referred_username ?? row.out_referred_username ?? null,
          referred_first_name: row.referred_first_name ?? row.out_referred_first_name ?? null,
          referred_last_name: row.referred_last_name ?? row.out_referred_last_name ?? null,
          referred_verified_deposit: row.referred_verified_deposit ?? row.out_referred_verified_deposit ?? false,
          referred_wallet_address: row.referred_wallet_address ?? row.out_referred_wallet_address ?? null,
          referred_first_wallet_connected_at:
            row.referred_first_wallet_connected_at ?? row.out_referred_first_wallet_connected_at ?? null,
          referred_total_deposited: row.referred_total_deposited ?? row.out_referred_total_deposited ?? 0,
          referred_has_confirmed_deposit: row.referred_has_confirmed_deposit ?? row.out_referred_has_confirmed_deposit ?? false,
        })),
        error: null,
      };
    },
    { shouldCache: (res) => (res as { error: string | null }).error === null },
  ) as Promise<{ data: Referral[]; error: string | null }>;
}

export async function fetchReferrals(referrerId: string, tgId: number): Promise<Referral[]> {
  const result = await fetchReferralsResult(referrerId, tgId);
  return result.data;
}

export type ReferralStats = {
  total_referrals: number;
  active_referrals: number;
  total_earnings: number;
};

export async function fetchReferralStats(
  profileId: string,
  tgId: number,
): Promise<{ data: ReferralStats | null; error: string | null }> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) {
    return { data: { total_referrals: 0, active_referrals: 0, total_earnings: 0 }, error: null };
  }
  return userReadCache.run(
    `${profileId}:referral_stats`,
    async () => {
      const { data, error } = await verifiedRpc<ReferralStats>('get_referral_stats', {
        p_profile_id: profileId,
        p_tg_id: tgId,
      });
      if (error) return { data: null, error };
      if (data && typeof data === 'object' && 'error' in data) {
        return { data: null, error: 'Could not verify referral statistics' };
      }
      return { data: data as ReferralStats, error: null };
    },
    { shouldCache: (res) => (res as { error: string | null }).error === null },
  ) as Promise<{ data: ReferralStats | null; error: string | null }>;
}

export async function fetchReferralDisplaySettings(bypassCache = true): Promise<PublicReferralSettings> {
  if (isDemoMode()) {
    return { id: 1, wallet_connection_required: false };
  }
  const { data, error } = await invokePublicCatalog<{ item?: PublicReferralSettings | null }>(
    'referral_settings',
    undefined,
    'Could not load referral settings.',
    bypassCache,
  );
  if (error || !data?.item) {
    return { id: 1, wallet_connection_required: false };
  }
  return {
    id: Number(data.item.id ?? 1),
    wallet_connection_required: Boolean(data.item.wallet_connection_required),
  };
}

export async function claimDailyReward(profileId: string, tgId: number) {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  const { data, error } = await verifiedRpc('claim_daily_reward', { p_profile_id: profileId, p_tg_id: tgId });
  if (error) return { error };
  invalidateUserReadCaches(profileId);
  return data;
}

export async function fetchWithdrawalTimingNotice(tgId: number): Promise<boolean> {
  if (isDemoMode()) return false;
  const { data, error } = await verifiedRpc<boolean>('get_withdrawal_timing_notice', { p_tg_id: tgId });
  return !error && data === true;
}

export async function fetchWithdrawalMinimum(): Promise<number | null> {
  return withdrawalMinCache.run(
    'withdrawal_minimum',
    async () => {
      try {
        const { data, error } = await promiseWithTimeout(
          Promise.resolve(supabase.rpc('get_withdrawal_minimum')),
          FAST_REQUEST_TIMEOUT_MS,
          'Could not load withdrawal minimum',
        );
        if (error) return null;
        const minimum = Number(data);
        return Number.isFinite(minimum) && minimum > 0 ? minimum : null;
      } catch {
        return null;
      }
    },
    { shouldCache: (value) => value !== null },
  );
}

export async function fetchWithdrawalDisplaySettings(bypassCache = true): Promise<PublicWithdrawalSettings | null> {
  if (isDemoMode()) {
    return {
      id: 1,
      minimum_withdrawal_ton: 5,
      free_withdrawal_enabled: false,
      show_next_plan_upgrade_requirement: false,
      task_completion_requirement_enabled: false,
      minimum_completed_tasks: 1,
      task_upgrade_requirement_enabled: false,
    };
  }
  const { data, error } = await invokePublicCatalog<{ item?: PublicWithdrawalSettings | null }>(
    'withdrawal_settings',
    undefined,
    'Could not load withdrawal settings.',
    bypassCache,
  );
  if (error || !data?.item) return null;
  const minimum = Number(data.item.minimum_withdrawal_ton);
  const minimumCompletedTasks = Number(data.item.minimum_completed_tasks ?? 1);
  return {
    id: Number(data.item.id ?? 1),
    minimum_withdrawal_ton: Number.isFinite(minimum) && minimum > 0 ? minimum : null,
    free_withdrawal_enabled: Boolean(data.item.free_withdrawal_enabled),
    show_next_plan_upgrade_requirement: Boolean(data.item.show_next_plan_upgrade_requirement),
    task_completion_requirement_enabled: Boolean(data.item.task_completion_requirement_enabled),
    minimum_completed_tasks: Number.isInteger(minimumCompletedTasks) && minimumCompletedTasks >= 1
      ? minimumCompletedTasks
      : 1,
    task_upgrade_requirement_enabled: Boolean(data.item.task_upgrade_requirement_enabled),
  };
}

export async function processSpin(profileId: string, tgId: number) {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  const { data, error } = await verifiedRpc('process_spin', { p_profile_id: profileId, p_tg_id: tgId });
  if (error) return { error };
  invalidateUserReadCaches(profileId);
  return data;
}

export type ClaimableBonusGrant = {
  id: string;
  amount: number;
  remaining: number;
  reason: string | null;
  granted_at: string;
  claim_deadline: string | null;
};

export type ClaimedBonusGrant = {
  id: string;
  remaining: number;
  expires_at: string | null;
};

export type BonusSpinClaimState = {
  balance: number;
  claimable: ClaimableBonusGrant[];
  claimed: ClaimedBonusGrant[];
};

export async function fetchClaimableBonusGrants(
  profileId: string,
  tgId: number,
): Promise<{ data: BonusSpinClaimState | null; error: string | null }> {
  if (isDemoMode()) {
    return { data: { balance: 0, claimable: [], claimed: [] }, error: null };
  }
  const { data, error } = await verifiedRpc('get_claimable_bonus_grants', {
    p_profile_id: profileId,
    p_tg_id: tgId,
  });
  if (error) return { data: null, error };
  if (data && data.error) return { data: null, error: data.error };
  return { data: data as BonusSpinClaimState, error: null };
}

export async function claimBonusSpinGrant(
  profileId: string,
  tgId: number,
  grantId: string,
): Promise<{ error: string | null; claimedAmount?: number; expiresAt?: string | null }> {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  const { data, error } = await verifiedRpc('claim_bonus_spin_grant', {
    p_profile_id: profileId,
    p_tg_id: tgId,
    p_grant_id: grantId,
  });
  if (error) return { error };
  if (data && data.error) return { error: data.error };
  invalidateUserReadCaches(profileId);
  return { error: null, claimedAmount: data?.claimed_amount, expiresAt: data?.expires_at };
}

export async function expireBonusSpins(
  profileId: string,
  tgId: number,
): Promise<{ error: string | null; expiredDeadline?: number; expiredUsage?: number }> {
  if (isDemoMode()) return { error: null };
  const { data, error } = await verifiedRpc('expire_bonus_spins', {
    p_profile_id: profileId,
    p_tg_id: tgId,
  });
  if (error) return { error };
  if (data && data.error) return { error: data.error };
  return { error: null, expiredDeadline: data?.expired_deadline, expiredUsage: data?.expired_usage };
}

export async function completeTask(profileId: string, taskId: string, tgId: number) {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  const { data, error } = await verifiedRpc<{ success?: boolean; reward?: number; reward_currency?: string; error?: string }>('complete_task', {
    p_profile_id: profileId,
    p_task_id: taskId,
    p_tg_id: tgId,
  });
  if (error) return { error };
  if (!data || data.error || data.success !== true) return { error: data?.error || 'Task completion failed' };
  invalidateUserReadCaches(profileId);
  return data;
}

export type WithdrawalErrorCode =
  | 'AMOUNT_INVALID'
  | 'MINIMUM_WITHDRAWAL'
  | 'WALLET_REQUIRED'
  | 'WALLET_INVALID'
  | 'WALLET_MISMATCH'
  | 'DAILY_LIMIT'
  | 'EXCEEDS_WITHDRAWABLE'
  | 'FREE_MEMBER_BLOCKED'
  | 'NEXT_PLAN_UPGRADE_REQUIRED'
  | 'TASK_COMPLETION_REQUIRED'
  | 'TASK_UPGRADE_REQUIRED'
  | 'TELEGRAM_REQUIRED'
  | 'IDENTITY_UNVERIFIED'
  | 'SERVICE_UNAVAILABLE'
  | 'WITHDRAWAL_FAILED'
  | 'WITHDRAWAL_UNCONFIRMED';

const WITHDRAWAL_ERROR_CODES = new Set<string>([
  'AMOUNT_INVALID', 'MINIMUM_WITHDRAWAL', 'WALLET_REQUIRED', 'WALLET_INVALID', 'WALLET_MISMATCH',
  'DAILY_LIMIT', 'EXCEEDS_WITHDRAWABLE', 'FREE_MEMBER_BLOCKED', 'NEXT_PLAN_UPGRADE_REQUIRED',
  'TASK_COMPLETION_REQUIRED', 'TASK_UPGRADE_REQUIRED', 'TELEGRAM_REQUIRED', 'IDENTITY_UNVERIFIED', 'SERVICE_UNAVAILABLE',
  'WITHDRAWAL_FAILED', 'WITHDRAWAL_UNCONFIRMED',
]);

function isWithdrawalErrorCode(value: unknown): value is WithdrawalErrorCode {
  return typeof value === 'string' && WITHDRAWAL_ERROR_CODES.has(value);
}

async function readFunctionErrorBody(error: unknown): Promise<Record<string, unknown> | null> {
  const context = (error as { context?: unknown } | null)?.context;
  if (!(context instanceof Response)) return null;
  try {
    const body: unknown = await context.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function submitWithdrawal(
  profileId: string,
  amount: number,
  wallet: string,
  tgId: number,
): Promise<{
  error: WithdrawalErrorCode | null;
  withdrawable?: number;
  min?: number;
  depositRequired?: boolean;
  nextPlanUpgradeRequired?: boolean;
  currentPlanName?: string | null;
  nextPlanName?: string | null;
  nextPlanPrice?: number | null;
  taskCompletionRequired?: boolean;
  taskUpgradeRequired?: boolean;
  completedTasks?: number | null;
  requiredTasks?: number | null;
  totalEligibleTasks?: number | null;
}> {
  if (isDemoMode()) return { error: 'TELEGRAM_REQUIRED' };
  if (amount <= 0) return { error: 'AMOUNT_INVALID' };
  if (!wallet) return { error: 'WALLET_REQUIRED' };
  if (!isValidTonAddress(wallet)) return { error: 'WALLET_INVALID' };

  const initData = getInitData();
  if (!initData) return { error: 'TELEGRAM_REQUIRED' };

  let data: Record<string, unknown> | null = null;
  let error: unknown = null;
  try {
    const invokeResult = await promiseWithTimeout(
      supabase.functions.invoke('request-withdrawal', {
        body: { profileId, amount, wallet, tgId, initData },
      }),
      FAST_REQUEST_TIMEOUT_MS,
      'WITHDRAWAL_UNCONFIRMED',
    );
    data = invokeResult.data;
    error = invokeResult.error;
  } catch (err) {
    error = err;
  }

  if (error) {
    const body = await readFunctionErrorBody(error);
    if (body && isWithdrawalErrorCode(body.error)) {
      return {
        error: body.error,
        withdrawable: typeof body.withdrawable === 'number' ? body.withdrawable : undefined,
        min: typeof body.min === 'number' ? body.min : undefined,
        depositRequired: typeof body.depositRequired === 'boolean' ? body.depositRequired : undefined,
        nextPlanUpgradeRequired: typeof body.nextPlanUpgradeRequired === 'boolean' ? body.nextPlanUpgradeRequired : undefined,
        currentPlanName: typeof body.currentPlanName === 'string' ? body.currentPlanName : null,
        nextPlanName: typeof body.nextPlanName === 'string' ? body.nextPlanName : null,
        nextPlanPrice: typeof body.nextPlanPrice === 'number' ? body.nextPlanPrice : null,
        taskCompletionRequired: typeof body.taskCompletionRequired === 'boolean' ? body.taskCompletionRequired : undefined,
        taskUpgradeRequired: typeof body.taskUpgradeRequired === 'boolean' ? body.taskUpgradeRequired : undefined,
        completedTasks: typeof body.completedTasks === 'number' ? body.completedTasks : null,
        requiredTasks: typeof body.requiredTasks === 'number' ? body.requiredTasks : null,
        totalEligibleTasks: typeof body.totalEligibleTasks === 'number' ? body.totalEligibleTasks : null,
      };
    }

    invalidateUserReadCaches(profileId);
    const recentRequests = await fetchWithdrawalRequests(profileId, tgId);
    const requestWasSaved = (recentRequests ?? []).some((request) =>
      request.status === 'pending'
      && Number(request.amount) === amount
      && request.wallet_address.toLowerCase() === wallet.toLowerCase()
      && Date.now() - new Date(request.created_at).getTime() < 120000
    );
    if (requestWasSaved) return { error: null };
    return { error: 'WITHDRAWAL_UNCONFIRMED' };
  }
  if (data?.error) {
    if (isWithdrawalErrorCode(data.error)) {
      return {
        error: data.error,
        withdrawable: typeof data.withdrawable === 'number' ? data.withdrawable : undefined,
        min: typeof data.min === 'number' ? data.min : undefined,
        depositRequired: typeof data.depositRequired === 'boolean' ? data.depositRequired : undefined,
        nextPlanUpgradeRequired: typeof data.nextPlanUpgradeRequired === 'boolean' ? data.nextPlanUpgradeRequired : undefined,
        currentPlanName: typeof data.currentPlanName === 'string' ? data.currentPlanName : null,
        nextPlanName: typeof data.nextPlanName === 'string' ? data.nextPlanName : null,
        nextPlanPrice: typeof data.nextPlanPrice === 'number' ? data.nextPlanPrice : null,
        taskCompletionRequired: typeof data.taskCompletionRequired === 'boolean' ? data.taskCompletionRequired : undefined,
        taskUpgradeRequired: typeof data.taskUpgradeRequired === 'boolean' ? data.taskUpgradeRequired : undefined,
        completedTasks: typeof data.completedTasks === 'number' ? data.completedTasks : null,
        requiredTasks: typeof data.requiredTasks === 'number' ? data.requiredTasks : null,
        totalEligibleTasks: typeof data.totalEligibleTasks === 'number' ? data.totalEligibleTasks : null,
      };
    }
    return { error: 'WITHDRAWAL_FAILED' };
  }
  invalidateUserReadCaches(profileId);
  return { error: null };
}

export async function submitDeposit(
  profileId: string,
  amount: number,
  token: 'TON' | 'USDT',
  txHash: string,
  receivingAddress: string,
  senderAddress?: string | null,
  planId?: string | null,
): Promise<{ error: string | null; status?: string }> {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  if (amount <= 0) return { error: 'Amount must be positive' };
  if (amount < 5) return { error: 'Minimum deposit is 5 TON' };
  if (!txHash) return { error: 'Transaction hash required' };

  const initData = getInitData();
  if (!initData) return { error: 'Open XEVION in Telegram to submit a deposit.' };

  savePendingDepositSubmission({
    profileId,
    txHash,
    token,
    amount,
    receivingAddress,
    senderAddress: senderAddress ?? null,
    planId: planId ?? null,
  });

  try {
    const { data, error: fnError } = await promiseWithTimeout(
      supabase.functions.invoke('verify-deposit', {
        body: { profileId, txHash, token, amount, receivingAddress, senderAddress: senderAddress ?? null, planId: planId ?? null, initData },
      }),
      DEPOSIT_SUBMIT_TIMEOUT_MS,
      'FunctionsFetchError',
    );

    const resolved = await resolveVerifyDepositInvokeResult(data, fnError);
    if (shouldClearPendingDepositRecovery(resolved, fnError)) {
      removePendingDepositSubmission(profileId, txHash);
    }
    invalidateUserReadCaches(profileId);
    return resolved;
  } catch (err) {
    invalidateUserReadCaches(profileId);
    return await resolveVerifyDepositInvokeResult(null, err);
  }
}

export function invalidateInvestmentPlansCache(): void {
  catalogCache.invalidatePrefix('investment_plans');
  verifiedProfileMiningRateMap.clear();
}

export async function fetchInvestmentPlansResult(
  bypassCache = false,
): Promise<{ data: InvestmentPlan[]; error: string | null }> {
  if (isDemoMode()) return { data: getDemoPlans(), error: null };
  const { data, error } = await invokePublicCatalog<{ items?: InvestmentPlan[] }>(
    'investment_plans',
    undefined,
    'Could not load mining plans. Please try again.',
    bypassCache,
  );
  if (error) return { data: [], error };
  return { data: Array.isArray(data?.items) ? data.items : [], error: null };
}

export async function fetchInvestmentPlans(bypassCache = false): Promise<InvestmentPlan[]> {
  const result = await fetchInvestmentPlansResult(bypassCache);
  return result.data;
}

export async function fetchInvestmentPlanById(
  planId: string,
  bypassCache = false,
): Promise<{ data: InvestmentPlan | null; error: string | null }> {
  if (!planId) return { data: null, error: null };
  if (isDemoMode()) {
    return { data: getDemoPlans().find((plan) => plan.id === planId) ?? null, error: null };
  }
  const { data, error } = await invokePublicCatalog<{ plan?: InvestmentPlan | null }>(
    'investment_plans',
    { planId },
    'Could not load mining plan details.',
    bypassCache,
  );
  if (error) return { data: null, error };
  return { data: data?.plan ?? null, error: null };
}

export async function fetchDepositSettingsResult(): Promise<{ data: DepositSettings | null; error: string | null }> {
  if (isDemoMode()) {
    return { data: { id: 1, ton_receiving_address: 'REPLACE_WITH_XEVION_TON_ADDRESS' }, error: null };
  }
  const { data, error } = await invokePublicCatalog<{ item?: DepositSettings | null }>(
    'deposit_settings',
    undefined,
    'Could not load deposit settings. Please try again.',
  );
  if (error) return { data: null, error };
  return { data: data?.item ?? null, error: null };
}

export async function fetchUserPlans(profileId: string, tgId: number): Promise<UserPlan[]> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) return [];
  const { data, error } = await verifiedRpc<UserPlan[]>('get_my_user_plans', {
    p_profile_id: profileId,
    p_tg_id: tgId,
  });
  if (error) return [];
  return (data ?? []) as UserPlan[];
}

export async function purchasePlan(profileId: string, planId: string, tgId: number) {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  const { data, error } = await verifiedRpc('purchase_plan', {
    p_profile_id: profileId,
    p_plan_id: planId,
    p_tg_id: tgId,
  });
  if (error) return { error };
  invalidateUserReadCaches(profileId);
  return data;
}

export { miningClaimProfilePatch, miningClaimRate, walletMutationProfilePatch, type MiningClaimResult, type WalletMutationResult };

export async function claimMining(profileId: string, tgId: number): Promise<MiningClaimResult> {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  return miningClaimCoalescer.run(
    profileId,
    async () => {
      const { data, error } = await verifiedRpc<MiningClaimResult>('claim_mining', {
        p_profile_id: profileId,
        p_tg_id: tgId,
      });
      if (error) return { error };
      return (data ?? {}) as MiningClaimResult;
    },
    { bypassCache: true },
  );
}

export async function connectWallet(
  profileId: string,
  walletAddress: string,
  tgId: number,
): Promise<WalletMutationResult> {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  const { data, error } = await verifiedRpc<WalletMutationResult>('connect_wallet', {
    p_profile_id: profileId,
    p_wallet_address: walletAddress,
    p_tg_id: tgId,
  });
  if (error) return { error: 'Could not connect this wallet' };
  invalidateUserReadCaches(profileId);
  return (data ?? {}) as WalletMutationResult;
}

export async function disconnectWallet(
  profileId: string,
  tgId: number,
): Promise<WalletMutationResult> {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  const { data, error } = await verifiedRpc<WalletMutationResult>('disconnect_wallet', {
    p_profile_id: profileId,
    p_tg_id: tgId,
  });
  if (error) return { error: 'Could not disconnect this wallet' };
  invalidateUserReadCaches(profileId);
  return (data ?? {}) as WalletMutationResult;
}

export async function setNotificationPreference(
  profileId: string,
  tgId: number,
  enabled: boolean,
): Promise<{ error: string | null }> {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  const { data, error } = await verifiedRpc('set_notification_preference', {
    p_profile_id: profileId,
    p_tg_id: tgId,
    p_enabled: enabled,
  });
  if (error) return { error };
  if (data && (data as { error?: string }).error) return { error: (data as { error: string }).error };
  return { error: null };
}

export async function fetchDepositVerificationsResult(
  profileId: string,
  tgId: number,
): Promise<{ data: DepositVerification[]; error: string | null }> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) return { data: [], error: null };
  return userReadCache.run(
    `${profileId}:deposit_verifications`,
    async () => {
      const { data, error } = await verifiedRpc<Array<DepositVerification & {
        out_id?: string;
        out_profile_id?: string;
        out_tx_hash?: string;
        out_token?: 'TON' | 'USDT';
        out_amount?: number;
        out_status?: DepositVerification['status'];
        out_receiving_address?: string;
        out_verified_at?: string | null;
        out_credited?: boolean;
        out_created_at?: string;
        out_plan_id?: string | null;
        out_on_chain_tx_hash?: string | null;
        out_sender_address?: string | null;
        out_failure_reason?: string | null;
      }>>('get_my_deposit_verifications', {
        p_profile_id: profileId,
        p_tg_id: tgId,
      });
      if (error) return { data: [], error: 'Could not load deposit history. Please try again.' };
      return {
        data: (data ?? []).map((row) => ({
          id: row.id ?? row.out_id ?? '',
          profile_id: row.profile_id ?? row.out_profile_id ?? profileId,
          tx_hash: row.tx_hash ?? row.out_tx_hash ?? '',
          token: row.token ?? row.out_token ?? 'TON',
          amount: Number(row.amount ?? row.out_amount ?? 0),
          status: row.status ?? row.out_status ?? 'failed',
          receiving_address: row.receiving_address ?? row.out_receiving_address ?? '',
          verified_at: row.verified_at ?? row.out_verified_at ?? null,
          credited: row.credited ?? row.out_credited ?? false,
          created_at: row.created_at ?? row.out_created_at ?? '',
          plan_id: row.plan_id ?? row.out_plan_id ?? null,
          on_chain_tx_hash: row.on_chain_tx_hash ?? row.out_on_chain_tx_hash ?? null,
          sender_address: row.sender_address ?? row.out_sender_address ?? null,
          failure_reason: row.failure_reason ?? row.out_failure_reason ?? null,
        })),
        error: null,
      };
    },
    { shouldCache: (res) => (res as { error: string | null }).error === null },
  ) as Promise<{ data: DepositVerification[]; error: string | null }>;
}

export async function fetchDepositVerifications(profileId: string, tgId: number): Promise<DepositVerification[]> {
  const result = await fetchDepositVerificationsResult(profileId, tgId);
  return result.data;
}

export async function retryPendingDepositsWithOutcome(
  profileId: string,
  tgId: number,
  prefetchedDeposits?: DepositVerification[],
): Promise<{ confirmed: boolean; updated: boolean }> {
  const initData = getInitData();
  if (!initData || isDemoMode()) return { confirmed: false, updated: false };

  return getPendingDepositCooldown(profileId).run(async () => {
    const deposits = prefetchedDeposits ?? await fetchDepositVerifications(profileId, tgId);
    const knownTxHashes = new Set(deposits.map((deposit) => deposit.tx_hash).filter(Boolean));
    const storedPending = getPendingDepositSubmissions(profileId);
    const unacked = storedPending.filter((item) => {
      if (knownTxHashes.has(item.txHash)) {
        removePendingDepositSubmission(profileId, item.txHash);
        return false;
      }
      return true;
    });
    const pending = filterDepositsForRetry(deposits);
    if (unacked.length === 0 && pending.length === 0) {
      return { confirmed: false, updated: false };
    }

    type RetryTask = {
      isUnacked: boolean;
      txHash: string;
      token: 'TON' | 'USDT';
      amount: number;
      receivingAddress: string;
      senderAddress?: string | null;
      planId?: string | null;
    };

    const tasks: RetryTask[] = [
      ...unacked.slice(0, 3).map((item) => ({
        isUnacked: true,
        txHash: item.txHash,
        token: item.token,
        amount: item.amount,
        receivingAddress: item.receivingAddress,
        senderAddress: item.senderAddress ?? null,
        planId: item.planId ?? null,
      })),
      ...pending.slice(0, 3).map((deposit) => ({
        isUnacked: false,
        txHash: deposit.tx_hash,
        token: deposit.token,
        amount: Number(deposit.amount),
        receivingAddress: deposit.receiving_address,
        senderAddress: deposit.sender_address,
        planId: deposit.plan_id,
      })),
    ];

    let confirmed = false;
    let updated = false;
    await Promise.all(
      tasks.map(async (task) => {
        try {
          const { data, error } = await promiseWithTimeout(
            supabase.functions.invoke('verify-deposit', {
              body: {
                profileId,
                txHash: task.txHash,
                token: task.token,
                amount: task.amount,
                receivingAddress: task.receivingAddress,
                senderAddress: task.senderAddress ?? null,
                planId: task.planId ?? null,
                initData,
              },
            }),
            DEPOSIT_RETRY_TIMEOUT_MS,
            'Deposit retry timed out',
          );
          const resolved = await resolveVerifyDepositInvokeResult(data, error);
          if (task.isUnacked && shouldClearPendingDepositRecovery(resolved, error)) {
            removePendingDepositSubmission(profileId, task.txHash);
            updated = true;
          }
          if (resolved.status === 'confirmed') {
            confirmed = true;
            updated = true;
          } else if (resolved.status === 'failed' || resolved.status === 'duplicate') {
            updated = true;
          }
        } catch {
          // Ignore transient timeouts on background retries; durable monitor also retries pending deposits.
        }
      }),
    );
    if (updated) invalidateUserReadCaches(profileId);
    return { confirmed, updated };
  }, { confirmed: false, updated: false });
}

export async function retryPendingDeposits(
  profileId: string,
  tgId: number,
  prefetchedDeposits?: DepositVerification[],
): Promise<boolean> {
  const outcome = await retryPendingDepositsWithOutcome(profileId, tgId, prefetchedDeposits);
  return outcome.confirmed;
}

export async function fetchWithdrawalRequests(profileId: string, tgId: number): Promise<WithdrawalRequest[] | null> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) return [];
  return userReadCache.run(
    `${profileId}:withdrawal_requests`,
    async () => {
      const { data, error } = await verifiedRpc<WithdrawalRequest[]>('get_my_withdrawal_requests', {
        p_profile_id: profileId,
        p_tg_id: tgId,
      });
      if (error) return null;
      return (data ?? []).map((row) => {
        const value = row as WithdrawalRequest & {
          out_id?: string;
          out_profile_id?: string;
          out_amount?: number;
          out_wallet_address?: string;
          out_token?: WithdrawalRequest['token'];
          out_status?: WithdrawalRequest['status'];
          out_admin_note?: string | null;
          out_processed_at?: string | null;
          out_tx_hash?: string | null;
          out_created_at?: string;
        };
        return {
          id: value.id ?? value.out_id ?? '',
          profile_id: value.profile_id ?? value.out_profile_id ?? profileId,
          amount: Number(value.amount ?? value.out_amount ?? 0),
          wallet_address: value.wallet_address ?? value.out_wallet_address ?? '',
          token: value.token ?? value.out_token ?? 'TON',
          status: value.status ?? value.out_status ?? 'pending',
          admin_note: value.admin_note ?? value.out_admin_note ?? null,
          processed_at: value.processed_at ?? value.out_processed_at ?? null,
          tx_hash: value.tx_hash ?? value.out_tx_hash ?? null,
          created_at: value.created_at ?? value.out_created_at ?? '',
        };
      });
    },
    { shouldCache: (res) => res !== null },
  ) as Promise<WithdrawalRequest[] | null>;
}

export async function fetchSpinPrizesResult(): Promise<{ data: SpinPrize[]; error: string | null }> {
  if (isDemoMode()) return { data: [], error: null };
  const { data, error } = await invokePublicCatalog<{ items?: SpinPrize[] }>(
    'spin_prizes',
    undefined,
    'Could not load spin prizes.',
  );
  if (error) return { data: [], error };
  return { data: Array.isArray(data?.items) ? data.items : [], error: null };
}

export async function fetchSpinPrizes(): Promise<SpinPrize[]> {
  const result = await fetchSpinPrizesResult();
  return result.data;
}

export async function verifyChannelAndCompleteTask(
  profileId: string,
  taskId: string,
  tgId: number,
  channelId: string,
  channelUsername: string,
): Promise<{ joined: boolean; verified: boolean; success: boolean; alreadyCompleted?: boolean; reward?: number; reward_currency?: string; error?: string }> {
  if (isDemoMode()) return { joined: false, verified: false, success: false, error: DEMO_ACTION_ERROR };
  try {
    const { data, error } = await promiseWithTimeout(
      supabase.functions.invoke('verify-task', {
        body: { profileId, taskId, tgId, channelId, channelUsername, initData: getInitData() },
      }),
      FAST_REQUEST_TIMEOUT_MS,
      'Verification service unavailable',
    );
    if (error) return { joined: false, verified: false, success: false, error: 'Verification service unavailable' };
    if (data?.success) invalidateUserReadCaches(profileId);
    return data;
  } catch {
    return { joined: false, verified: false, success: false, error: 'Verification service unavailable' };
  }
}

export async function fetchTotalSpinCount(
  profileId: string,
  tgId: number,
): Promise<{ data: number; error: string | null }> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) return { data: 3, error: null };
  const { data, error } = await verifiedRpc<number>('get_total_spin_count', {
    p_profile_id: profileId,
    p_tg_id: tgId,
  });
  if (error || typeof data !== 'number') return { data: 0, error: 'Could not load total spins.' };
  return { data, error: null };
}

export async function fetchSpinHistory(
  profileId: string,
  tgId: number,
  limit: number,
  offset: number,
): Promise<{ data: SpinHistory[]; error: string | null }> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) return { data: [], error: null };
  const { data, error } = await verifiedRpc<SpinHistory[]>('fetch_spin_history', {
    p_profile_id: profileId,
    p_tg_id: tgId,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) return { data: [], error: 'Could not load spin history.' };
  return { data: (data ?? []) as SpinHistory[], error: null };
}

export function invalidateSwapSettingsCache() {
  catalogCache.invalidate('swap_settings');
}

export async function fetchSwapSettingsResult(): Promise<{ data: SwapSettings; error: string | null }> {
  if (isDemoMode()) return { data: DEFAULT_SWAP_SETTINGS, error: null };
  catalogCache.invalidate('swap_settings');
  const { data, error } = await invokePublicCatalog<{ item?: Partial<SwapSettings> | null }>(
    'swap_settings',
    undefined,
    'Could not load swap settings.',
    true,
  );
  if (error || !data?.item) return { data: DEFAULT_SWAP_SETTINGS, error: error ?? 'Could not load swap settings.' };
  return { data: normalizeSwapSettings(data.item), error: null };
}

export async function fetchSwapSettings(): Promise<SwapSettings> {
  const result = await fetchSwapSettingsResult();
  return result.data;
}

export async function fetchSwapHistoryResult(
  profileId: string,
  tgId: number,
  options?: { bypassCache?: boolean },
): Promise<{ data: SwapTransaction[]; error: string | null }> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) {
    try {
      const stored = JSON.parse(sessionStorage.getItem(DEMO_SWAP_HISTORY_KEY) ?? '[]') as SwapTransaction[];
      const sorted = stored
        .filter((item) => item.profile_id === profileId)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      return { data: sorted, error: null };
    } catch {
      return { data: [], error: null };
    }
  }
  return userReadCache.run(
    `${profileId}:swap_history`,
    async () => {
      const { data, error } = await verifiedRpc<SwapTransaction[]>('get_my_swap_transactions', {
        p_profile_id: profileId,
        p_tg_id: tgId,
      });
      if (error) return { data: [], error: 'Could not load swap history.' };
      const rows = (data ?? []).map((row) => {
        const value = row as SwapTransaction & {
          out_id?: string;
          out_profile_id?: string;
          out_direction?: SwapTransaction['direction'];
          out_amount_in?: number;
          out_amount_out?: number;
          out_fee?: number;
          out_rate?: number;
          out_status?: SwapTransaction['status'];
          out_created_at?: string;
        };
        return {
          id: value.id ?? value.out_id ?? '',
          profile_id: value.profile_id ?? value.out_profile_id ?? profileId,
          direction: value.direction ?? value.out_direction ?? 'mnx_to_ton',
          amount_in: Number(value.amount_in ?? value.out_amount_in ?? 0),
          amount_out: Number(value.amount_out ?? value.out_amount_out ?? 0),
          fee: Number(value.fee ?? value.out_fee ?? 0),
          rate: Number(value.rate ?? value.out_rate ?? 0),
          status: value.status ?? value.out_status ?? 'failed',
          created_at: value.created_at ?? value.out_created_at ?? '',
        };
      })
        .filter((row) => row.id && Number.isFinite(row.amount_in) && Number.isFinite(row.amount_out) && row.created_at)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
      return { data: rows, error: null };
    },
    {
      bypassCache: options?.bypassCache,
      shouldCache: (res) => (res as { error: string | null }).error === null,
    },
  ) as Promise<{ data: SwapTransaction[]; error: string | null }>;
}

export async function fetchSwapHistory(profileId: string, tgId: number): Promise<SwapTransaction[]> {
  const result = await fetchSwapHistoryResult(profileId, tgId);
  return result.data;
}

export async function executeSwap(
  profileId: string,
  tgId: number,
  direction: 'mnx_to_ton' | 'ton_to_mnx',
  amountIn: number,
  tonMarketPrice: number,
): Promise<{ error: string | null; data?: Record<string, unknown> }> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) {
    const quote = computeSwapQuote({
      direction,
      amountIn,
      settings: DEFAULT_SWAP_SETTINGS,
      tonMarketPriceUsd: tonMarketPrice > 0 ? tonMarketPrice : 1,
    });
    if (!quote.ok) return { error: quote.message };
    const balances = readDemoBalances();
    const nextBalances = direction === 'mnx_to_ton'
      ? { balance: balances.balance - quote.totalDeduct, ton_balance: balances.ton_balance + quote.amountOut }
      : { balance: balances.balance + quote.amountOut, ton_balance: balances.ton_balance - quote.totalDeduct };
    if (nextBalances.balance < 0 || nextBalances.ton_balance < 0) return { error: 'Insufficient demo balance.' };
    sessionStorage.setItem(DEMO_BALANCES_KEY, JSON.stringify(nextBalances));
    const transaction: SwapTransaction = {
      id: crypto.randomUUID(),
      profile_id: profileId,
      direction,
      amount_in: amountIn,
      amount_out: quote.amountOut,
      fee: quote.fee,
      rate: quote.rate,
      status: 'completed',
      created_at: new Date().toISOString(),
    };
    const history = JSON.parse(sessionStorage.getItem(DEMO_SWAP_HISTORY_KEY) ?? '[]') as SwapTransaction[];
    sessionStorage.setItem(DEMO_SWAP_HISTORY_KEY, JSON.stringify([transaction, ...history].slice(0, 20)));
    return { error: null, data: transaction as unknown as Record<string, unknown> };
  }
  const { data, error } = await verifiedRpc('swap_mnx_ton', {
    p_profile_id: profileId,
    p_tg_id: tgId,
    p_direction: direction,
    p_amount_in: amountIn,
    p_ton_market_price: tonMarketPrice,
  });
  if (error) return { error: 'Swap failed. Please try again.' };
  if (data && (data as { error?: string }).error) return { error: (data as { message?: string }).message || 'Swap failed. Please try again.', data };
  invalidateUserReadCaches(profileId);
  return { error: null, data };
}

export type SupportMessage = {
  id: string;
  subject: string;
  message: string;
  status: string;
  admin_reply: string | null;
  replied_at: string | null;
  created_at: string;
};

export async function fetchSupportMessages(profileId: string, tgId: number): Promise<SupportMessage[]> {
  if (isDemoMode() || profileId === DEMO_PROFILE_ID) return [];
  return userReadCache.run(
    `${profileId}:support_messages`,
    async () => {
      const { data, error } = await verifiedRpc<Array<SupportMessage & {
        out_id?: string;
        out_subject?: string;
        out_message?: string;
        out_status?: string;
        out_admin_reply?: string | null;
        out_replied_at?: string | null;
        out_created_at?: string;
      }>>('get_my_support_messages', {
        p_profile_id: profileId,
        p_tg_id: tgId,
      });
      if (error) return [];
      return (data ?? []).map((row) => ({
        id: row.id ?? row.out_id ?? '',
        subject: row.subject ?? row.out_subject ?? 'Support Request',
        message: row.message ?? row.out_message ?? '',
        status: row.status ?? row.out_status ?? 'open',
        admin_reply: row.admin_reply ?? row.out_admin_reply ?? null,
        replied_at: row.replied_at ?? row.out_replied_at ?? null,
        created_at: row.created_at ?? row.out_created_at ?? '',
      }));
    },
  ) as Promise<SupportMessage[]>;
}

export async function submitSupportMessage(
  profileId: string,
  tgId: number,
  subject: string,
  message: string,
): Promise<{ error: string | null }> {
  if (isDemoMode()) return { error: DEMO_ACTION_ERROR };
  const { data, error } = await verifiedRpc<{ id?: string; error?: string }>('submit_support_message', {
    p_profile_id: profileId,
    p_tg_id: tgId,
    p_subject: subject,
    p_message: message,
  });
  if (error) return { error: 'Could not send your message. Please try again.' };
  if (data && data.error) return { error: data.error };
  invalidateUserReadCaches(profileId);
  return { error: null };
}

