import { supabase } from './supabase';
import type { Profile, Transaction, DepositVerification, WithdrawalRequest, Task, Referral, InvestmentPlan, UserPlan, SpinHistory, SpinPrize, SwapTransaction, SwapSettings, SwapRateMode, SwapFeeType } from './supabase';

let adminSecret: string | null = null;
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? '';
const functionUrl = `${supabaseUrl}/functions/v1/admin-read`;
const telegramSetupUrl = `${supabaseUrl}/functions/v1/setup-telegram-webhook`;
const withdrawalActionUrl = `${supabaseUrl}/functions/v1/process-withdrawal-v2`;

export function getAdminSecret(): string | null {
  return adminSecret;
}

export function setAdminSecret(secret: string) {
  adminSecret = secret;
}

export function clearAdminSecret() {
  adminSecret = null;
}

async function getFunctionError(error: unknown, data: unknown, fallback: string): Promise<string> {
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') return data.error;
  if (error && typeof error === 'object' && 'context' in error && error.context instanceof Response) {
    const body = await error.context.clone().json().catch(() => null) as { error?: unknown; message?: unknown } | null;
    if (typeof body?.error === 'string') return body.error;
    if (typeof body?.message === 'string') return body.message;
  }
  if (error instanceof Error && error.message !== 'Edge Function returned a non-2xx status code') return error.message;
  return fallback;
}

async function adminRead<T>(resource: string, params: Record<string, string> = {}): Promise<{ data: T | null; error: string | null }> {
  const secret = getAdminSecret();
  if (!secret) return { data: null, error: 'Admin session expired' };
  try {
    const query = new URLSearchParams({ resource, ...params });
    const response = await fetch(`${functionUrl}?${query.toString()}`, {
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        'x-admin-secret': secret,
      },
    });
    const body = await response.json().catch(() => null) as { error?: string } | null;
    if (!response.ok || !body) return { data: null, error: body?.error ?? 'Could not load admin data' };
    if (body.error) return { data: null, error: body.error };
    return { data: body as T, error: null };
  } catch {
    return { data: null, error: 'Could not load admin data' };
  }
}

type TelegramChannelStatus = {
  id: string;
  title: string;
  verification_type: string;
  verification_channel_id: string | null;
  verification_channel_username: string | null;
  action_url: string | null;
  bot_status: string;
  bot_permissions: { can_manage_chat: boolean; can_invite_users: boolean } | null;
  error?: string | null;
};

export type TelegramStatus = {
  bot: { id: number; username: string | null; first_name: string | null } | null;
  webhook: { url?: string; pending_update_count?: number } | null;
  webhookSecretValid?: boolean;
  channels: TelegramChannelStatus[];
};

export async function fetchTelegramStatus(): Promise<{ status: TelegramStatus | null; error: string | null }> {
  const secret = getAdminSecret();
  if (!secret) return { status: null, error: 'Admin session expired' };
  try {
    const response = await fetch(telegramSetupUrl, {
      headers: {
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        'x-admin-secret': secret,
      },
    });
    const body = await response.json().catch(() => null) as TelegramStatus & { error?: string } | null;
    if (!response.ok || !body || body.error) return { status: null, error: body?.error ?? 'Could not check Telegram status' };
    return { status: body, error: null };
  } catch {
    return { status: null, error: 'Could not check Telegram status' };
  }
}

export async function configureTelegramBot(): Promise<string | null> {
  const secret = getAdminSecret();
  if (!secret) return 'Admin session expired';
  try {
    const response = await fetch(telegramSetupUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        'x-admin-secret': secret,
      },
    });
    const body = await response.json().catch(() => null) as {
      ok?: boolean;
      error?: string;
      errors?: string[];
    } | null;
    if (!response.ok || !body?.ok) return body?.error ?? body?.errors?.[0] ?? 'Telegram setup could not be completed';
    return null;
  } catch {
    return 'Telegram setup could not be completed';
  }
}

export async function verifyAdminSecret(secret: string): Promise<string | null> {
  try {
    const response = await fetch(`${functionUrl}?resource=verify`, {
      headers: {
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        'x-admin-secret': secret,
      },
    });
    const body = await response.json().catch(() => null) as { valid?: boolean; error?: string } | null;
    if (!response.ok || !body?.valid) return body?.error ?? 'Invalid admin secret';
    return null;
  } catch {
    return 'Could not verify admin access';
  }
}

export type AdminStats = {
  totalUsers: number;
  totalDeposited: number;
  totalWithdrawn: number;
  pendingDeposits: number;
  pendingWithdrawals: number;
  totalMined: number;
  activePlans: number;
  totalReferrals: number;
};

