import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  buildProfileSearchFilters,
  buildSpinOrFilters,
  buildTransactionOrFilters,
  calculateAllTimeSpinAwarded,
  corsPreflightResponse,
  createJsonResponder,
  getEnv,
  hasConnectedWalletForReferral,
  isAdminAuthorized,
  isUuid,
  runWithConcurrency,
} from '../_shared/config.ts';

const USER_SORTS = ['newest', 'referrals', 'mnx', 'ton'];
const ALLOWED_STATUS_FILTERS = new Set(['all', 'pending', 'approved', 'rejected', 'paid', 'confirmed', 'failed', 'review']);
const STATS_PAGE_SIZE = 1000;
const RETRY_DEPOSIT_CONCURRENCY = 5;
const RETRY_DEPOSIT_TIMEOUT_MS = 15000;

type PlanRow = { id: string; name: string };
type SpecialAccessProfile = { id: string; username: string | null; first_name: string | null; tg_id: number; balance: number; total_deposited: number; created_at: string; plan_id: string | null };
type SpecialAccessRow = { profile_id: string; enabled: boolean; eligible_5: boolean; eligible_10: boolean; eligible_25: boolean; eligible_50: boolean; granted_at: string | null; updated_at: string | null; granted_by: string | null; profile: SpecialAccessProfile | null };
type BonusGrantProfile = { id: string; username: string | null; first_name: string | null; tg_id: number; bonus_spins: number; plan_id: string | null };
type BonusGrantRow = { profile: BonusGrantProfile | null; plan_id?: string | null; [key: string]: unknown };
type BonusSpinSummary = { id: string; username: string | null; first_name: string | null; tg_id: number; bonus_spins: number; plan_name: string | null };

async function sumPaginatedProfilesTotals(supabase: ReturnType<typeof createClient>) {
  let offset = 0;
  let totalDeposited = 0;
  let totalMined = 0;
  while (true) {
    const { data, error } = await supabase
      .from('profiles')
      .select('total_deposited, total_mined')
      .order('id', { ascending: true })
      .range(offset, offset + STATS_PAGE_SIZE - 1);
    if (error) throw error;
    const rows = data ?? [];
    for (const row of rows) {
      totalDeposited += Number(row.total_deposited || 0);
      totalMined += Number(row.total_mined || 0);
    }
    if (rows.length < STATS_PAGE_SIZE) break;
    offset += STATS_PAGE_SIZE;
  }
  return { totalDeposited, totalMined };
}

async function sumPaginatedPaidWithdrawals(supabase: ReturnType<typeof createClient>) {
  let offset = 0;
  let totalWithdrawn = 0;
  while (true) {
    const { data, error } = await supabase
      .from('withdrawal_requests')
      .select('amount')
      .eq('status', 'paid')
      .order('id', { ascending: true })
      .range(offset, offset + STATS_PAGE_SIZE - 1);
    if (error) throw error;
    const rows = data ?? [];
    for (const row of rows) {
      totalWithdrawn += Number(row.amount || 0);
    }
    if (rows.length < STATS_PAGE_SIZE) break;
    offset += STATS_PAGE_SIZE;
  }
  return totalWithdrawn;
}

async function sumPaginatedBonusSpinGrants(supabase: ReturnType<typeof createClient>): Promise<number> {
  let offset = 0;
  let totalGranted = 0;
  while (true) {
    const { data, error } = await supabase
      .from('bonus_spin_grants')
      .select('amount')
      .order('id', { ascending: true })
      .range(offset, offset + STATS_PAGE_SIZE - 1);
    if (error) throw error;
    const rows = data ?? [];
    for (const row of rows) {
      totalGranted += Number(row.amount || 0);
    }
    if (rows.length < STATS_PAGE_SIZE) break;
    offset += STATS_PAGE_SIZE;
  }
  return totalGranted;
}

async function sumPaginatedSpinHistoryTotals(supabase: ReturnType<typeof createClient>) {
  let offset = 0;
  let totalAwarded = 0;
  let totalSpins = 0;
  let includeRewardStatus = true;
  while (true) {
    const selectFields = includeRewardStatus ? 'prize_amount, reward_status' : 'prize_amount';
    const { data, error } = await supabase
      .from('spin_history')
      .select(selectFields)
      .order('id', { ascending: true })
      .range(offset, offset + STATS_PAGE_SIZE - 1);
    if (error) {
      if (includeRewardStatus && error.code === '42703') {
        includeRewardStatus = false;
        continue;
      }
      throw error;
    }
    const rows = (data ?? []) as Array<{ prize_amount?: number | string | null; reward_status?: string | null }>;
    totalAwarded += calculateAllTimeSpinAwarded(rows);
    totalSpins += rows.length;
    if (rows.length < STATS_PAGE_SIZE) break;
    offset += STATS_PAGE_SIZE;
  }
  return { totalAwarded, totalSpins };
}

