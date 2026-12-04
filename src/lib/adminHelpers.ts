import type { SpinPrize } from './supabase';

export type OfficialChannelVerificationType = 'channel_join' | 'channel_join_request';

type ChannelTaskCandidate = {
  id: string;
  title?: string | null;
  verification_type?: string | null;
  verification_channel_id?: string | null;
  verification_channel_username?: string | null;
  action_url?: string | null;
};

export function isOfficialChannelVerificationType(value: string | null | undefined): value is OfficialChannelVerificationType {
  return value === 'channel_join' || value === 'channel_join_request';
}

export function selectOfficialChannelTask<T extends ChannelTaskCandidate>(tasks: readonly T[]): T | undefined {
  const channelTasks = tasks.filter((task) => isOfficialChannelVerificationType(task.verification_type));
  if (channelTasks.length === 0) return undefined;
  return (
    channelTasks.find((task) => /official/i.test(task.title ?? ''))
    ?? channelTasks.find((task) => task.verification_type === 'channel_join')
    ?? channelTasks[0]
  );
}

export const ADMIN_TRANSACTION_TYPE_COLORS: Record<string, string> = {
  deposit: 'text-emerald-400',
  withdraw: 'text-red-400',
  mining: 'text-aurevix-sky',
  referral: 'text-blue-400',
  daily: 'text-orange-400',
  spin: 'text-yellow-400',
  task: 'text-pink-400',
  verification: 'text-purple-400',
  swap: 'text-indigo-400',
  plan: 'text-amber-400',
};

export function getAdminTransactionTypeColor(type: string): string {
  return ADMIN_TRANSACTION_TYPE_COLORS[type] || 'text-gray-400';
}

export function getAdminTransactionTypeLabel(type: string): string {
  if (type === 'plan') return 'Mining Plan';
  return type;
}

export type NoticeSeverity = 'success' | 'warning' | 'error';

export function resolveSupportActionFeedback(result: {
  error?: string | null;
  warning?: string | null;
}): { type: NoticeSeverity } {
  if (result.error) return { type: 'error' };
  if (result.warning && result.warning.trim()) return { type: 'warning' };
  return { type: 'success' };
}

export function resolveNotificationActionNoticeType(result: {
  error?: string | null;
  telegramFailureCount?: number;
}): NoticeSeverity {
  if (result.error) return 'error';
  if ((result.telegramFailureCount ?? 0) > 0) return 'warning';
  return 'success';
}

export function partitionSpinPrizes<T extends Pick<SpinPrize, 'is_active'>>(prizes: readonly T[]): {
  activePrizes: T[];
  inactivePrizes: T[];
} {
  const activePrizes: T[] = [];
  const inactivePrizes: T[] = [];
  for (const prize of prizes) {
    if (prize.is_active === false) {
      inactivePrizes.push(prize);
    } else {
      activePrizes.push(prize);
    }
  }
  return { activePrizes, inactivePrizes };
}

export function computeActiveSpinProbabilitySummary<T extends Pick<SpinPrize, 'id' | 'is_active' | 'probability'>>(
  prizes: readonly T[],
  edits: Readonly<Record<string, number>> = {},
): {
  activeTotal: number;
  isValid: boolean;
  activeCount: number;
  inactiveCount: number;
} {
  const { activePrizes, inactivePrizes } = partitionSpinPrizes(prizes);
  const rawTotal = activePrizes.reduce((sum, prize) => {
    const edited = edits[prize.id];
    const value = edited !== undefined ? edited : Number(prize.probability);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);
  const activeTotal = Math.round(rawTotal * 100) / 100;
  return {
    activeTotal,
    isValid: activePrizes.length > 0 && activeTotal === 100,
    activeCount: activePrizes.length,
    inactiveCount: inactivePrizes.length,
  };
}

export type AdminUserPlanStatus = {
  isCurrentActive: boolean;
  label: 'Active' | 'Upgraded' | 'Inactive';
};

export function resolveUserPlanStatus(params: {
  isActive: boolean | null | undefined;
  planId: string;
  currentProfilePlanId?: string | null;
}): AdminUserPlanStatus {
  const hasCurrentProfilePlan = Boolean(params.currentProfilePlanId);
  const matchesCurrentProfilePlan = !hasCurrentProfilePlan || params.planId === params.currentProfilePlanId;
  const isCurrentActive = Boolean(params.isActive) && matchesCurrentProfilePlan;
  if (isCurrentActive) {
    return { isCurrentActive: true, label: 'Active' };
  }
  if (hasCurrentProfilePlan && params.planId !== params.currentProfilePlanId) {
    return { isCurrentActive: false, label: 'Upgraded' };
  }
  return { isCurrentActive: false, label: 'Inactive' };
}