export type AdminUser = Profile & {
  free_withdrawal_override?: boolean | null;
  plan_name?: string | null;
  referral_count?: number;
  referrer?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id'> | null;
};
export type AdminWithdrawal = WithdrawalRequest & { profile?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id' | 'wallet_address'> | null };
export type AdminDeposit = DepositVerification & { profile?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id'> | null };

export type AdminUserDetail = {
  user: AdminUser;
  withdrawals: WithdrawalRequest[];
  deposits: DepositVerification[];
  transactions: Transaction[];
  plans: (UserPlan & { plan?: Pick<InvestmentPlan, 'name'> | null })[];
  spins: SpinHistory[];
  swaps: SwapTransaction[];
  specialSpinAccess?: SpecialSpinAccess;
  bonusSpinGrants?: BonusSpinGrantsForUser;
  warnings?: string[];
};

type ResourceResponse<T> = Record<string, T>;

export async function fetchAdminStats(): Promise<AdminStats> {
  const result = await adminRead<{ stats: AdminStats }>('stats');
  return result.data?.stats ?? { totalUsers: 0, totalDeposited: 0, totalWithdrawn: 0, pendingDeposits: 0, pendingWithdrawals: 0, totalMined: 0, activePlans: 0, totalReferrals: 0 };
}

export async function fetchAdminUsers(search?: string): Promise<AdminUser[]> {
  const result = await adminRead<ResourceResponse<AdminUser[]>>('users', search ? { search } : {});
  return result.data?.users ?? [];
}

export type AdminUserSort = 'newest' | 'referrals' | 'mnx' | 'ton';
export type AdminUserSortDirection = 'asc' | 'desc';

export async function fetchAdminUsersPage(params: {
  search: string;
  sort: AdminUserSort;
  direction: AdminUserSortDirection;
  offset: number;
  limit: number;
}): Promise<{ users: AdminUser[]; total: number; error: string | null }> {
  const query: Record<string, string> = {
    sort: params.sort,
    direction: params.direction,
    offset: String(params.offset),
    limit: String(params.limit),
  };
  if (params.search) query.search = params.search;
  const result = await adminRead<{ users: AdminUser[]; total: number }>('users', query);
  if (result.error || !result.data) return { users: [], total: 0, error: result.error ?? 'Could not load users' };
  return { users: result.data.users ?? [], total: result.data.total ?? 0, error: null };
}

export async function fetchAdminUserDetailResult(
  profileId: string,
): Promise<{ data: AdminUserDetail | null; error: string | null }> {
  const result = await adminRead<AdminUserDetail>('user-detail', { profileId });
  if (result.error || !result.data) {
    return { data: null, error: result.error ?? 'Could not load user details' };
  }
  return { data: result.data, error: null };
}

export type AdminUserReferral = {
  id: string;
  referred_id: string;
  username: string | null;
  first_name: string | null;
  tg_id: number | null;
  wallet_connected: boolean;
  has_confirmed_deposit: boolean;
  active: boolean;
  joined_at: string;
};

export type AdminUserReferralHistory = {
  summary: { total: number; active: number; inactive: number };
  referrals: AdminUserReferral[];
  walletConnectionRequired?: boolean;
};

export async function fetchAdminUserReferrals(profileId: string): Promise<{ data: AdminUserReferralHistory | null; error: string | null }> {
  const result = await adminRead<AdminUserReferralHistory>('user-referrals', { profileId });
  return result.error || !result.data ? { data: null, error: result.error ?? 'Could not load referral history' } : { data: result.data, error: null };
}

export async function retryAdminPendingDeposits(): Promise<{ error: string | null; results?: { id: string; status: string }[] }> {
  const result = await adminRead<{ results: { id: string; status: string }[] }>('retry-pending-deposits');
  return { error: result.error, results: result.data?.results };
}

export async function confirmAdminDeposit(
  depositId: string,
  onChainTxHash?: string,
): Promise<{ error: string | null }> {
  const secret = getAdminSecret();
  if (!secret) return { error: 'Admin session expired' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-user-action', {
      body: { action: 'confirm-deposit', depositId, onChainTxHash },
      headers: { 'x-admin-secret': secret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not confirm deposit.') };
    return { error: null };
  } catch (err) {
    console.error('confirm deposit failed', err);
    return { error: 'Could not confirm deposit. Please try again.' };
  }
}

export async function failAdminDeposit(depositId: string): Promise<{ error: string | null }> {
  const secret = getAdminSecret();
  if (!secret) return { error: 'Admin session expired' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-user-action', {
      body: { action: 'fail-deposit', depositId },
      headers: { 'x-admin-secret': secret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not fail deposit.') };
    return { error: null };
  } catch (err) {
    console.error('fail deposit failed', err);
    return { error: 'Could not fail deposit. Please try again.' };
  }
}

export async function fetchAdminDepositsResult(status?: string): Promise<{ deposits: AdminDeposit[]; error: string | null }> {
  const result = await adminRead<ResourceResponse<AdminDeposit[]>>('deposits', status ? { status } : {});
  if (result.error) return { deposits: [], error: result.error };
  return { deposits: result.data?.deposits ?? [], error: null };
}

export async function fetchAdminDeposits(status?: string): Promise<AdminDeposit[]> {
  const result = await fetchAdminDepositsResult(status);
  return result.deposits;
}

export async function fetchAdminWithdrawalsResult(status?: string): Promise<{ withdrawals: AdminWithdrawal[]; error: string | null }> {
  const result = await adminRead<ResourceResponse<AdminWithdrawal[]>>('withdrawals', status ? { status } : {});
  if (result.error) return { withdrawals: [], error: result.error };
  return { withdrawals: result.data?.withdrawals ?? [], error: null };
}

export async function fetchAdminWithdrawals(status?: string): Promise<AdminWithdrawal[]> {
  const result = await fetchAdminWithdrawalsResult(status);
  return result.withdrawals;
}

export type AdminTransactionRow = Transaction & {
  profile?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id'> | null;
};

export async function fetchAdminTransactionsPage(params: {
  search?: string;
  offset?: number;
  limit?: number;
} = {}): Promise<{ transactions: AdminTransactionRow[]; total: number; hasMore: boolean; error: string | null }> {
  const query: Record<string, string> = {
    offset: String(params.offset ?? 0),
    limit: String(params.limit ?? 50),
  };
  if (params.search?.trim()) query.search = params.search.trim();
  const result = await adminRead<{ transactions: AdminTransactionRow[]; total: number; hasMore: boolean }>('transactions', query);
  if (result.error || !result.data) {
    return { transactions: [], total: 0, hasMore: false, error: result.error ?? 'Could not load transactions' };
  }
  const rows = result.data.transactions ?? [];
  const total = result.data.total ?? rows.length;
  return {
    transactions: rows,
    total,
    hasMore: result.data.hasMore ?? ((params.offset ?? 0) + rows.length < total),
    error: null,
  };
}

export async function fetchAdminTasksResult(): Promise<{ tasks: (Task & { completion_count?: number })[]; error: string | null }> {
  const result = await adminRead<ResourceResponse<(Task & { completion_count?: number })[]>>('tasks');
  if (result.error) {
    return { tasks: [], error: result.error };
  }
  return { tasks: result.data?.tasks ?? [], error: null };
}

export async function fetchAdminTasks(): Promise<(Task & { completion_count?: number })[]> {
  const result = await fetchAdminTasksResult();
  return result.tasks;
}

type AdminCreateTaskPayload = {
  title: string;
  description?: string | null;
  reward: number;
  rewardCurrency?: 'AVX' | 'TON';
  icon?: string;
  isActive?: boolean;
  sortOrder?: number;
  verificationType?: string | null;
  verificationRequirement?: number | null;
  verificationChannelId?: string;
  verificationChannelUsername?: string;
  actionUrl?: string | null;
  ensureInviteLink?: boolean;
};

export async function createAdminTask(
  payload: AdminCreateTaskPayload,
): Promise<{ error: string | null; task?: Task }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-task-action', {
      body: { action: 'create', ...payload },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not create task. Please try again.') };
    return { error: null, task: data?.task as Task | undefined };
  } catch (error) {
    console.error('task create failed', error);
    return { error: 'Could not create task. Please try again.' };
  }
}

export async function updateAdminTask(
  taskId: string,
  updates: {
    title?: string;
    description?: string | null;
    actionUrl?: string | null;
    icon?: string;
    sortOrder?: number;
    isActive?: boolean;
    verificationType?: string | null;
    verificationRequirement?: number | null;
    verificationChannelId?: string;
    verificationChannelUsername?: string | null;
    ensureInviteLink?: boolean;
    reward?: number;
    rewardCurrency?: 'AVX' | 'TON';
  },
): Promise<{ error: string | null; task?: Task }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-task-action', {
      body: { taskId, ...updates },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update task. Please try again.') };
    return { error: null, task: data?.task as Task | undefined };
  } catch (error) {
    console.error('task update failed', error);
    return { error: 'Could not update task. Please try again.' };
  }
}