async function attachSpinProfiles(
  supabase: ReturnType<typeof createClient>,
  rows: Array<Record<string, unknown>>,
) {
  const profileIds = [...new Set(
    rows
      .map((row) => (typeof row.profile_id === 'string' ? row.profile_id : null))
      .filter((id): id is string => Boolean(id)),
  )];
  if (profileIds.length === 0) {
    return rows.map((row) => ({ ...row, profile: null }));
  }

  const profileMap: Record<string, { id: string; username: string | null; first_name: string | null; tg_id: number }> = {};
  for (let index = 0; index < profileIds.length; index += 200) {
    const batch = profileIds.slice(index, index + 200);
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, username, first_name, tg_id')
      .in('id', batch);
    if (profilesError) {
      console.error('admin-read spins profile lookup failed:', profilesError.code ?? 'unknown', profilesError.message);
      continue;
    }
    for (const profile of profiles ?? []) {
      profileMap[profile.id as string] = {
        id: profile.id as string,
        username: (profile.username as string | null) ?? null,
        first_name: (profile.first_name as string | null) ?? null,
        tg_id: Number(profile.tg_id),
      };
    }
  }

  return rows.map((row) => {
    const profileId = typeof row.profile_id === 'string' ? row.profile_id : '';
    return {
      ...row,
      profile: profileId ? profileMap[profileId] ?? null : null,
    };
  });
}

async function getReferralWalletConnectionRequired(
  supabase: ReturnType<typeof createClient>,
): Promise<{ required: boolean; schemaOutdated: boolean }> {
  const { data, error } = await supabase
    .from('referral_settings')
    .select('wallet_connection_required')
    .eq('id', 1)
    .maybeSingle();
  if (error?.code === '42P01' || error?.code === '42703') {
    return { required: false, schemaOutdated: true };
  }
  if (error) throw error;
  return {
    required: Boolean(data?.wallet_connection_required),
    schemaOutdated: false,
  };
}

async function countQualifiedReferrals(supabase: ReturnType<typeof createClient>): Promise<number> {
  let offset = 0;
  let qualified = 0;
  let includeFirstWalletCol = true;
  while (true) {
    const selectClause = includeFirstWalletCol
      ? 'id, referred:profiles!referred_id(wallet_address, first_wallet_connected_at)'
      : 'id, referred:profiles!referred_id(wallet_address)';
    const { data, error } = await supabase
      .from('referrals')
      .select(selectClause)
      .order('id', { ascending: true })
      .range(offset, offset + STATS_PAGE_SIZE - 1);
    if (error?.code === '42703' && includeFirstWalletCol) {
      includeFirstWalletCol = false;
      continue;
    }
    if (error) throw error;
    const rows = (data ?? []) as Array<{
      id: string;
      referred?: { wallet_address?: string | null; first_wallet_connected_at?: string | null } | Array<{ wallet_address?: string | null; first_wallet_connected_at?: string | null }> | null;
    }>;
    for (const row of rows) {
      const referred = Array.isArray(row.referred) ? row.referred[0] : row.referred;
      if (hasConnectedWalletForReferral(referred)) qualified += 1;
    }
    if (rows.length < STATS_PAGE_SIZE) break;
    offset += STATS_PAGE_SIZE;
  }
  return qualified;
}

