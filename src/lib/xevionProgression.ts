import type { Profile } from '@/lib/supabase';

export type XevionRankId = 'initiate' | 'operator' | 'architect' | 'vanguard' | 'sovereign';

export interface XevionRankTier {
  id: XevionRankId;
  minXp: number;
  maxXp: number | null;
  level: number;
}

export interface XevionMilestone {
  id: 'wallet_linked' | 'first_yield' | 'streak_3' | 'streak_7' | 'rig_evolved' | 'daily_spin';
  unlocked: boolean;
  progressLabel: string;
}

export interface XevionProgressionSnapshot {
  xp: number;
  rank: XevionRankTier;
  nextRank: XevionRankTier | null;
  progressPercent: number;
  xpToNext: number;
  milestones: XevionMilestone[];
  unlockedCount: number;
}

export const XEVION_RANKS: readonly XevionRankTier[] = [
  { id: 'initiate', minXp: 0, maxXp: 499, level: 1 },
  { id: 'operator', minXp: 500, maxXp: 1499, level: 2 },
  { id: 'architect', minXp: 1500, maxXp: 3999, level: 3 },
  { id: 'vanguard', minXp: 4000, maxXp: 9999, level: 4 },
  { id: 'sovereign', minXp: 10000, maxXp: null, level: 5 },
];

/**
 * Computes deterministic, read-only ecosystem progression exclusively from
 * verified server profile fields. Never mutates balances or grants rewards.
 */
export function computeXevionProgression(
  profile: Profile | null | undefined,
  options?: { walletConnected?: boolean; tierIndex?: number },
): XevionProgressionSnapshot {
  if (!profile) {
    return {
      xp: 0,
      rank: XEVION_RANKS[0],
      nextRank: XEVION_RANKS[1],
      progressPercent: 0,
      xpToNext: XEVION_RANKS[1].minXp,
      milestones: [],
      unlockedCount: 0,
    };
  }

  const walletLinked = Boolean(options?.walletConnected || profile.wallet_address || profile.first_wallet_connected_at);
  const totalMined = Math.max(0, Number(profile.total_mined) || 0);
  const streak = Math.max(0, Math.floor(Number(profile.daily_streak) || 0));
  const tierIndex = Math.max(0, options?.tierIndex ?? (profile.plan_id ? 1 : 0));
  const hasPaidDeposit = Boolean(profile.verified_deposit || (profile.total_deposited ?? 0) > 0);
  const hasSpun = Boolean(profile.last_spin_at);

  const xp =
    Math.min(Math.floor(totalMined * 120), 6000) +
    Math.min(streak * 45, 1800) +
    (walletLinked ? 300 : 0) +
    (hasPaidDeposit ? 600 : 0) +
    tierIndex * 450 +
    (hasSpun ? 120 : 0);

  let rank = XEVION_RANKS[0];
  let nextRank: XevionRankTier | null = XEVION_RANKS[1];

  for (let i = 0; i < XEVION_RANKS.length; i++) {
    const tier = XEVION_RANKS[i];
    if (xp >= tier.minXp && (tier.maxXp === null || xp <= tier.maxXp)) {
      rank = tier;
      nextRank = XEVION_RANKS[i + 1] ?? null;
      break;
    }
  }

  const progressPercent = nextRank
    ? Math.min(100, Math.max(0, Math.round(((xp - rank.minXp) / Math.max(1, nextRank.minXp - rank.minXp)) * 100)))
    : 100;
  const xpToNext = nextRank ? Math.max(0, nextRank.minXp - xp) : 0;

  const milestones: XevionMilestone[] = [
    {
      id: 'wallet_linked',
      unlocked: walletLinked,
      progressLabel: walletLinked ? '1/1' : '0/1',
    },
    {
      id: 'first_yield',
      unlocked: totalMined >= 0.01,
      progressLabel: totalMined >= 0.01 ? '1/1' : `${Math.min(99, Math.round((totalMined / 0.01) * 100))}%`,
    },
    {
      id: 'streak_3',
      unlocked: streak >= 3,
      progressLabel: `${Math.min(streak, 3)}/3`,
    },
    {
      id: 'streak_7',
      unlocked: streak >= 7,
      progressLabel: `${Math.min(streak, 7)}/7`,
    },
    {
      id: 'rig_evolved',
      unlocked: hasPaidDeposit || tierIndex >= 1,
      progressLabel: hasPaidDeposit || tierIndex >= 1 ? '1/1' : '0/1',
    },
    {
      id: 'daily_spin',
      unlocked: hasSpun,
      progressLabel: hasSpun ? '1/1' : '0/1',
    },
  ];

  return {
    xp,
    rank,
    nextRank,
    progressPercent,
    xpToNext,
    milestones,
    unlockedCount: milestones.filter((m) => m.unlocked).length,
  };
}

/**
 * Specification reference for the upcoming Backend & Telegram Bot phase.
 * Preserved as documentation only; backend Edge Functions remain untouched in this phase.
 */
export const TELEGRAM_BOT_ONBOARDING_BLUEPRINT = {
  botHandle: '@XevionNetworkBot',
  channelHandle: '@XevionNetwork',
  welcomeSequence: [
    '/start -> Welcome to XEVION NETWORK — Power. Mine. Evolve.',
    'Inline CTA: [Launch Command Center] (WebApp), [Join @XevionNetwork], [Protocol Guide]',
    'First-run Mini App sync: Telegram initData -> Edge verify-auth -> Command Center Telemetry',
  ],
  pendingBackendIntegrations: [
    'Server-authoritative XEVION Dice RPC + roll ledger & daily caps',
    'Persistent XP / Rank & Achievement reward claims via Supabase RPC',
    'Telegram bot copy & webhook migration from AUREVIX to @XevionNetworkBot',
  ],
} as const;