export type AdminTaskCompletion = {
  id: string;
  profile_id: string;
  task_id: string;
  completed_at: string;
  channel_id: string | null;
  reward: number | null;
  reward_currency?: string | null;
  profile?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id'> | null;
  task?: Pick<Task, 'title' | 'reward' | 'reward_currency' | 'icon'> | null;
};

export async function fetchAdminTaskCompletions(page = 1): Promise<{ completions: AdminTaskCompletion[]; hasMore: boolean }> {
  const result = await adminRead<{ completions: AdminTaskCompletion[]; hasMore: boolean }>('task-completions', { page: String(page) });
  return { completions: result.data?.completions ?? [], hasMore: result.data?.hasMore ?? false };
}

export async function fetchAdminReferrals(): Promise<(Referral & { referrer?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id'> | null; referred?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id'> | null })[]> {
  const result = await adminRead<ResourceResponse<(Referral & { referrer?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id'> | null; referred?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id'> | null })[]>>('referrals');
  return result.data?.referrals ?? [];
}

export async function fetchAdminPlans(): Promise<InvestmentPlan[]> {
  const result = await adminRead<ResourceResponse<InvestmentPlan[]>>('plans');
  return result.data?.plans ?? [];
}

type AdminPlanUpdatePayload = {
  isActive?: boolean;
  name?: string;
  icon?: string;
  price?: number;
  dailyMiningRate?: number;
  dailyRoi?: number;
};

export async function updateAdminPlan(
  planId: string,
  updates: AdminPlanUpdatePayload,
): Promise<{ error: string | null; plan?: InvestmentPlan }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-plan-action', {
      body: { planId, ...updates },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) {
      return { error: await getFunctionError(error, data, 'Could not update mining plan. Please try again.') };
    }
    return { error: null, plan: data?.plan as InvestmentPlan | undefined };
  } catch (error) {
    console.error('mining plan update failed', error);
    return { error: 'Could not update mining plan. Please try again.' };
  }
}

export async function fetchAdminUserPlans(): Promise<(UserPlan & { profile?: Pick<Profile, 'id' | 'username' | 'first_name' | 'plan_id'> | null; plan?: Pick<InvestmentPlan, 'name'> | null })[]> {
  const result = await adminRead<ResourceResponse<(UserPlan & { profile?: Pick<Profile, 'id' | 'username' | 'first_name' | 'plan_id'> | null; plan?: Pick<InvestmentPlan, 'name'> | null })[]>>('user-plans');
  return result.data?.['user-plans'] ?? [];
}

export type AdminSpinHistoryRow = SpinHistory & {
  prize_label?: string | null;
  probability_config?: string | null;
  profile?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id'> | null;
};

export async function fetchAdminSpinHistoryPage(params: {
  search?: string;
  offset?: number;
  limit?: number;
} = {}): Promise<{
  spins: AdminSpinHistoryRow[];
  total: number;
  hasMore: boolean;
  totalAwarded: number;
  totalSpinsAllTime: number;
  error: string | null;
}> {
  const query: Record<string, string> = {
    offset: String(params.offset ?? 0),
    limit: String(params.limit ?? 50),
  };
  if (params.search?.trim()) query.search = params.search.trim();
  const result = await adminRead<{
    spins: AdminSpinHistoryRow[];
    total: number;
    hasMore: boolean;
    totalAwarded: number;
    totalSpinsAllTime: number;
  }>('spins', query);
  if (result.error || !result.data) {
    return {
      spins: [],
      total: 0,
      hasMore: false,
      totalAwarded: 0,
      totalSpinsAllTime: 0,
      error: result.error ?? 'Could not load spin history',
    };
  }
  const rows = Array.isArray(result.data.spins)
    ? result.data.spins.map((row) => ({
        ...row,
        prize_amount: Number(row.prize_amount ?? 0),
      }))
    : [];
  const total = Number(result.data.total ?? rows.length);
  return {
    spins: rows,
    total,
    hasMore: result.data.hasMore ?? ((params.offset ?? 0) + rows.length < total),
    totalAwarded: Number(result.data.totalAwarded ?? 0),
    totalSpinsAllTime: Number(result.data.totalSpinsAllTime ?? total),
    error: null,
  };
}

