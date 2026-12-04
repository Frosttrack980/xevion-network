import type { Profile } from './supabase';

export type MiningClaimResult = {
  success?: boolean;
  earned?: number;
  rate?: number;
  balance?: number;
  total_mined?: number;
  withdrawable_balance?: number;
  eligible_mnx?: number;
  last_mine_at?: string;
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
  if (typeof result.last_mine_at === 'string') patch.last_mine_at = result.last_mine_at;
  return patch;
}

export function miningClaimRate(result: MiningClaimResult | null | undefined): number | null {
  if (!result || !result.success || result.error) return null;
  if (typeof result.rate !== 'number' || !Number.isFinite(result.rate) || result.rate < 0) return null;
  return result.rate;
}
