import type { Task, TaskCompletion } from '@/lib/supabase';

export type TaskProgressSnapshot = {
  hasConfirmedDeposit: boolean;
  hasPaidWithdrawal: boolean;
  completedSwaps: number;
  totalReferrals: number;
  depositedReferrals: number;
};

export type TaskRequirementProgress = {
  kind: 'first_deposit' | 'first_withdrawal' | 'swap_count' | 'referral_count' | 'referral_deposit_count';
  current: number;
  target: number;
  met: boolean;
};

export function isChannelVerificationTask(task: Pick<Task, 'verification_type'>): boolean {
  return task.verification_type === 'channel_join' || task.verification_type === 'channel_join_request';
}

export function getChannelTaskUrl(
  task: Pick<Task, 'action_url' | 'verification_type' | 'verification_channel_username'>,
): string | null {
  const explicitUrl = typeof task.action_url === 'string' ? task.action_url.trim() : '';
  if (explicitUrl) return explicitUrl;
  if (task.verification_type === 'channel_join' && task.verification_channel_username) {
    const cleanUsername = task.verification_channel_username.trim().replace(/^@/, '');
    if (cleanUsername) return `https://t.me/${cleanUsername}`;
  }
  return null;
}

export function getTaskRequirementProgress(
  task: Pick<Task, 'verification_type' | 'verification_requirement'>,
  progress: TaskProgressSnapshot,
): TaskRequirementProgress | null {
  switch (task.verification_type) {
    case 'first_deposit':
      return {
        kind: 'first_deposit',
        current: progress.hasConfirmedDeposit ? 1 : 0,
        target: 1,
        met: progress.hasConfirmedDeposit,
      };
    case 'first_withdrawal':
      return {
        kind: 'first_withdrawal',
        current: progress.hasPaidWithdrawal ? 1 : 0,
        target: 1,
        met: progress.hasPaidWithdrawal,
      };
    case 'swap_count': {
      const target = Math.max(1, Number(task.verification_requirement ?? 1) || 1);
      return {
        kind: 'swap_count',
        current: Math.min(progress.completedSwaps, target),
        target,
        met: progress.completedSwaps >= target,
      };
    }
    case 'referral_count': {
      const target = Math.max(1, Number(task.verification_requirement ?? 1) || 1);
      return {
        kind: 'referral_count',
        current: Math.min(progress.totalReferrals, target),
        target,
        met: progress.totalReferrals >= target,
      };
    }
    case 'referral_deposit_count': {
      const target = Math.max(1, Number(task.verification_requirement ?? 1) || 1);
      return {
        kind: 'referral_deposit_count',
        current: Math.min(progress.depositedReferrals, target),
        target,
        met: progress.depositedReferrals >= target,
      };
    }
    default:
      return null;
  }
}

export function isTaskCompleted(
  task: Pick<Task, 'id' | 'verification_type' | 'verification_channel_id'>,
  completions: Pick<TaskCompletion, 'task_id' | 'channel_id'>[],
): boolean {
  return completions.some(
    (c) =>
      c.task_id === task.id &&
      (task.verification_type !== 'channel_join_request' || c.channel_id === task.verification_channel_id),
  );
}

export function countAvailableTasks(
  tasks: Pick<Task, 'id' | 'verification_type' | 'verification_channel_id'>[],
  completions: Pick<TaskCompletion, 'task_id' | 'channel_id'>[],
): number {
  return tasks.filter((task) => !isTaskCompleted(task, completions)).length;
}

export function isSafeTaskActionUrl(rawUrl: string | null | undefined): boolean {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export type TaskRewardCurrency = 'AVX' | 'TON';

export function getTaskRewardCurrency(currency?: string | null): TaskRewardCurrency {
  return typeof currency === 'string' && currency.trim().toUpperCase() === 'TON' ? 'TON' : 'AVX';
}

export function isTelegramTaskActionUrl(rawUrl: string | null | undefined): boolean {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && (parsed.hostname === 't.me' || parsed.hostname.endsWith('.t.me'));
  } catch {
    return false;
  }
}