export async function fetchAdminSpinPrizes(): Promise<SpinPrize[]> {
  const result = await adminRead<{ prizes: SpinPrize[] }>('spin-prizes');
  return result.data?.prizes ?? [];
}

export async function updateAdminSpinProbabilities(
  prizes: { id: string; probability: number }[],
): Promise<{ error: string | null; prizes?: SpinPrize[] }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-spin-action', {
      body: { prizes },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update spin probabilities. Please try again.') };
    return { error: null, prizes: data?.prizes as SpinPrize[] | undefined };
  } catch (error) {
    console.error('spin probability update failed', error);
    return { error: 'Could not update spin probabilities. Please try again.' };
  }
}

export type BannedUser = {
  id: string;
  username: string | null;
  first_name: string | null;
  tg_id: number;
  balance: number;
  total_deposited: number;
  created_at: string;
};

export async function fetchBannedUsers(): Promise<BannedUser[]> {
  const result = await adminRead<ResourceResponse<BannedUser[]>>('banned-users');
  return result.data?.users ?? [];
}

export async function setUserBanStatus(profileId: string, isBanned: boolean): Promise<{ error: string | null }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-user-action', {
      body: { profileId, isBanned },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update user status. Please try again.') };
    return { error: null };
  } catch (error) {
    console.error('user ban status update failed', error);
    return { error: 'Could not update user status. Please try again.' };
  }
}

export type SpecialSpinAccess = {
  exists: boolean;
  enabled: boolean;
  eligible_5: boolean;
  eligible_10: boolean;
  eligible_25: boolean;
  eligible_50: boolean;
  granted_at: string | null;
  updated_at: string | null;
  granted_by: string | null;
};

export type SpecialSpinAccessUser = {
  id: string;
  enabled: boolean;
  eligible_5: boolean;
  eligible_10: boolean;
  eligible_25: boolean;
  eligible_50: boolean;
  granted_at: string | null;
  updated_at: string | null;
  granted_by: string | null;
  profile: {
    id: string;
    username: string | null;
    first_name: string | null;
    tg_id: number;
    balance: number;
    total_deposited: number;
    created_at: string;
    plan_name: string | null;
  } | null;
};

type BonusSpinGrantStatus = 'granted' | 'claimed' | 'expired' | 'revoked';

export type BonusSpinGrant = {
  id: string;
  profile_id: string;
  amount: number;
  remaining: number;
  reason: string | null;
  granted_by: string | null;
  granted_at: string;
  is_active: boolean;
  status: BonusSpinGrantStatus;
  claim_deadline: string | null;
  usage_expiry_seconds: number | null;
  claimed_at: string | null;
  expires_at: string | null;
  used_count: number;
  profile: {
    id: string;
    username: string | null;
    first_name: string | null;
    tg_id: number;
    bonus_spins: number;
    plan_name: string | null;
  } | null;
};

export type BonusSpinUserSummary = {
  id: string;
  username: string | null;
  first_name: string | null;
  tg_id: number;
  bonus_spins: number;
  plan_name: string | null;
};

export type BonusSpinGrantsForUser = {
  balance: number;
  grants: {
    id: string;
    amount: number;
    remaining: number;
    reason: string | null;
    granted_by: string | null;
    granted_at: string;
    is_active: boolean;
    status: BonusSpinGrantStatus;
    claim_deadline: string | null;
    usage_expiry_seconds: number | null;
    claimed_at: string | null;
    expires_at: string | null;
    used_count: number;
  }[];
};

export async function fetchBonusSpinGrants(): Promise<{ grants: BonusSpinGrant[]; totalGrantedAllTime: number }> {
  const result = await adminRead<ResourceResponse<BonusSpinGrant[]>>('bonus-spin-grants');
  return {
    grants: result.data?.grants ?? [],
    totalGrantedAllTime: typeof result.data?.totalGrantedAllTime === 'number' ? result.data.totalGrantedAllTime : (result.data?.grants ?? []).reduce((sum, g) => sum + g.amount, 0),
  };
}

export async function fetchBonusSpinUsersSummary(): Promise<BonusSpinUserSummary[]> {
  const result = await adminRead<ResourceResponse<BonusSpinUserSummary[]>>('bonus-spin-grants-summary');
  return result.data?.users ?? [];
}

const BONUS_SPIN_BATCH_SIZE = 250;

type BonusSpinSendTarget = { profileIds: string[] } | { allMembers: true };

type BonusSpinSendOptions = {
  claimDeadlineSeconds?: number | null;
  usageExpirySeconds?: number | null;
  reason?: string;
};

type BonusSpinSendResult = {
  error: string | null;
  grantedCount: number;
  alreadyGrantedCount: number;
};

type BonusSpinSendCallbacks = {
  onBatchStart?: (batchNumber: number, totalBatches: number | null) => void;
  onBatchDone?: (batchNumber: number, counts: { granted: number; alreadyGranted: number }) => void;
  onBatchFailed?: (batchNumber: number) => void;
};

type BonusGrantBatchPayload = {
  amount: number;
  batchKey: string;
  profileIds?: string[];
  allMembers?: true;
  afterId?: string | null;
  reason?: string;
  claimDeadlineSeconds: number | null;
  usageExpirySeconds: number | null;
};

