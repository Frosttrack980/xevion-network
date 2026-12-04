import type { Profile } from './supabase';

export const MAX_MINING_ACCRUAL_HOURS = 168;

export type MiningClaimResult = {
  success?: boolean;
  earned?: number;
  rate?: number;
  balance?: number;
  total_mined?: number;
  withdrawable_balance?: number;
  eligible_mnx?: number;
  last_mine_at?: string | null;
  error?: string;
  message?: string;
};

export type WalletMutationResult = {
  success?: boolean;
  wallet_address?: string | null;
  last_mine_at?: string | null;
  balance?: number;
  total_mined?: number;
  withdrawable_balance?: number;
  eligible_mnx?: number;
  error?: string;
  message?: string;
};

export function miningClaimProfilePatch(result: MiningClaimResult): Partial<Profile> {
  const patch: Partial<Profile> = {};
  if (!result.success || result.error) return patch;
  if (typeof result.balance === 'number') patch.balance = result.balance;
  if (typeof result.total_mined === 'number') patch.total_mined = result.total_mined;
  if (typeof result.withdrawable_balance === 'number') patch.withdrawable_balance = result.withdrawable_balance;
  if (typeof result.eligible_mnx === 'number') patch.eligible_mnx = result.eligible_mnx;
  if (typeof result.last_mine_at === 'string' || result.last_mine_at === null) {
    patch.last_mine_at = result.last_mine_at;
  }
  return patch;
}

export function walletMutationProfilePatch(
  result: WalletMutationResult,
  mode: 'connect' | 'disconnect',
  fallbackWalletAddress?: string | null,
  fallbackNowIso?: string,
): Partial<Profile> {
  if (!result.success || result.error) return {};
  const patch: Partial<Profile> = {};

  if (mode === 'disconnect') {
    patch.wallet_address = null;
    patch.last_mine_at = null;
  } else {
    patch.wallet_address = typeof result.wallet_address === 'string'
      ? result.wallet_address
      : (fallbackWalletAddress ?? null);
    patch.last_mine_at = typeof result.last_mine_at === 'string'
      ? result.last_mine_at
      : (fallbackNowIso ?? new Date().toISOString());
  }

  if (typeof result.balance === 'number' && Number.isFinite(result.balance)) patch.balance = result.balance;
  if (typeof result.total_mined === 'number' && Number.isFinite(result.total_mined)) patch.total_mined = result.total_mined;
  if (typeof result.withdrawable_balance === 'number' && Number.isFinite(result.withdrawable_balance)) {
    patch.withdrawable_balance = result.withdrawable_balance;
  }
  if (typeof result.eligible_mnx === 'number' && Number.isFinite(result.eligible_mnx)) {
    patch.eligible_mnx = result.eligible_mnx;
  }
  return patch;
}

export function computeLiveCounterValue(params: {
  serverValue: number;
  ratePerHour: number;
  active: boolean;
  lastMineAt?: string | null;
  nowMs?: number;
}): number {
  const { serverValue, ratePerHour, active, lastMineAt, nowMs = Date.now() } = params;
  if (!active || !lastMineAt || !Number.isFinite(ratePerHour) || ratePerHour <= 0) {
    return serverValue;
  }
  const anchorMs = new Date(lastMineAt).getTime();
  if (!Number.isFinite(anchorMs)) return serverValue;
  const elapsedMs = nowMs - anchorMs;
  if (elapsedMs <= 0) return serverValue;
  const elapsedHours = Math.min(elapsedMs / 3_600_000, MAX_MINING_ACCRUAL_HOURS);
  return serverValue + ratePerHour * elapsedHours;
}

export function miningClaimRate(result: MiningClaimResult | null | undefined): number | null {
  if (!result || !result.success || result.error) return null;
  if (typeof result.rate !== 'number' || !Number.isFinite(result.rate) || result.rate < 0) return null;
  return result.rate;
}
