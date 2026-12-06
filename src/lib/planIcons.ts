import {
  Award,
  Coins,
  Compass,
  Cpu,
  Crown,
  Diamond,
  Flame,
  Gem,
  Hexagon,
  Layers,
  Pickaxe,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export const PLAN_ICON_OPTIONS = [
  { id: 'pickaxe', label: 'Pickaxe', Icon: Pickaxe },
  { id: 'rocket', label: 'Rocket', Icon: Rocket },
  { id: 'award', label: 'Award', Icon: Award },
  { id: 'star', label: 'Star', Icon: Star },
  { id: 'crown', label: 'Crown', Icon: Crown },
  { id: 'sparkles', label: 'Sparkles', Icon: Sparkles },
  { id: 'diamond', label: 'Diamond', Icon: Diamond },
  { id: 'gem', label: 'Gem', Icon: Gem },
  { id: 'zap', label: 'Zap', Icon: Zap },
  { id: 'flame', label: 'Flame', Icon: Flame },
  { id: 'shield', label: 'Shield', Icon: Shield },
  { id: 'coins', label: 'Coins', Icon: Coins },
] as const;

export type PlanIconId = (typeof PLAN_ICON_OPTIONS)[number]['id'];

const PLAN_ICON_MAP: Record<string, LucideIcon> = Object.fromEntries(
  PLAN_ICON_OPTIONS.map((option) => [option.id, option.Icon]),
);

const LEGACY_PLAN_ICON_BY_NAME: Record<string, PlanIconId> = {
  'Free Plan': 'pickaxe',
  Starter: 'rocket',
  Bronze: 'award',
  Silver: 'star',
  Gold: 'crown',
  Platinum: 'sparkles',
  Diamond: 'diamond',
  Emerald: 'gem',
  Ruby: 'gem',
  Whale: 'crown',
};

const LEGACY_PLAN_ICON_BY_SORT_ORDER: Record<number, PlanIconId> = {
  0: 'pickaxe',
  1: 'rocket',
  2: 'award',
  3: 'star',
  4: 'crown',
  5: 'sparkles',
  6: 'diamond',
  7: 'gem',
  8: 'gem',
  9: 'crown',
};

const COMPUTE_NODE_ICON_BY_NAME: Record<string, LucideIcon> = {
  'Free Plan': Cpu,
  Starter: Zap,
  Bronze: Shield,
  Silver: Layers,
  Gold: Compass,
  Platinum: Sparkles,
  Diamond: Diamond,
  Emerald: Hexagon,
  Ruby: Flame,
  Whale: Crown,
};

const COMPUTE_NODE_ICON_BY_SORT_ORDER: Record<number, LucideIcon> = {
  0: Cpu,
  1: Zap,
  2: Shield,
  3: Layers,
  4: Compass,
  5: Sparkles,
  6: Diamond,
  7: Hexagon,
  8: Flame,
  9: Crown,
};

const DEFAULT_PLAN_COLORS = {
  text: 'text-xvn-silver',
  bg: 'bg-xvn-silver/10',
  border: 'border-xvn-silver/20',
};

const PLAN_COLORS_BY_NAME: Record<string, { text: string; bg: string; border: string }> = {
  'Free Plan': DEFAULT_PLAN_COLORS,
  Starter: { text: 'text-sky-400', bg: 'bg-sky-400/10', border: 'border-sky-400/30' },
  Bronze: { text: 'text-amber-400', bg: 'bg-amber-400/10', border: 'border-amber-400/30' },
  Silver: { text: 'text-slate-300', bg: 'bg-slate-300/10', border: 'border-slate-300/30' },
  Gold: { text: 'text-amber-300', bg: 'bg-amber-300/10', border: 'border-amber-300/30' },
  Platinum: { text: 'text-xvn-volt', bg: 'bg-xvn-teal/10', border: 'border-xvn-teal/35' },
  Diamond: { text: 'text-xvn-teal', bg: 'bg-xvn-teal/15', border: 'border-xvn-volt/40' },
  Emerald: { text: 'text-emerald-400', bg: 'bg-emerald-400/10', border: 'border-emerald-400/30' },
  Ruby: { text: 'text-rose-400', bg: 'bg-rose-400/10', border: 'border-rose-400/30' },
  Whale: { text: 'text-indigo-400', bg: 'bg-indigo-400/10', border: 'border-indigo-400/30' },
};

export function resolvePlanIconId(
  icon?: string | null,
  planName?: string | null,
  sortOrder?: number | null,
): PlanIconId {
  const normalized = typeof icon === 'string' ? icon.trim() : '';
  if (normalized && normalized in PLAN_ICON_MAP) {
    return normalized as PlanIconId;
  }
  if (planName && planName in LEGACY_PLAN_ICON_BY_NAME) {
    return LEGACY_PLAN_ICON_BY_NAME[planName];
  }
  if (typeof sortOrder === 'number' && Number.isInteger(sortOrder) && sortOrder in LEGACY_PLAN_ICON_BY_SORT_ORDER) {
    return LEGACY_PLAN_ICON_BY_SORT_ORDER[sortOrder];
  }
  return 'pickaxe';
}

export function resolvePlanIcon(
  icon?: string | null,
  planName?: string | null,
  sortOrder?: number | null,
): LucideIcon {
  const id = resolvePlanIconId(icon, planName, sortOrder);
  return PLAN_ICON_MAP[id] ?? Pickaxe;
}

export function resolveComputeNodeIcon(
  icon?: string | null,
  planName?: string | null,
  sortOrder?: number | null,
  resolvedLegacyIcon?: LucideIcon,
): LucideIcon {
  const normalized = typeof icon === 'string' ? icon.trim() : '';
  const defaultLegacyId =
    (planName && planName in LEGACY_PLAN_ICON_BY_NAME ? LEGACY_PLAN_ICON_BY_NAME[planName] : null) ??
    (typeof sortOrder === 'number' && Number.isInteger(sortOrder) && sortOrder in LEGACY_PLAN_ICON_BY_SORT_ORDER
      ? LEGACY_PLAN_ICON_BY_SORT_ORDER[sortOrder]
      : null);

  if (normalized && normalized in PLAN_ICON_MAP && normalized !== defaultLegacyId) {
    return resolvedLegacyIcon ?? PLAN_ICON_MAP[normalized];
  }
  if (planName && planName in COMPUTE_NODE_ICON_BY_NAME) {
    return COMPUTE_NODE_ICON_BY_NAME[planName];
  }
  if (typeof sortOrder === 'number' && Number.isInteger(sortOrder) && sortOrder in COMPUTE_NODE_ICON_BY_SORT_ORDER) {
    return COMPUTE_NODE_ICON_BY_SORT_ORDER[sortOrder];
  }
  return resolvedLegacyIcon ?? resolvePlanIcon(icon, planName, sortOrder);
}

export function getPlanCardColors(planName?: string | null): { text: string; bg: string; border: string } {
  if (planName && planName in PLAN_COLORS_BY_NAME) {
    return PLAN_COLORS_BY_NAME[planName];
  }
  return DEFAULT_PLAN_COLORS;
}

export function hourlyRateToDaily(hourlyRate: number): number {
  if (!Number.isFinite(hourlyRate) || hourlyRate < 0) return 0;
  return Number((hourlyRate * 24).toFixed(6));
}

export function dailyRateToHourly(dailyRate: number): number {
  if (!Number.isFinite(dailyRate) || dailyRate < 0) return 0;
  return Number((dailyRate / 24).toFixed(9));
}