type BonusGrantBatchCounts = { granted_count: number; duplicate_count: number };

async function invokeBonusGrantBatch(payload: BonusGrantBatchPayload): Promise<{
  error: string | null;
  counts?: BonusGrantBatchCounts;
  hasMore: boolean;
  nextCursor: string | null;
}> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated', hasMore: false, nextCursor: null };
  const fallbackError = 'Could not grant bonus spins. Please try again.';
  try {
    const { data, error } = await supabase.functions.invoke('admin-user-action', {
      body: { action: 'grant-bonus-spins', ...payload },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) {
      return { error: await getFunctionError(error, data, fallbackError), hasMore: false, nextCursor: null };
    }
    const counts = data?.data as BonusGrantBatchCounts | undefined;
    if (typeof counts?.granted_count !== 'number' || typeof counts?.duplicate_count !== 'number') {
      return { error: fallbackError, hasMore: false, nextCursor: null };
    }
    return {
      error: null,
      counts,
      hasMore: data?.hasMore === true,
      nextCursor: typeof data?.nextCursor === 'string' ? data.nextCursor : null,
    };
  } catch (error) {
    console.error('grant bonus spins failed', error);
    return { error: fallbackError, hasMore: false, nextCursor: null };
  }
}

// Batch keys derive from sendId, so re-running the same send after a failure skips
// members already granted instead of granting them twice.
export async function sendBonusSpins(
  target: BonusSpinSendTarget,
  amount: number,
  sendId: string,
  options: BonusSpinSendOptions,
  callbacks: BonusSpinSendCallbacks = {},
): Promise<BonusSpinSendResult> {
  const shared = {
    amount,
    reason: options.reason,
    claimDeadlineSeconds: options.claimDeadlineSeconds ?? null,
    usageExpirySeconds: options.usageExpirySeconds ?? null,
  };
  const fallbackError = 'Could not grant bonus spins. Please try again.';
  let grantedCount = 0;
  let alreadyGrantedCount = 0;
  const failWith = (error: string | null): BonusSpinSendResult => ({
    error: error ?? fallbackError,
    grantedCount,
    alreadyGrantedCount,
  });
  const runBatch = async (batchNumber: number, totalBatches: number | null, payload: BonusGrantBatchPayload) => {
    callbacks.onBatchStart?.(batchNumber, totalBatches);
    const result = await invokeBonusGrantBatch(payload);
    if (result.error || !result.counts) {
      callbacks.onBatchFailed?.(batchNumber);
      return { ok: false as const, error: result.error, hasMore: false, nextCursor: null };
    }
    grantedCount += result.counts.granted_count;
    alreadyGrantedCount += result.counts.duplicate_count;
    callbacks.onBatchDone?.(batchNumber, {
      granted: result.counts.granted_count,
      alreadyGranted: result.counts.duplicate_count,
    });
    return { ok: true as const, error: null, hasMore: result.hasMore, nextCursor: result.nextCursor };
  };

  if ('allMembers' in target) {
    let cursor: string | null = null;
    for (let batchNumber = 1; ; batchNumber += 1) {
      const result = await runBatch(batchNumber, null, {
        ...shared,
        allMembers: true,
        afterId: cursor,
        batchKey: `${sendId}:all:${cursor ?? 'start'}`,
      });
      if (!result.ok) return failWith(result.error);
      if (!result.hasMore || !result.nextCursor) break;
      cursor = result.nextCursor;
    }
    return { error: null, grantedCount, alreadyGrantedCount };
  }

  const sortedIds = [...target.profileIds].sort();
  const totalBatches = Math.ceil(sortedIds.length / BONUS_SPIN_BATCH_SIZE);
  for (let index = 0; index < totalBatches; index += 1) {
    const start = index * BONUS_SPIN_BATCH_SIZE;
    const result = await runBatch(index + 1, totalBatches, {
      ...shared,
      profileIds: sortedIds.slice(start, start + BONUS_SPIN_BATCH_SIZE),
      batchKey: `${sendId}:${index}`,
    });
    if (!result.ok) return failWith(result.error);
  }
  return { error: null, grantedCount, alreadyGrantedCount };
}

export async function revokeBonusSpins(
  profileId: string,
  amount: number,
): Promise<{ error: string | null; revokedCount?: number }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-user-action', {
      body: { action: 'revoke-bonus-spins', profileId, amount },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not revoke bonus spins. Please try again.') };
    return { error: null, revokedCount: data?.data?.revoked_count };
  } catch (error) {
    console.error('revoke bonus spins failed', error);
    return { error: 'Could not revoke bonus spins. Please try again.' };
  }
}

export async function fetchSpecialSpinAccessUsers(): Promise<SpecialSpinAccessUser[]> {
  const result = await adminRead<ResourceResponse<SpecialSpinAccessUser[]>>('special-spin-access-users');
  return result.data?.users ?? [];
}

export async function setSpecialSpinAccess(
  profileId: string,
  enabled: boolean,
  eligible5: boolean,
  eligible10: boolean,
  eligible25: boolean,
  eligible50: boolean,
): Promise<{ error: string | null; data?: SpecialSpinAccess }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-user-action', {
      body: { profileId, action: 'set-special-spin-access', enabled, eligible5, eligible10, eligible25, eligible50 },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update special spin access. Please try again.') };
    return { error: null, data: data?.data as SpecialSpinAccess | undefined };
  } catch (error) {
    console.error('special spin access update failed', error);
    return { error: 'Could not update special spin access. Please try again.' };
  }
}

