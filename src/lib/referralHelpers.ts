import type { Referral } from '@/lib/supabase';

export type ReferralWalletRecord = {
  wallet_address?: string | null;
  first_wallet_connected_at?: string | null;
  referred_wallet_address?: string | null;
  referred_first_wallet_connected_at?: string | null;
};

export function hasProfileConnectedWallet(profile: {
  wallet_address?: string | null;
  first_wallet_connected_at?: string | null;
} | null | undefined): boolean {
  if (!profile) return false;
  if (typeof profile.first_wallet_connected_at === 'string' && profile.first_wallet_connected_at.trim() !== '') {
    return true;
  }
  return typeof profile.wallet_address === 'string' && profile.wallet_address.trim() !== '';
}

export function hasReferredConnectedWallet(
  referral: ReferralWalletRecord | null | undefined,
): boolean {
  if (!referral) return false;
  if (
    typeof referral.referred_first_wallet_connected_at === 'string'
    && referral.referred_first_wallet_connected_at.trim() !== ''
  ) {
    return true;
  }
  if (
    typeof referral.first_wallet_connected_at === 'string'
    && referral.first_wallet_connected_at.trim() !== ''
  ) {
    return true;
  }
  const address = referral.referred_wallet_address ?? referral.wallet_address;
  return typeof address === 'string' && address.trim() !== '';
}

export function isReferralCountedForSetting<T extends ReferralWalletRecord>(
  referral: T,
  walletConnectionRequired: boolean,
): boolean {
  if (!walletConnectionRequired) return true;
  return hasReferredConnectedWallet(referral);
}

export function filterVisibleReferrals<T extends ReferralWalletRecord>(
  referrals: readonly T[],
  walletConnectionRequired: boolean,
): T[] {
  if (!walletConnectionRequired) return [...referrals];
  return referrals.filter((referral) => hasReferredConnectedWallet(referral));
}

export function countReferralTaskProgress(
  referrals: readonly Pick<Referral, 'referred_id' | 'referred_has_confirmed_deposit' | 'referred_wallet_address' | 'referred_first_wallet_connected_at'>[],
  walletConnectionRequired: boolean,
): { totalReferrals: number; depositedReferrals: number } {
  const visible = filterVisibleReferrals(referrals, walletConnectionRequired);
  const distinctReferrals = new Set(
    visible.map((item) => item.referred_id).filter(Boolean),
  );
  const qualifiedReferrals = new Set(
    visible
      .filter((item) => item.referred_has_confirmed_deposit)
      .map((item) => item.referred_id)
      .filter(Boolean),
  );
  return {
    totalReferrals: distinctReferrals.size,
    depositedReferrals: qualifiedReferrals.size,
  };
}

export function computeClientReferralStats(
  referrals: readonly Pick<Referral, 'referred_id' | 'referred_has_confirmed_deposit' | 'referred_wallet_address' | 'referred_first_wallet_connected_at'>[],
  walletConnectionRequired: boolean,
): { total_referrals: number; active_referrals: number } {
  const counts = countReferralTaskProgress(referrals, walletConnectionRequired);
  if (!walletConnectionRequired) {
    const activeOff = new Set(
      referrals
        .filter((item) =>
          item.referred_has_confirmed_deposit
          && typeof item.referred_wallet_address === 'string'
          && item.referred_wallet_address.trim() !== '',
        )
        .map((item) => item.referred_id)
        .filter(Boolean),
    );
    return {
      total_referrals: counts.totalReferrals,
      active_referrals: activeOff.size,
    };
  }
  return {
    total_referrals: counts.totalReferrals,
    active_referrals: counts.depositedReferrals,
  };
}
