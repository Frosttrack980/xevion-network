import type { InvestmentPlan } from './supabase';

export function sortPlansByHierarchy(plans: readonly InvestmentPlan[]): InvestmentPlan[] {
  return plans
    .filter((plan) => plan.is_active !== false)
    .slice()
    .sort((a, b) => {
      const orderDiff = (a.sort_order ?? 0) - (b.sort_order ?? 0);
      if (orderDiff !== 0) return orderDiff;
      const priceDiff = a.price - b.price;
      if (priceDiff !== 0) return priceDiff;
      return a.mining_rate - b.mining_rate;
    });
}

export function resolveNextUpgradePlan(
  plans: readonly InvestmentPlan[],
  currentPlanId: string | null | undefined,
  fallbackCurrentPlan?: InvestmentPlan | null,
): { currentPlan: InvestmentPlan | null; nextPlan: InvestmentPlan | null } {
  const ordered = sortPlansByHierarchy(plans);
  if (ordered.length === 0) {
    return { currentPlan: null, nextPlan: null };
  }

  let currentPlan: InvestmentPlan | null = null;
  if (currentPlanId) {
    currentPlan =
      ordered.find((plan) => plan.id === currentPlanId)
      ?? (fallbackCurrentPlan && fallbackCurrentPlan.id === currentPlanId ? fallbackCurrentPlan : null);

    // If user has an assigned plan_id that could not be resolved yet, do not guess a lower tier.
    if (!currentPlan) {
      return { currentPlan: null, nextPlan: null };
    }
  } else {
    currentPlan = ordered.find((plan) => plan.price <= 0) ?? null;
  }

  const currentPrice = currentPlan ? currentPlan.price : 0;
  const currentIndex = currentPlan ? ordered.findIndex((plan) => plan.id === currentPlan.id) : -1;

  const candidates = currentIndex >= 0 ? ordered.slice(currentIndex + 1) : ordered;
  const nextPlan = candidates.find((plan) => plan.price > currentPrice) ?? null;

  return { currentPlan, nextPlan };
}

export function formatPlanPrice(price: number): string {
  if (!Number.isFinite(price)) return '0';
  return Number.isInteger(price) ? price.toLocaleString('en-US') : String(Number(price.toFixed(4)));
}

export type PrimaryWithdrawalWarning =
  | 'minimum_withdrawal'
  | 'deposit_required'
  | 'next_plan_upgrade'
  | 'task_completion_required'
  | 'task_upgrade_required';

export function countEligibleTaskProgressClient(params: {
  tasks: readonly {
    id: string;
    is_active?: boolean | null;
    verification_type?: string | null;
    verification_channel_id?: string | null;
  }[];
  completions: readonly {
    task_id?: string | null;
    channel_id?: string | null;
  }[];
  hasPaidWithdrawal: boolean;
}): { totalEligibleTasks: number; completedEligibleTasks: number } {
  let totalEligibleTasks = 0;
  let completedEligibleTasks = 0;

  for (const task of params.tasks) {
    if (task.is_active === false) continue;

    const isCompleted = params.completions.some(
      (completion) =>
        completion.task_id === task.id
        && (
          task.verification_type !== 'channel_join_request'
          || (completion.channel_id ?? null) === (task.verification_channel_id ?? null)
        ),
    );

    if (task.verification_type === 'first_withdrawal' && !params.hasPaidWithdrawal && !isCompleted) {
      continue;
    }

    totalEligibleTasks += 1;
    if (isCompleted) {
      completedEligibleTasks += 1;
    }
  }

  return { totalEligibleTasks, completedEligibleTasks };
}

export function formatTaskRequirementMessage(
  descOne: string,
  descPlural: string,
  requiredTasks: number,
  completedTasks: number,
): string {
  const safeRequired = Math.max(1, Math.floor(Number.isFinite(requiredTasks) ? requiredTasks : 1));
  const safeCompleted = Math.max(0, Math.floor(Number.isFinite(completedTasks) ? completedTasks : 0));
  const template = safeRequired === 1 ? descOne : descPlural;
  return template
    .replace(/\{required\}/g, String(safeRequired))
    .replace(/\{completed\}/g, String(safeCompleted));
}

export function resolvePrimaryWithdrawalWarning(params: {
  amount: number;
  minWithdrawal: number | null;
  freeWithdrawalEnabled: boolean;
  freeWithdrawalOverride?: boolean | null;
  verifiedDeposit: boolean;
  totalDeposited: number;
  showNextPlanUpgradeRequirement: boolean;
  hasNextPlan: boolean;
  taskCompletionRequirementEnabled?: boolean;
  minimumCompletedTasks?: number;
  completedTasksCount?: number;
  taskUpgradeRequirementEnabled?: boolean;
  completedEligibleTasksCount?: number;
  totalEligibleTasksCount?: number;
}): PrimaryWithdrawalWarning | null {
  if (
    params.minWithdrawal !== null
    && Number.isFinite(params.minWithdrawal)
    && params.amount < params.minWithdrawal
  ) {
    return 'minimum_withdrawal';
  }

  const effectiveFreeWithdrawal = params.freeWithdrawalOverride ?? params.freeWithdrawalEnabled;
  const depositRequirementUnmet =
    !effectiveFreeWithdrawal && (!params.verifiedDeposit || params.totalDeposited <= 0);

  if (depositRequirementUnmet) {
    return 'deposit_required';
  }

  const requiredTasks = Math.max(1, Math.floor(params.minimumCompletedTasks ?? 1));
  const completedTasks = Math.max(0, Math.floor(params.completedTasksCount ?? 0));
  if (params.taskCompletionRequirementEnabled && completedTasks < requiredTasks) {
    return 'task_completion_required';
  }

  const totalEligible = Math.max(0, Math.floor(params.totalEligibleTasksCount ?? 0));
  const completedEligible = Math.max(
    0,
    Math.floor(params.completedEligibleTasksCount ?? params.completedTasksCount ?? 0),
  );
  if (
    params.taskUpgradeRequirementEnabled
    && totalEligible > 0
    && completedEligible < totalEligible
  ) {
    return 'task_upgrade_required';
  }

  if (params.showNextPlanUpgradeRequirement && params.hasNextPlan) {
    return 'next_plan_upgrade';
  }

  return null;
}