export async function processWithdrawalAction(requestId: string, action: 'approve' | 'reject' | 'paid' | 'undo_paid' | 'correct_hash', adminNote?: string, txHash?: string): Promise<{ error: string | null; warning?: string }> {
  const secret = getAdminSecret();
  if (!secret) return { error: 'Admin session expired' };
  try {
    const response = await fetch(withdrawalActionUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        'x-admin-secret': secret,
      },
      body: JSON.stringify({ requestId, action, adminNote, txHash }),
    });
    const data = await response.json().catch(() => null) as { error?: unknown; warning?: unknown } | null;
    if (!response.ok || typeof data?.error === 'string') {
      return { error: typeof data?.error === 'string' ? data.error : 'Could not process the withdrawal. Please try again.' };
    }
    return { error: null, warning: typeof data?.warning === 'string' ? data.warning : undefined };
  } catch (error) {
    console.error('process withdrawal failed', error);
    return { error: 'Could not process the withdrawal. Please try again.' };
  }
}

export type AdminSupportMessage = {
  id: string;
  profile_id: string;
  tg_id: number;
  subject: string;
  message: string;
  status: string;
  admin_reply: string | null;
  replied_at: string | null;
  created_at: string;
  profile?: Pick<Profile, 'id' | 'username' | 'first_name' | 'tg_id' | 'photo_url'> | null;
};

export async function fetchAdminSupportMessagesResult(status?: string): Promise<{ messages: AdminSupportMessage[]; error: string | null }> {
  const secret = getAdminSecret();
  if (!secret) return { messages: [], error: 'Admin session expired' };
  try {
    const params = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/reply-support${params}`, {
      headers: {
        'x-admin-secret': secret,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
      },
    });
    const json = await response.json().catch(() => null) as { messages?: AdminSupportMessage[]; error?: unknown } | null;
    if (!response.ok || typeof json?.error === 'string') {
      return {
        messages: [],
        error: typeof json?.error === 'string' ? json.error : 'Could not load support messages.',
      };
    }
    return { messages: json?.messages ?? [], error: null };
  } catch {
    return { messages: [], error: 'Could not load support messages.' };
  }
}

export async function fetchAdminSupportMessages(status?: string): Promise<AdminSupportMessage[]> {
  const result = await fetchAdminSupportMessagesResult(status);
  return result.messages;
}

export async function replyToSupportMessage(
  messageId: string,
  replyText: string,
): Promise<{ error: string | null; warning?: string; message?: string }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('reply-support', { body: { messageId, replyText }, headers: { 'x-admin-secret': adminSecret } });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not send the support reply. Please try again.') };
    return {
      error: null,
      warning: typeof data?.warning === 'string' && data.warning.trim() ? data.warning.trim() : undefined,
      message: typeof data?.message === 'string' && data.message.trim() ? data.message.trim() : undefined,
    };
  } catch (error) {
    console.error('support reply failed', error);
    return { error: 'Could not send the support reply. Please try again.' };
  }
}

async function updateSupportMessageRequest(method: 'PATCH' | 'DELETE', body: Record<string, string>): Promise<{ error: string | null; warning?: string }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/reply-support`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        'x-admin-secret': adminSecret,
      },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null) as { error?: unknown; warning?: unknown } | null;
    if (!response.ok || typeof data?.error === 'string') {
      return { error: typeof data?.error === 'string' ? data.error : 'Could not update the support message. Please try again.' };
    }
    return {
      error: null,
      warning: typeof data?.warning === 'string' && data.warning.trim() ? data.warning.trim() : undefined,
    };
  } catch (error) {
    console.error('support message update failed', error);
    return { error: 'Could not update the support message. Please try again.' };
  }
}

export async function editSupportMessageReply(messageId: string, replyText: string): Promise<{ error: string | null; warning?: string }> {
  return updateSupportMessageRequest('PATCH', { messageId, action: 'edit_reply', replyText });
}

export async function deleteSupportMessageReply(messageId: string): Promise<{ error: string | null; warning?: string }> {
  return updateSupportMessageRequest('DELETE', { messageId });
}

export type DepositSettings = {
  id: number;
  ton_receiving_address: string;
  updated_at: string | null;
  updated_by: string | null;
};

export type DepositAddressAuditEntry = {
  id: number;
  old_address: string | null;
  new_address: string;
  updated_by: string | null;
  changed_at: string;
};

export async function fetchDepositSettings(): Promise<DepositSettings | null> {
  const result = await adminRead<{ depositSettings: DepositSettings | null }>('deposit-settings');
  return result.data?.depositSettings ?? null;
}

export async function fetchDepositAddressAuditLog(): Promise<DepositAddressAuditEntry[]> {
  const result = await adminRead<{ auditLog: DepositAddressAuditEntry[] }>('deposit-address-audit-log');
  return result.data?.auditLog ?? [];
}

export async function updateDepositSettings(
  tonReceivingAddress: string,
  updatedBy?: string,
): Promise<{ error: string | null; settings?: DepositSettings }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-deposit-action', {
      body: { action: 'update-settings', tonReceivingAddress, updatedBy: updatedBy ?? 'admin' },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update deposit settings.') };
    return { error: null, settings: data?.depositSettings as DepositSettings | undefined };
  } catch (error) {
    console.error('deposit settings update failed', error);
    return { error: 'Could not update deposit settings. Please try again.' };
  }
}

export type WithdrawalSettings = {
  id: number;
  free_withdrawal_enabled: boolean;
  show_next_plan_upgrade_requirement: boolean;
  task_completion_requirement_enabled: boolean;
  minimum_completed_tasks: number;
  task_upgrade_requirement_enabled: boolean;
  minimum_withdrawal_ton: number;
  updated_at: string | null;
  updated_by: string | null;
  schemaOutdated?: boolean;
  taskCompletionSchemaOutdated?: boolean;
  taskUpgradeSchemaOutdated?: boolean;
};