async function findMatchingProfileIds(supabase: ReturnType<typeof createClient>, rawSearch: string): Promise<string[]> {
  const filters = buildProfileSearchFilters(rawSearch);
  if (filters.length === 0) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('id')
    .or(filters.join(','))
    .limit(500);
  if (error) throw error;
  return (data ?? []).map((row) => row.id as string).filter(Boolean);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse(req, 'GET, OPTIONS', 'X-Admin-Secret');
  const response = createJsonResponder(req, 'GET, OPTIONS', 'X-Admin-Secret');
  if (req.method !== 'GET') return response({ error: 'Method not allowed' }, 405);
  if (!isAdminAuthorized(req)) return response({ error: 'Unauthorized' }, 401);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) return response({ error: 'Server misconfiguration' }, 500);
    const supabase = createClient(supabaseUrl, serviceKey);
    const url = new URL(req.url);
    const resource = url.searchParams.get('resource') ?? 'verify';
    const status = url.searchParams.get('status');

    if (resource === 'verify') return response({ valid: true });

    if (resource === 'retry-pending-deposits') {
      const adminSecret = getEnv('ADMIN_SECRET');
      if (!adminSecret) return response({ error: 'Server misconfiguration' }, 500);
      const { data: pendingRows, error: pendingError } = await supabase
        .from('deposit_verifications')
        .select('id, profile_id, tx_hash, token, amount, receiving_address, sender_address, plan_id, profile:profiles!profile_id(tg_id, wallet_address)')
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
        .limit(50);
      if (pendingError) return response({ error: 'Could not load pending deposits' }, 500);

      const results = await runWithConcurrency(pendingRows ?? [], RETRY_DEPOSIT_CONCURRENCY, async (deposit) => {
        const profile = Array.isArray(deposit.profile) ? deposit.profile[0] : deposit.profile;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), RETRY_DEPOSIT_TIMEOUT_MS);
        try {
          const retryResponse = await fetch(`${supabaseUrl}/functions/v1/verify-deposit`, {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${serviceKey}`,
              Apikey: serviceKey,
              'x-admin-secret': adminSecret,
            },
            body: JSON.stringify({
              profileId: deposit.profile_id,
              txHash: deposit.tx_hash,
              token: deposit.token,
              amount: Number(deposit.amount),
              receivingAddress: deposit.receiving_address,
              senderAddress: deposit.sender_address ?? profile?.wallet_address ?? null,
              planId: deposit.plan_id,
            }),
          });
          const result = await retryResponse.json().catch(() => ({ status: retryResponse.ok ? 'pending' : 'failed' }));
          return { id: deposit.id, status: result.status ?? 'pending' };
        } catch (retryError) {
          console.error('admin retry-pending-deposits fetch failed:', deposit.id, retryError);
          return { id: deposit.id, status: 'pending' };
        } finally {
          clearTimeout(timeout);
        }
      });
      return response({ results });
    }

    if (resource === 'stats') {
      const walletRequirement = await getReferralWalletConnectionRequired(supabase);
      const [
        usersCountRes,
        pendingDepositsRes,
        pendingWithdrawalsRes,
        activePlansRes,
        referralsCountRes,
        profileTotals,
        totalWithdrawn,
      ] = await Promise.all([
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase.from('deposit_verifications').select('id', { count: 'exact', head: true }).in('status', ['pending', 'review']),
        supabase.from('withdrawal_requests').select('id', { count: 'exact', head: true }).in('status', ['pending', 'approved']),
        supabase.from('user_plans').select('id', { count: 'exact', head: true }).eq('is_active', true),
        walletRequirement.required
          ? countQualifiedReferrals(supabase).then((count) => ({ count, error: null }))
          : supabase.from('referrals').select('id', { count: 'exact', head: true }),
        sumPaginatedProfilesTotals(supabase),
        sumPaginatedPaidWithdrawals(supabase),
      ]);
      if (
        usersCountRes.error
        || pendingDepositsRes.error
        || pendingWithdrawalsRes.error
        || activePlansRes.error
        || referralsCountRes.error
      ) {
        return response({ error: 'Could not load admin statistics' }, 500);
      }
      return response({
        stats: {
          totalUsers: usersCountRes.count ?? 0,
          totalDeposited: profileTotals.totalDeposited,
          totalWithdrawn,
          pendingDeposits: pendingDepositsRes.count ?? 0,
          pendingWithdrawals: pendingWithdrawalsRes.count ?? 0,
          totalMined: profileTotals.totalMined,
          activePlans: activePlansRes.count ?? 0,
          totalReferrals: referralsCountRes.count ?? 0,
        },
      });
    }

    if (resource === 'users') {
      const search = url.searchParams.get('search')?.trim() || null;
      const sort = url.searchParams.get('sort') ?? 'newest';
      const direction = url.searchParams.get('direction') ?? 'desc';
      const limit = Number.parseInt(url.searchParams.get('limit') ?? '200', 10);
      const offset = Number.parseInt(url.searchParams.get('offset') ?? '0', 10);
      if (!USER_SORTS.includes(sort) || !['asc', 'desc'].includes(direction)) return response({ error: 'Invalid sort' }, 400);
      if (!Number.isInteger(limit) || limit < 1 || limit > 500 || !Number.isInteger(offset) || offset < 0) return response({ error: 'Invalid paging' }, 400);
      const { data, error } = await supabase.rpc('admin_list_users', {
        p_search: search,
        p_sort: sort,
        p_direction: direction,
        p_limit: limit,
        p_offset: offset,
      });
      if (error || !data) return response({ error: 'Could not load users' }, 500);
      return response({ users: data.users ?? [], total: data.total ?? 0 });
    }

    if (resource === 'banned-users') {
      const { data: users, error } = await supabase.from('profiles').select('id, username, first_name, tg_id, balance, total_deposited, created_at').eq('is_banned', true).order('created_at', { ascending: false }).limit(200);
      if (error) return response({ error: 'Could not load banned users' }, 500);
      return response({ users: users ?? [] });
    }

    if (resource === 'special-spin-access-users') {
      const { data: rows, error } = await supabase
        .from('special_spin_access')
        .select('profile_id, enabled, eligible_5, eligible_10, eligible_25, eligible_50, granted_at, updated_at, granted_by, profile:profiles!profile_id(id, username, first_name, tg_id, balance, total_deposited, created_at, plan_id)')
        .order('updated_at', { ascending: false })
        .limit(200);
      if (error) return response({ error: 'Could not load special spin access users' }, 500);
      const planIds = [...new Set((rows ?? []).map((row: SpecialAccessRow) => row.profile?.plan_id).filter(Boolean))] as string[];
      const { data: plans } = planIds.length
        ? await supabase.from('investment_plans').select('id, name').in('id', planIds)
        : { data: [] };
      const planMap = Object.fromEntries((plans ?? []).map((plan: PlanRow) => [plan.id, plan.name]));
      return response({
        users: (rows ?? []).map((row: SpecialAccessRow) => ({
          id: row.profile_id,
          enabled: row.enabled,
          eligible_5: row.eligible_5,
          eligible_10: row.eligible_10,
          eligible_25: row.eligible_25,
          eligible_50: row.eligible_50,
          granted_at: row.granted_at,
          updated_at: row.updated_at,
          granted_by: row.granted_by,
          profile: row.profile
            ? {
                ...row.profile,
                plan_name: row.profile.plan_id ? planMap[row.profile.plan_id] ?? null : null,
              }
            : null,
        })),
      });
    }

    if (resource === 'bonus-spin-grants') {
      const [grantsResult, totalGrantedAllTime] = await Promise.all([
        supabase
          .from('bonus_spin_grants')
          .select('id, profile_id, amount, remaining, reason, granted_by, granted_at, is_active, status, claim_deadline, usage_expiry_seconds, claimed_at, expires_at, used_count, profile:profiles!profile_id(id, username, first_name, tg_id, bonus_spins, plan_id)')
          .order('granted_at', { ascending: false })
          .limit(200),
        sumPaginatedBonusSpinGrants(supabase),
      ]);
      const { data: grants, error } = grantsResult;
      if (error) return response({ error: 'Could not load bonus spin grants' }, 500);
      const planIds = [...new Set((grants ?? []).map((row: BonusGrantRow) => row.profile?.plan_id).filter(Boolean))] as string[];
      const { data: plans } = planIds.length
        ? await supabase.from('investment_plans').select('id, name').in('id', planIds)
        : { data: [] };
      const planMap = Object.fromEntries((plans ?? []).map((plan: PlanRow) => [plan.id, plan.name]));
      return response({
        grants: (grants ?? []).map((row: BonusGrantRow) => ({
          ...row,
          profile: row.profile
            ? { ...row.profile, plan_name: row.profile.plan_id ? planMap[row.profile.plan_id] ?? null : null }
            : null,
        })),
        totalGrantedAllTime,
      });
    }

    if (resource === 'bonus-spin-grants-summary') {
      const { data: grants, error } = await supabase
        .from('bonus_spin_grants')
        .select('profile_id, remaining, status, is_active, expires_at, profile:profiles!profile_id(id, username, first_name, tg_id, plan_id)')
        .gt('remaining', 0)
        .eq('is_active', true)
        .limit(1000);
      if (error) return response({ error: 'Could not load bonus spin balances' }, 500);

      const now = Date.now();
      const activeGrants = (grants ?? []).filter((grant: BonusGrantRow) =>
        grant.status !== 'revoked' && grant.status !== 'expired' &&
        (!grant.expires_at || new Date(grant.expires_at as string).getTime() > now),
      );
      const usersById = new Map<string, BonusSpinSummary>();
      for (const grant of activeGrants) {
        if (!grant.profile) continue;
        const existing = usersById.get(grant.profile.id);
        const remaining = Number(grant.remaining ?? 0);
        if (existing) {
          existing.bonus_spins += remaining;
        } else {
          usersById.set(grant.profile.id, {
            id: grant.profile.id,
            username: grant.profile.username,
            first_name: grant.profile.first_name,
            tg_id: grant.profile.tg_id,
            bonus_spins: remaining,
            plan_name: null,
          });
        }
      }

      const users = [...usersById.values()].sort((left, right) => right.bonus_spins - left.bonus_spins).slice(0, 200);
      const planIds = [...new Set(users.map((user) => activeGrants.find((grant) => grant.profile?.id === user.id)?.profile?.plan_id).filter(Boolean))] as string[];
      const { data: plans } = planIds.length
        ? await supabase.from('investment_plans').select('id, name').in('id', planIds)
        : { data: [] };
      const planMap = Object.fromEntries((plans ?? []).map((plan: PlanRow) => [plan.id, plan.name]));
      return response({
        users: users.map((user) => ({
          ...user,
          plan_name: planMap[activeGrants.find((grant) => grant.profile?.id === user.id)?.profile?.plan_id ?? ''] ?? null,
        })),
      });
    }

    if (resource === 'user-detail') {
      const profileId = url.searchParams.get('profileId');
      if (!isUuid(profileId)) return response({ error: 'Valid profile ID required' }, 400);

      const profileResult = await supabase.from('profiles').select('*').eq('id', profileId).maybeSingle();
      if (profileResult.error) {
        console.error('admin-read user-detail profile query failed:', profileResult.error.code ?? 'unknown', profileResult.error.message);
        return response({ error: 'Could not load user profile' }, 500);
      }
      if (!profileResult.data) {
        return response({ error: 'User not found' }, 404);
      }

      const [
        withdrawalsResult,
        depositsResult,
        transactionsResult,
        plansResult,
        spinsResult,
        swapsResult,
        specialAccessResult,
        bonusGrantsResult,
      ] = await Promise.all([
        supabase.from('withdrawal_requests').select('*').eq('profile_id', profileId).order('created_at', { ascending: false }).limit(100),
        supabase.from('deposit_verifications').select('*').eq('profile_id', profileId).order('created_at', { ascending: false }).limit(100),
        supabase.from('transactions').select('*').eq('profile_id', profileId).order('created_at', { ascending: false }).limit(100),
        supabase.from('user_plans').select('*').eq('profile_id', profileId).order('created_at', { ascending: false }).limit(50),
        supabase.from('spin_history').select('*').eq('profile_id', profileId).order('spun_at', { ascending: false }).limit(100),
        supabase.from('swap_transactions').select('*').eq('profile_id', profileId).order('created_at', { ascending: false }).limit(100),
        supabase.rpc('admin_get_special_spin_access', { p_profile_id: profileId }),
        supabase.rpc('admin_list_bonus_spin_grants', { p_profile_id: profileId }),
      ]);

      const warnings: string[] = [];
      const logSubqueryError = (section: string, err: { code?: string; message?: string } | null) => {
        if (!err) return;
        console.error('admin-read user-detail subquery failed:', section, err.code ?? 'unknown', err.message ?? 'unknown');
        warnings.push(section);
      };

      logSubqueryError('withdrawals', withdrawalsResult.error);
      logSubqueryError('deposits', depositsResult.error);
      logSubqueryError('transactions', transactionsResult.error);
      logSubqueryError('plans', plansResult.error);
      logSubqueryError('spins', spinsResult.error);
      logSubqueryError('swaps', swapsResult.error);
      logSubqueryError('special spin access', specialAccessResult.error);
      logSubqueryError('bonus spin grants', bonusGrantsResult.error);

      const planRows = plansResult.error ? [] : (plansResult.data ?? []);
      const planIds = [...new Set([
        profileResult.data.plan_id,
        ...planRows.map((row) => row.plan_id as string | null | undefined),
      ].filter(Boolean))] as string[];
      let planMap: Record<string, string> = {};
      if (planIds.length > 0) {
        const { data: planCatalog, error: planCatalogError } = await supabase
          .from('investment_plans')
          .select('id, name')
          .in('id', planIds);
        if (planCatalogError) {
          logSubqueryError('plan names', planCatalogError);
        } else {
          planMap = Object.fromEntries((planCatalog ?? []).map((plan: PlanRow) => [plan.id, plan.name]));
        }
      }

      const enrichedPlans = planRows.map((row) => ({
        ...row,
        plan: row.plan_id && planMap[row.plan_id as string] ? { name: planMap[row.plan_id as string] } : null,
      }));

      let referrerProfile: { id: string; username: string | null; first_name: string | null; tg_id: number } | null = null;
      if (profileResult.data.referred_by) {
        const { data: relatedProfile, error: relatedProfileError } = await supabase
          .from('profiles')
          .select('id, username, first_name, tg_id')
          .eq('id', profileResult.data.referred_by)
          .maybeSingle();
        if (relatedProfileError) {
          logSubqueryError('referrer profile', relatedProfileError);
        } else {
          referrerProfile = relatedProfile;
        }
      }
      const currentPlanName = profileResult.data.plan_id
        ? planMap[profileResult.data.plan_id as string] ?? null
        : null;

      return response({
        user: { ...profileResult.data, plan_name: currentPlanName, referrer: referrerProfile },
        withdrawals: withdrawalsResult.error ? [] : (withdrawalsResult.data ?? []),
        deposits: depositsResult.error ? [] : (depositsResult.data ?? []),
        transactions: transactionsResult.error ? [] : (transactionsResult.data ?? []),
        plans: enrichedPlans,
        spins: spinsResult.error ? [] : (spinsResult.data ?? []),
        swaps: swapsResult.error ? [] : (swapsResult.data ?? []),
        specialSpinAccess: specialAccessResult.error
          ? { enabled: false, eligible_5: false, eligible_10: false, eligible_25: false, eligible_50: false, exists: false }
          : (specialAccessResult.data ?? { enabled: false, eligible_5: false, eligible_10: false, eligible_25: false, eligible_50: false, exists: false }),
        bonusSpinGrants: bonusGrantsResult.error
          ? { balance: 0, grants: [] }
          : (bonusGrantsResult.data ?? { balance: 0, grants: [] }),
        warnings,
      });
    }

    if (resource === 'user-referrals') {
      const profileId = url.searchParams.get('profileId');
      if (!isUuid(profileId)) return response({ error: 'Valid profile ID required' }, 400);
      const walletRequirement = await getReferralWalletConnectionRequired(supabase);
      let { data: rows, error: rowsError } = await supabase
        .from('referrals')
        .select('id, referred_id, created_at, referred:profiles!referred_id(username, first_name, tg_id, wallet_address, first_wallet_connected_at)')
        .eq('referrer_id', profileId)
        .order('created_at', { ascending: false })
        .limit(5000);
      if (rowsError?.code === '42703') {
        const fallback = await supabase
          .from('referrals')
          .select('id, referred_id, created_at, referred:profiles!referred_id(username, first_name, tg_id, wallet_address)')
          .eq('referrer_id', profileId)
          .order('created_at', { ascending: false })
          .limit(5000);
        rows = (fallback.data ?? []).map((row) => ({
          ...row,
          referred: row.referred
            ? { ...(row.referred as Record<string, unknown>), first_wallet_connected_at: null }
            : null,
        })) as typeof rows;
        rowsError = fallback.error;
      }
      if (rowsError) return response({ error: 'Could not load referral history' }, 500);

      const visibleRows = (rows ?? []).filter((row) => {
        if (!walletRequirement.required) return true;
        const referred = (Array.isArray(row.referred) ? row.referred[0] : row.referred) as {
          wallet_address?: string | null;
          first_wallet_connected_at?: string | null;
        } | null;
        return hasConnectedWalletForReferral(referred);
      });

      const referredIds = visibleRows.map((row) => row.referred_id as string);
      const depositorIds = new Set<string>();
      for (let index = 0; index < referredIds.length; index += 200) {
        const batch = referredIds.slice(index, index + 200);
        const { data: deposits, error: depositsError } = await supabase
          .from('deposit_verifications')
          .select('profile_id')
          .in('profile_id', batch)
          .eq('status', 'confirmed')
          .eq('credited', true)
          .gt('amount', 0);
        if (depositsError) return response({ error: 'Could not load referral deposits' }, 500);
        (deposits ?? []).forEach((deposit) => depositorIds.add(deposit.profile_id as string));
      }

      const referralRows = visibleRows.map((row) => {
        const referred = (Array.isArray(row.referred) ? row.referred[0] : row.referred) as {
          username: string | null;
          first_name: string | null;
          tg_id: number | null;
          wallet_address: string | null;
          first_wallet_connected_at?: string | null;
        } | null;
        const walletConnected = walletRequirement.required
          ? hasConnectedWalletForReferral(referred)
          : Boolean(referred?.wallet_address?.trim());
        const hasConfirmedDeposit = depositorIds.has(row.referred_id as string);
        return {
          id: row.id as string,
          referred_id: row.referred_id as string,
          username: referred?.username ?? null,
          first_name: referred?.first_name ?? null,
          tg_id: referred?.tg_id ?? null,
          wallet_connected: walletConnected,
          has_confirmed_deposit: hasConfirmedDeposit,
          active: walletRequirement.required ? (walletConnected && hasConfirmedDeposit) : hasConfirmedDeposit,
          joined_at: row.created_at as string,
        };
      });
      const activeCount = referralRows.filter((referral) => referral.active).length;
      return response({
        summary: {
          total: referralRows.length,
          active: activeCount,
          inactive: referralRows.length - activeCount,
        },
        referrals: referralRows,
        walletConnectionRequired: walletRequirement.required,
      });
    }

    if (resource === 'tasks') {
      const { data: tasks, error } = await supabase.from('tasks').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true });
      if (error) return response({ error: 'Could not load tasks' }, 500);
      const taskIds = (tasks ?? []).map((task) => task.id);
      const { data: completions, error: completionError } = taskIds.length ? await supabase.from('task_completions').select('task_id').in('task_id', taskIds) : { data: [], error: null };
      if (completionError) return response({ error: 'Could not load task activity' }, 500);
      const counts: Record<string, number> = {};
      (completions ?? []).forEach((completion) => { counts[completion.task_id] = (counts[completion.task_id] ?? 0) + 1; });
      return response({ tasks: (tasks ?? []).map((task) => ({ ...task, completion_count: counts[task.id] ?? 0 })) });
    }

    if (resource === 'spin-prizes') {
      const { data: prizes, error } = await supabase
        .from('spin_prizes')
        .select('*')
        .order('prize_order', { ascending: true });
      if (error) return response({ error: 'Could not load spin prizes' }, 500);
      return response({ prizes: prizes ?? [] });
    }

    if (resource === 'task-completions') {
      const page = Math.min(10000, Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10) || 1));
      const pageSize = 200 as number;
      const offset = (page - 1) * pageSize;
      const { data: completions, error } = await supabase
        .from('task_completions')
        .select('id, profile_id, task_id, completed_at, channel_id, reward, reward_currency, profile:profiles!profile_id(id, username, first_name, tg_id), task:tasks!task_id(title, reward, reward_currency, icon)')
        .order('completed_at', { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (error) return response({ error: 'Could not load task completions' }, 500);
      return response({ completions: completions ?? [], hasMore: (completions ?? []).length === pageSize });
    }

    if (resource === 'deposit-settings') {
      const { data: settings, error: settingsError } = await supabase
        .from('deposit_settings')
        .select('id, ton_receiving_address, updated_at, updated_by')
        .eq('id', 1)
        .maybeSingle();
      if (settingsError) return response({ error: 'Could not load deposit settings' }, 500);
      return response({ depositSettings: settings ?? null });
    }

    if (resource === 'deposit-address-audit-log') {
      const { data: logRows, error: logError } = await supabase
        .from('deposit_address_audit_log')
        .select('id, old_address, new_address, updated_by, changed_at')
        .order('changed_at', { ascending: false })
        .limit(100);
      if (logError) return response({ error: 'Could not load deposit address audit log' }, 500);
      return response({ auditLog: logRows ?? [] });
    }

    if (resource === 'withdrawal-settings') {
      const { data: settings, error: settingsError } = await supabase
        .from('withdrawal_settings')
        .select('id, free_withdrawal_enabled, show_next_plan_upgrade_requirement, task_completion_requirement_enabled, minimum_completed_tasks, task_upgrade_requirement_enabled, minimum_withdrawal_ton, updated_at, updated_by')
        .eq('id', 1)
        .maybeSingle();
      if (settingsError?.code === '42703') {
        const { data: prevFullSettings, error: prevFullError } = await supabase
          .from('withdrawal_settings')
          .select('id, free_withdrawal_enabled, show_next_plan_upgrade_requirement, task_completion_requirement_enabled, minimum_completed_tasks, minimum_withdrawal_ton, updated_at, updated_by')
          .eq('id', 1)
          .maybeSingle();
        if (!prevFullError) {
          return response({
            withdrawalSettings: prevFullSettings
              ? { ...prevFullSettings, task_upgrade_requirement_enabled: false }
              : null,
            taskUpgradeSchemaOutdated: true,
          });
        }
        const { data: midSettings, error: midError } = await supabase
          .from('withdrawal_settings')
          .select('id, free_withdrawal_enabled, show_next_plan_upgrade_requirement, minimum_withdrawal_ton, updated_at, updated_by')
          .eq('id', 1)
          .maybeSingle();
        if (!midError) {
          return response({
            withdrawalSettings: midSettings
              ? {
                  ...midSettings,
                  task_completion_requirement_enabled: false,
                  minimum_completed_tasks: 1,
                  task_upgrade_requirement_enabled: false,
                }
              : null,
            taskCompletionSchemaOutdated: true,
            taskUpgradeSchemaOutdated: true,
          });
        }
        const { data: fallbackSettings, error: fallbackError } = await supabase
          .from('withdrawal_settings')
          .select('id, free_withdrawal_enabled, minimum_withdrawal_ton, updated_at, updated_by')
          .eq('id', 1)
          .maybeSingle();
        if (fallbackError) return response({ error: 'Could not load withdrawal settings' }, 500);
        return response({
          withdrawalSettings: fallbackSettings
            ? {
                ...fallbackSettings,
                show_next_plan_upgrade_requirement: false,
                task_completion_requirement_enabled: false,
                minimum_completed_tasks: 1,
                task_upgrade_requirement_enabled: false,
              }
            : null,
          schemaOutdated: true,
          taskCompletionSchemaOutdated: true,
          taskUpgradeSchemaOutdated: true,
        });
      }
      if (settingsError) return response({ error: 'Could not load withdrawal settings' }, 500);
      return response({ withdrawalSettings: settings ?? null });
    }

    if (resource === 'referral-settings') {
      const { data: settings, error: settingsError } = await supabase
        .from('referral_settings')
        .select('id, wallet_connection_required, updated_at, updated_by')
        .eq('id', 1)
        .maybeSingle();
      if (settingsError?.code === '42P01' || settingsError?.code === '42703') {
        return response({
          referralSettings: {
            id: 1,
            wallet_connection_required: false,
            updated_at: null,
            updated_by: null,
          },
          schemaOutdated: true,
        });
      }
      if (settingsError) return response({ error: 'Could not load referral settings' }, 500);
      return response({
        referralSettings: settings ?? {
          id: 1,
          wallet_connection_required: false,
          updated_at: null,
          updated_by: null,
        },
      });
    }

    if (resource === 'swap-settings') {
      const { data: settings, error: settingsError } = await supabase
        .from('swap_settings')
        .select('id, swaps_enabled, rate_mode, avx_reference_price_usd, mnx_to_ton_rate, ton_to_mnx_rate, fee_type, swap_fee_mnx, swap_fee_ton, fee_percentage, min_swap_amount, max_swap_amount, updated_at, updated_by')
        .eq('id', 1)
        .maybeSingle();
      if (settingsError?.code === '42703') {
        const { data: fallbackSettings, error: fallbackError } = await supabase
          .from('swap_settings')
          .select('id, swaps_enabled, rate_mode, mnx_to_ton_rate, ton_to_mnx_rate, fee_type, swap_fee_mnx, swap_fee_ton, fee_percentage, min_swap_amount, max_swap_amount, updated_at, updated_by')
          .eq('id', 1)
          .maybeSingle();
        if (fallbackError) return response({ error: 'Could not load swap settings' }, 500);
        return response({
          swapSettings: fallbackSettings ? { ...fallbackSettings, avx_reference_price_usd: 1 } : null,
          schemaOutdated: true,
        });
      }
      if (settingsError) return response({ error: 'Could not load swap settings' }, 500);
      return response({ swapSettings: settings ?? null });
    }

    if (resource === 'swap-settings-audit-log') {
      const rawLimit = Number.parseInt(url.searchParams.get('limit') ?? '5', 10);
      const rawOffset = Number.parseInt(url.searchParams.get('offset') ?? '0', 10);
      const limit = Number.isInteger(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 5;
      const offset = Number.isInteger(rawOffset) ? Math.max(0, rawOffset) : 0;
      const { data: logRows, error: logError } = await supabase
        .from('swap_settings_audit_log')
        .select('id, old_settings, new_settings, updated_by, changed_at')
        .order('changed_at', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + limit);
      if (logError) return response({ error: 'Could not load swap settings audit log' }, 500);
      const rows = logRows ?? [];
      return response({
        auditLog: rows.slice(0, limit),
        hasMore: rows.length > limit,
      });
    }

    if (resource === 'transactions') {
      const search = url.searchParams.get('search')?.trim() ?? '';
      const limit = Number.parseInt(url.searchParams.get('limit') ?? '50', 10);
      const offset = Number.parseInt(url.searchParams.get('offset') ?? '0', 10);
      if (!Number.isInteger(limit) || limit < 1 || limit > 200 || !Number.isInteger(offset) || offset < 0) {
        return response({ error: 'Invalid paging' }, 400);
      }

      let orFilters: string[] = [];
      if (search) {
        const matchingProfileIds = await findMatchingProfileIds(supabase, search);
        orFilters = buildTransactionOrFilters(search, matchingProfileIds);
        if (orFilters.length === 0) {
          return response({ transactions: [], total: 0, hasMore: false });
        }
      }

      let query = supabase
        .from('transactions')
        .select('*, profile:profiles!profile_id(id, username, first_name, tg_id)', { count: 'exact' });
      if (orFilters.length > 0) {
        query = query.or(orFilters.join(','));
      }
      const { data, count, error } = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) return response({ error: 'Could not load transactions' }, 500);
      const rows = data ?? [];
      const total = count ?? rows.length;
      return response({
        transactions: rows,
        total,
        hasMore: offset + rows.length < total,
      });
    }

    if (resource === 'spins') {
      const search = url.searchParams.get('search')?.trim() ?? '';
      const limit = Number.parseInt(url.searchParams.get('limit') ?? '50', 10);
      const offset = Number.parseInt(url.searchParams.get('offset') ?? '0', 10);
      if (!Number.isInteger(limit) || limit < 1 || limit > 200 || !Number.isInteger(offset) || offset < 0) {
        return response({ error: 'Invalid paging' }, 400);
      }

      let matchingProfileIds: string[] = [];
      let orFilters: string[] = [];
      if (search) {
        matchingProfileIds = await findMatchingProfileIds(supabase, search);
        orFilters = buildSpinOrFilters(search, matchingProfileIds);
        if (orFilters.length === 0) {
          const allTimeTotals = await sumPaginatedSpinHistoryTotals(supabase).catch((err) => {
            console.error('admin-read spins totals failed:', err);
            return { totalAwarded: 0, totalSpins: 0 };
          });
          return response({
            spins: [],
            total: 0,
            hasMore: false,
            totalAwarded: allTimeTotals.totalAwarded,
            totalSpinsAllTime: allTimeTotals.totalSpins,
          });
        }
      }

      const runSpinPageQuery = async (filters: string[]) => {
        let query = supabase
          .from('spin_history')
          .select('*', { count: 'exact' });
        if (filters.length > 0) {
          query = query.or(filters.join(','));
        }
        return await query
          .order('spun_at', { ascending: false, nullsFirst: false })
          .order('id', { ascending: false })
          .range(offset, offset + limit - 1);
      };

      const totalsPromise = sumPaginatedSpinHistoryTotals(supabase).catch((err) => {
        console.error('admin-read spins totals failed:', err);
        return null;
      });

      let listResult = await runSpinPageQuery(orFilters);
      if (listResult.error?.code === '42703' && orFilters.length > 0) {
        const fallbackFilters = matchingProfileIds.length > 0
          ? [`profile_id.in.(${matchingProfileIds.join(',')})`]
          : [];
        if (isUuid(search)) {
          fallbackFilters.push(`id.eq.${search}`, `profile_id.eq.${search}`);
        }
        listResult = fallbackFilters.length > 0
          ? await runSpinPageQuery(fallbackFilters)
          : { data: [], count: 0, error: null, status: 200, statusText: 'OK' };
      }

      if (listResult.error) {
        console.error('admin-read spins query failed:', listResult.error.code ?? 'unknown', listResult.error.message);
        return response({ error: 'Could not load spin history' }, 500);
      }

      const rawRows = (listResult.data ?? []) as Array<Record<string, unknown>>;
      const [enrichedRows, allTimeTotals] = await Promise.all([
        attachSpinProfiles(supabase, rawRows),
        totalsPromise,
      ]);

      const total = listResult.count ?? enrichedRows.length;
      const fallbackAwarded = calculateAllTimeSpinAwarded(
        rawRows as Array<{ prize_amount?: number | string | null; reward_status?: string | null }>,
      );

      return response({
        spins: enrichedRows,
        total,
        hasMore: offset + enrichedRows.length < total,
        totalAwarded: allTimeTotals ? allTimeTotals.totalAwarded : fallbackAwarded,
        totalSpinsAllTime: allTimeTotals ? allTimeTotals.totalSpins : total,
      });
    }

    if (resource === 'referrals') {
      const walletRequirement = await getReferralWalletConnectionRequired(supabase);
      if (!walletRequirement.required) {
        const { data: rows, error: rowsError } = await supabase
          .from('referrals')
          .select('*, referrer:profiles!referrer_id(id, username, first_name, tg_id), referred:profiles!referred_id(id, username, first_name, tg_id)')
          .order('created_at', { ascending: false })
          .limit(200);
        if (rowsError) return response({ error: 'Could not load referrals' }, 500);
        return response({ referrals: rows ?? [], walletConnectionRequired: false });
      }

      const qualifiedReferrals: Array<Record<string, unknown>> = [];
      let offset = 0;
      let includeFirstWalletCol = true;
      while (qualifiedReferrals.length < 200) {
        const referredFields = includeFirstWalletCol
          ? 'id, username, first_name, tg_id, wallet_address, first_wallet_connected_at'
          : 'id, username, first_name, tg_id, wallet_address';
        const { data: rows, error: rowsError } = await supabase
          .from('referrals')
          .select(`*, referrer:profiles!referrer_id(id, username, first_name, tg_id), referred:profiles!referred_id(${referredFields})`)
          .order('created_at', { ascending: false })
          .range(offset, offset + STATS_PAGE_SIZE - 1);
        if (rowsError?.code === '42703' && includeFirstWalletCol) {
          includeFirstWalletCol = false;
          continue;
        }
        if (rowsError) return response({ error: 'Could not load referrals' }, 500);
        const batch = (rows ?? []) as Array<Record<string, unknown>>;
        for (const row of batch) {
          const referredRaw = row.referred;
          const referred = (Array.isArray(referredRaw) ? referredRaw[0] : referredRaw) as {
            wallet_address?: string | null;
            first_wallet_connected_at?: string | null;
          } | null;
          if (hasConnectedWalletForReferral(referred)) {
            qualifiedReferrals.push(row);
            if (qualifiedReferrals.length >= 200) break;
          }
        }
        if (batch.length < STATS_PAGE_SIZE) break;
        offset += STATS_PAGE_SIZE;
      }
      return response({ referrals: qualifiedReferrals, walletConnectionRequired: true });
    }

    if (status && !ALLOWED_STATUS_FILTERS.has(status)) {
      return response({ error: 'Invalid status filter' }, 400);
    }

    const buildQuery: Record<string, () => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>> = {
      deposits: () => {
        let query = supabase
          .from('deposit_verifications')
          .select('*, profile:profiles!profile_id(id, username, first_name, tg_id)');
        if (status && status !== 'all') query = query.eq('status', status);
        return query.order('created_at', { ascending: false }).limit(100);
      },
      withdrawals: () => {
        let query = supabase
          .from('withdrawal_requests')
          .select('*, profile:profiles!profile_id(id, username, first_name, tg_id, wallet_address)');
        if (status && status !== 'all') query = query.eq('status', status);
        return query.order('created_at', { ascending: false }).limit(100);
      },
      plans: () => supabase.from('investment_plans').select('*').order('sort_order', { ascending: true }),
      'user-plans': () => supabase.from('user_plans').select('*, profile:profiles!profile_id(id, username, first_name, plan_id), plan:investment_plans!plan_id(name)').order('created_at', { ascending: false }).limit(100),
    };

    const runQuery = buildQuery[resource];
    if (!runQuery) return response({ error: 'Unknown resource' }, 400);
    const result = await runQuery();
    if (result.error) return response({ error: 'Could not load admin data' }, 500);
    return response({ [resource]: result.data ?? [] });
  } catch (error) {
    console.error('admin-read error:', error);
    return response({ error: 'Could not load admin data' }, 500);
  }
});
// admin-read v3