export async function fetchWithdrawalSettings(): Promise<WithdrawalSettings | null> {
  const result = await adminRead<{
    withdrawalSettings: WithdrawalSettings | null;
    schemaOutdated?: boolean;
    taskCompletionSchemaOutdated?: boolean;
    taskUpgradeSchemaOutdated?: boolean;
  }>('withdrawal-settings');
  const settings = result.data?.withdrawalSettings ?? null;
  if (!settings) return null;
  const minimumCompletedTasks = Number(settings.minimum_completed_tasks ?? 1);
  return {
    ...settings,
    show_next_plan_upgrade_requirement: Boolean(settings.show_next_plan_upgrade_requirement),
    task_completion_requirement_enabled: Boolean(settings.task_completion_requirement_enabled),
    minimum_completed_tasks: Number.isInteger(minimumCompletedTasks) && minimumCompletedTasks >= 1
      ? minimumCompletedTasks
      : 1,
    task_upgrade_requirement_enabled: Boolean(settings.task_upgrade_requirement_enabled),
    schemaOutdated: Boolean(result.data?.schemaOutdated),
    taskCompletionSchemaOutdated: Boolean(result.data?.taskCompletionSchemaOutdated),
    taskUpgradeSchemaOutdated: Boolean(result.data?.taskUpgradeSchemaOutdated),
  };
}

export async function updateFreeWithdrawal(
  enabled: boolean,
  updatedBy?: string,
): Promise<{ error: string | null; settings?: WithdrawalSettings }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-withdrawal-action', {
      body: { action: 'update-free-withdrawal', enabled, updatedBy: updatedBy ?? 'admin' },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update free withdrawal.') };
    return { error: null, settings: data?.withdrawalSettings as WithdrawalSettings | undefined };
  } catch (error) {
    console.error('free withdrawal update failed', error);
    return { error: 'Could not update free withdrawal. Please try again.' };
  }
}

export async function updateShowNextPlanUpgradeRequirement(
  enabled: boolean,
  updatedBy?: string,
): Promise<{ error: string | null; settings?: WithdrawalSettings }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-withdrawal-action', {
      body: { action: 'update-show-next-plan-upgrade-requirement', enabled, updatedBy: updatedBy ?? 'admin' },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update next plan upgrade requirement setting.') };
    return { error: null, settings: data?.withdrawalSettings as WithdrawalSettings | undefined };
  } catch (error) {
    console.error('show next plan upgrade requirement update failed', error);
    return { error: 'Could not update next plan upgrade requirement setting. Please try again.' };
  }
}

export async function updateTaskCompletionRequirement(
  enabled: boolean,
  minimumCompletedTasks: number,
  updatedBy?: string,
): Promise<{ error: string | null; settings?: WithdrawalSettings }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-withdrawal-action', {
      body: {
        action: 'update-task-completion-requirement',
        enabled,
        minimumCompletedTasks,
        updatedBy: updatedBy ?? 'admin',
      },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update task completion requirement setting.') };
    return { error: null, settings: data?.withdrawalSettings as WithdrawalSettings | undefined };
  } catch (error) {
    console.error('task completion requirement update failed', error);
    return { error: 'Could not update task completion requirement setting. Please try again.' };
  }
}

export async function updateTaskUpgradeRequirement(
  enabled: boolean,
  updatedBy?: string,
): Promise<{ error: string | null; settings?: WithdrawalSettings }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-withdrawal-action', {
      body: {
        action: 'update-task-upgrade-requirement',
        enabled,
        updatedBy: updatedBy ?? 'admin',
      },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update task upgrade requirement setting.') };
    return { error: null, settings: data?.withdrawalSettings as WithdrawalSettings | undefined };
  } catch (error) {
    console.error('task upgrade requirement update failed', error);
    return { error: 'Could not update task upgrade requirement setting. Please try again.' };
  }
}

export type AdminReferralSettings = {
  id: number;
  wallet_connection_required: boolean;
  updated_at: string | null;
  updated_by: string | null;
  schemaOutdated?: boolean;
};

export async function fetchReferralSettings(): Promise<AdminReferralSettings | null> {
  const result = await adminRead<{
    referralSettings: AdminReferralSettings | null;
    schemaOutdated?: boolean;
  }>('referral-settings');
  const settings = result.data?.referralSettings ?? null;
  if (!settings) return null;
  return {
    ...settings,
    wallet_connection_required: Boolean(settings.wallet_connection_required),
    schemaOutdated: Boolean(result.data?.schemaOutdated),
  };
}

export async function updateReferralWalletConnectionRequirement(
  enabled: boolean,
  updatedBy?: string,
): Promise<{ error: string | null; settings?: AdminReferralSettings }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-referral-action', {
      body: {
        action: 'update-wallet-connection-requirement',
        enabled,
        updatedBy: updatedBy ?? 'admin',
      },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) {
      return { error: await getFunctionError(error, data, 'Could not update referral wallet connection requirement.') };
    }
    const raw = data?.referralSettings as AdminReferralSettings | undefined;
    return {
      error: null,
      settings: raw ? { ...raw, wallet_connection_required: Boolean(raw.wallet_connection_required), schemaOutdated: false } : undefined,
    };
  } catch (error) {
    console.error('referral wallet connection requirement update failed', error);
    return { error: 'Could not update referral wallet connection requirement. Please try again.' };
  }
}

export async function updateMinimumWithdrawal(
  minimumWithdrawalTon: number,
  updatedBy?: string,
): Promise<{ error: string | null; settings?: WithdrawalSettings }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-withdrawal-action', {
      body: { action: 'update-minimum-withdrawal', minimumWithdrawalTon, updatedBy: updatedBy ?? 'admin' },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update minimum withdrawal.') };
    return { error: null, settings: data?.withdrawalSettings as WithdrawalSettings | undefined };
  } catch (error) {
    console.error('minimum withdrawal update failed', error);
    return { error: 'Could not update minimum withdrawal. Please try again.' };
  }
}

export async function updateUserFreeWithdrawalOverride(
  profileId: string,
  enabled: boolean | null,
): Promise<{ error: string | null; override?: boolean | null }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-user-action', {
      body: { action: 'set-free-withdrawal-override', profileId, enabled },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update this user setting.') };
    return { error: null, override: data?.profile?.free_withdrawal_override ?? null };
  } catch (error) {
    console.error('user free withdrawal update failed', error);
    return { error: 'Could not update this user setting. Please try again.' };
  }
}

export type TonAddressDetails = {
  workchain: number;
  isBounceable: boolean;
  isTestnet: boolean;
  raw: string;
};

export async function validateTonAddress(
  tonReceivingAddress: string,
): Promise<{ valid: boolean; error: string | null; details?: TonAddressDetails }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { valid: false, error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-deposit-action', {
      body: { action: 'validate-address', tonReceivingAddress },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error) return { valid: false, error: await getFunctionError(error, data, 'Validation request failed.') };
    if (data?.valid === true) {
      return { valid: true, error: null, details: data.details as TonAddressDetails | undefined };
    }
    return { valid: false, error: (data?.error as string) ?? 'Invalid TON address.' };
  } catch {
    return { valid: false, error: 'Could not validate address. Please try again.' };
  }
}

export type AdminSwapSettings = SwapSettings & {
  id: number;
  updated_at: string | null;
  updated_by: string | null;
};

type UpdateSwapSettingsPayload = {
  swapsEnabled: boolean;
  rateMode: SwapRateMode;
  avxReferencePriceUsd: number;
  mnxToTonRate: number;
  tonToMnxRate: number;
  feeType: SwapFeeType;
  swapFeeMnx: number;
  swapFeeTon: number;
  feePercentage: number;
  minSwapAmount: number;
  maxSwapAmount: number | null;
};

function parseBooleanSetting(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'false' || normalized === '0' || normalized === 'off') return false;
    if (normalized === 'true' || normalized === '1' || normalized === 'on') return true;
  }
  return fallback;
}

function normalizeAdminSwapSettingsRow(row: AdminSwapSettings | null | undefined): AdminSwapSettings | null {
  if (!row) return null;
  const maxRaw = row.max_swap_amount as unknown;
  const maxParsed = maxRaw === null || maxRaw === undefined || maxRaw === '' ? null : Number(maxRaw);
  return {
    ...row,
    swaps_enabled: parseBooleanSetting(row.swaps_enabled as unknown, true),
    rate_mode: row.rate_mode === 'fixed' ? 'fixed' : 'market',
    avx_reference_price_usd: Number(row.avx_reference_price_usd ?? 1),
    mnx_to_ton_rate: Number(row.mnx_to_ton_rate ?? 1),
    ton_to_mnx_rate: Number(row.ton_to_mnx_rate ?? 1),
    fee_type: row.fee_type === 'percentage' ? 'percentage' : 'fixed',
    swap_fee_mnx: Number(row.swap_fee_mnx ?? 0.1),
    swap_fee_ton: Number(row.swap_fee_ton ?? 0.1),
    fee_percentage: Number(row.fee_percentage ?? 0),
    min_swap_amount: Number(row.min_swap_amount ?? 1),
    max_swap_amount: maxParsed !== null && Number.isFinite(maxParsed) ? maxParsed : null,
  };
}

export async function fetchAdminSwapSettings(): Promise<{
  settings: AdminSwapSettings | null;
  error: string | null;
  schemaOutdated?: boolean;
}> {
  const result = await adminRead<{ swapSettings: AdminSwapSettings | null; schemaOutdated?: boolean }>('swap-settings');
  return {
    settings: normalizeAdminSwapSettingsRow(result.data?.swapSettings),
    error: result.error,
    schemaOutdated: Boolean(result.data?.schemaOutdated),
  };
}

export async function updateSwapsEnabled(
  swapsEnabled: boolean,
  updatedBy = 'admin',
): Promise<{ error: string | null; settings?: AdminSwapSettings }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-swap-action', {
      body: { action: 'toggle-swaps', swapsEnabled, updatedBy },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) {
      return { error: await getFunctionError(error, data, 'Could not update swap status.') };
    }
    const normalized = normalizeAdminSwapSettingsRow(data?.swapSettings as AdminSwapSettings | undefined);
    if (!normalized || normalized.swaps_enabled !== swapsEnabled) {
      return { error: 'Database did not confirm swap status change.' };
    }
    return { error: null, settings: normalized };
  } catch (error) {
    console.error('swap status toggle failed', error);
    return { error: 'Could not update swap status. Please try again.' };
  }
}

export async function updateSwapSettings(
  payload: UpdateSwapSettingsPayload,
  updatedBy?: string,
): Promise<{ error: string | null; settings?: AdminSwapSettings }> {
  const adminSecret = getAdminSecret();
  if (!adminSecret) return { error: 'Not authenticated' };
  try {
    const { data, error } = await supabase.functions.invoke('admin-swap-action', {
      body: { action: 'update-settings', ...payload, updatedBy: updatedBy ?? 'admin' },
      headers: { 'x-admin-secret': adminSecret },
    });
    if (error || data?.error) return { error: await getFunctionError(error, data, 'Could not update swap settings.') };
    return { error: null, settings: normalizeAdminSwapSettingsRow(data?.swapSettings as AdminSwapSettings | undefined) ?? undefined };
  } catch (error) {
    console.error('swap settings update failed', error);
    return { error: 'Could not update swap settings. Please try again.' };
  }
}

