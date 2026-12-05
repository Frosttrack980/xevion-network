import { useCallback, useState, useEffect } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { usePlanRefreshSignal } from '@/hooks/usePlanRefreshSignal';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import {
  submitWithdrawal,
  fetchWithdrawalRequests,
  fetchWithdrawalMinimum,
  fetchWithdrawalDisplaySettings,
  fetchInvestmentPlansResult,
  fetchInvestmentPlanById,
  fetchTasksResult,
  fetchTaskCompletionsResult,
  type WithdrawalErrorCode,
} from '@/lib/api';
import { haptic } from '@/lib/telegram';
import { formatBalance, getLocaleTag, isValidTonAddress, toUserFriendlyAddress } from '@/lib/format';
import { copyText } from '@/lib/clipboard';
import { getPlanName } from '@/lib/planNames';
import {
  resolveNextUpgradePlan,
  formatPlanPrice,
  resolvePrimaryWithdrawalWarning,
  countEligibleTaskProgressClient,
  formatTaskRequirementMessage,
} from '@/lib/planUpgradeHelpers';
import type { InvestmentPlan, Task, TaskCompletion, WithdrawalRequest } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { resolveWalletErrorMessage } from '@/lib/walletHelpers';
import { translateApiError } from '@/lib/localizeDynamic';
import {
  ArrowLeft, Wallet, Check, Copy, AlertCircle,
  Clock, XCircle, Loader2,
} from 'lucide-react';


function statusBadge(status: WithdrawalRequest['status'], t: ReturnType<typeof useLanguage>['t']) {
  switch (status) {
    case 'approved': return <span className="flex items-center gap-1 text-[10px] text-aurevix-sky font-bold"><Check size={10} /> {t.approved}</span>;
    case 'paid': return <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-bold"><Check size={10} /> {t.paid}</span>;
    case 'rejected': return <span className="flex items-center gap-1 text-[10px] text-red-400 font-bold"><XCircle size={10} /> {t.rejected}</span>;
    default: return <span className="flex items-center gap-1 text-[10px] text-amber-400 font-bold"><Clock size={10} /> {t.pending}</span>;
  }
}

function withdrawalErrorText(code: WithdrawalErrorCode, t: ReturnType<typeof useLanguage>['t']): string {
  switch (code) {
    case 'AMOUNT_INVALID': return t.wd_err_amount_invalid;
    case 'MINIMUM_WITHDRAWAL': return t.min_withdrawal_unavailable;
    case 'WALLET_REQUIRED': return t.enter_ton_address;
    case 'WALLET_INVALID': return t.invalid_ton_address;
    case 'WALLET_MISMATCH': return t.wd_err_wallet_mismatch;
    case 'DAILY_LIMIT': return t.wd_err_daily_limit;
    case 'EXCEEDS_WITHDRAWABLE': return t.exceeds_withdrawable;
    case 'FREE_MEMBER_BLOCKED': return t.deposit_required_withdraw;
    case 'NEXT_PLAN_UPGRADE_REQUIRED': return t.next_plan_upgrade_title;
    case 'TASK_COMPLETION_REQUIRED': return t.task_completion_required_title;
    case 'TASK_UPGRADE_REQUIRED': return t.task_completion_required_title;
    case 'TELEGRAM_REQUIRED': return t.wd_err_telegram;
    case 'IDENTITY_UNVERIFIED': return t.wd_err_identity;
    case 'SERVICE_UNAVAILABLE': return t.wd_err_unavailable;
    case 'WITHDRAWAL_UNCONFIRMED': return t.wd_err_unconfirmed;
    case 'WITHDRAWAL_FAILED': return t.wd_err_failed;
  }
}

export function WithdrawScreen({ onBack, focusRequestId, isActive = true }: { onBack: () => void; focusRequestId?: string; isActive?: boolean }) {
  const { profile, refresh } = useProfile();
  const { connected, walletAddress, rawAddress, connect, walletError } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();

  // Withdrawal state
  const [amount, setAmount] = useState('');
  const [wallet, setWallet] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [withdrawalInitiated, setWithdrawalInitiated] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<WithdrawalRequest[]>([]);
  const [walletCopied, setWalletCopied] = useState(false);
  const [copiedHistoryField, setCopiedHistoryField] = useState<string | null>(null);
  const [minWithdrawal, setMinWithdrawal] = useState<number | null | undefined>(undefined);
  const [freeWithdrawalEnabled, setFreeWithdrawalEnabled] = useState(false);
  const [showNextPlanUpgrade, setShowNextPlanUpgrade] = useState(false);
  const [taskCompletionEnabled, setTaskCompletionEnabled] = useState(false);
  const [minCompletedTasks, setMinCompletedTasks] = useState(1);
  const [completedTasksCount, setCompletedTasksCount] = useState(0);
  const [taskUpgradeEnabled, setTaskUpgradeEnabled] = useState(false);
  const [activeTasksList, setActiveTasksList] = useState<Task[]>([]);
  const [taskCompletionsList, setTaskCompletionsList] = useState<TaskCompletion[]>([]);
  const [tasksLoaded, setTasksLoaded] = useState(false);
  const [completionsLoaded, setCompletionsLoaded] = useState(false);
  const [plans, setPlans] = useState<InvestmentPlan[]>([]);
  const [fallbackCurrentPlan, setFallbackCurrentPlan] = useState<InvestmentPlan | null>(null);
  const [blockedByDeposit, setBlockedByDeposit] = useState(false);
  const [blockedUpgradeInfo, setBlockedUpgradeInfo] = useState<{
    currentPlanName: string | null;
    nextPlanName: string;
    nextPlanPrice: number;
  } | null>(null);
  const [blockedTaskInfo, setBlockedTaskInfo] = useState<{
    completedTasks: number;
    requiredTasks: number;
  } | null>(null);
  const [blockedTaskUpgradeInfo, setBlockedTaskUpgradeInfo] = useState<{
    completedTasks: number;
    requiredTasks: number;
    totalEligibleTasks: number | null;
  } | null>(null);
  const [historyError, setHistoryError] = useState(false);

  const tonBalance = profile?.ton_balance ?? 0;
  const eligibleTon = profile?.eligible_ton ?? 0;
  const loadMinimum = useCallback(async () => {
    const [displaySettings, rpcMinimum] = await Promise.all([
      fetchWithdrawalDisplaySettings(true),
      fetchWithdrawalMinimum(),
    ]);
    const minimum = displaySettings?.minimum_withdrawal_ton ?? rpcMinimum ?? null;
    const isFreeWithdrawalEnabled = Boolean(displaySettings?.free_withdrawal_enabled);
    const requireUpgrade = Boolean(displaySettings?.show_next_plan_upgrade_requirement);
    const requireTaskCompletion = Boolean(displaySettings?.task_completion_requirement_enabled);
    const requiredTasks = Math.max(1, Math.floor(Number(displaySettings?.minimum_completed_tasks ?? 1) || 1));
    const requireTaskUpgrade = Boolean(displaySettings?.task_upgrade_requirement_enabled);
    setMinWithdrawal(minimum);
    setFreeWithdrawalEnabled(isFreeWithdrawalEnabled);
    setShowNextPlanUpgrade(requireUpgrade);
    setTaskCompletionEnabled(requireTaskCompletion);
    setMinCompletedTasks(requiredTasks);
    setTaskUpgradeEnabled(requireTaskUpgrade);
    if (!requireUpgrade) {
      setBlockedUpgradeInfo(null);
    }
    if (!requireTaskCompletion) {
      setBlockedTaskInfo(null);
    }
    if (!requireTaskUpgrade) {
      setBlockedTaskUpgradeInfo(null);
    }
    if (!requireUpgrade && !requireTaskCompletion && !requireTaskUpgrade) {
      setBlockedByDeposit(false);
    } else if (isFreeWithdrawalEnabled && profile?.free_withdrawal_override !== false) {
      setBlockedByDeposit(false);
    }
    return {
      minimum,
      freeWithdrawalEnabled: isFreeWithdrawalEnabled,
      showNextPlanUpgrade: requireUpgrade,
      taskCompletionEnabled: requireTaskCompletion,
      minCompletedTasks: requiredTasks,
      taskUpgradeEnabled: requireTaskUpgrade,
    };
  }, [profile?.free_withdrawal_override]);

  const loadPlanHierarchy = useCallback(async () => {
    const result = await fetchInvestmentPlansResult(true);
    if (!result.error) {
      setPlans(result.data);
      let resolvedFallback: InvestmentPlan | null = null;
      if (profile?.plan_id && !result.data.some((plan) => plan.id === profile.plan_id)) {
        const currentResult = await fetchInvestmentPlanById(profile.plan_id, true);
        resolvedFallback = currentResult.data;
      }
      setFallbackCurrentPlan(resolvedFallback);
      const { nextPlan: resolvedNext } = resolveNextUpgradePlan(result.data, profile?.plan_id, resolvedFallback);
      if (!resolvedNext) {
        setBlockedUpgradeInfo(null);
      }
      return { plans: result.data, fallbackCurrentPlan: resolvedFallback };
    }
    return null;
  }, [profile?.plan_id]);

  const profileId = profile?.id;
  const profileTgId = profile?.tg_id;

  const loadTaskProgress = useCallback(async (bypassTasksCache = false): Promise<{
    completedTasksCount: number | null;
    tasks: Task[] | null;
    completions: TaskCompletion[] | null;
  }> => {
    if (!profileId || profileTgId === undefined) {
      return { completedTasksCount: null, tasks: null, completions: null };
    }
    const [tasksRes, completionsRes] = await Promise.all([
      fetchTasksResult(bypassTasksCache),
      fetchTaskCompletionsResult(profileId, profileTgId),
    ]);

    let nextDistinctCount: number | null = null;
    let nextCompletions: TaskCompletion[] | null = null;
    if (!completionsRes.error) {
      nextCompletions = completionsRes.data;
      nextDistinctCount = new Set(
        completionsRes.data.map((row) => row.task_id).filter(Boolean),
      ).size;
      setTaskCompletionsList(completionsRes.data);
      setCompletedTasksCount(nextDistinctCount);
      setCompletionsLoaded(true);
    }

    let nextTasks: Task[] | null = null;
    if (!tasksRes.error) {
      nextTasks = tasksRes.data;
      setActiveTasksList(tasksRes.data);
      setTasksLoaded(true);
    }

    return {
      completedTasksCount: nextDistinctCount,
      tasks: nextTasks,
      completions: nextCompletions,
    };
  }, [profileId, profileTgId]);

  // Load withdrawal requests and settings
  useEffect(() => {
    if (!isActive) {
      setWithdrawalInitiated(false);
      setConfirming(false);
      setBlockedByDeposit(false);
      setBlockedUpgradeInfo(null);
      setBlockedTaskInfo(null);
      setBlockedTaskUpgradeInfo(null);
      return;
    }
    if (!profileId || profileTgId === undefined) return;
    let active = true;
    let lastResumeAt = 0;
    void refresh();
    void loadMinimum();
    void loadPlanHierarchy();
    void loadTaskProgress();
    const loadRequests = async () => {
      const data = await fetchWithdrawalRequests(profileId, profileTgId);
      if (!active) return;
      if (data) {
        setRequests(data);
        setHistoryError(false);
      } else {
        setHistoryError(true);
      }
    };
    void loadRequests();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadRequests();
        void loadMinimum();
        void loadTaskProgress();
      }
    }, 8000);
    const refreshOnResume = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastResumeAt < 1500) return;
      lastResumeAt = now;
      void refresh();
      void loadRequests();
      void loadMinimum();
      void loadPlanHierarchy();
      void loadTaskProgress(true);
    };
    document.addEventListener('visibilitychange', refreshOnResume);
    window.addEventListener('focus', refreshOnResume);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshOnResume);
      window.removeEventListener('focus', refreshOnResume);
    };
  }, [profileId, profileTgId, isActive, refresh, loadMinimum, loadPlanHierarchy, loadTaskProgress]);

  usePlanRefreshSignal(Boolean(isActive && profileId), () => {
    void loadPlanHierarchy();
  });

  useEffect(() => {
    if (focusRequestId && requests.length > 0) {
      setTimeout(() => {
        document.getElementById(`withdrawal-${focusRequestId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    }
  }, [focusRequestId, requests]);

  const handleCopyWallet = async () => {
    if (!walletAddress) return;
    const copied = await copyText(walletAddress);
    if (!copied) return;
    haptic('success');
    play('tap');
    setWalletCopied(true);
    setTimeout(() => setWalletCopied(false), 2000);
  };

  const handleCopyHistoryField = async (field: string, value: string) => {
    const copied = await copyText(value);
    if (!copied) return;
    haptic('success');
    play('tap');
    setCopiedHistoryField(field);
    setTimeout(() => setCopiedHistoryField(null), 2000);
  };

  // Withdrawal handlers
  const amountNum = parseFloat(amount) || 0;
  const withdrawableLimit = Math.floor((Math.min(tonBalance, eligibleTon) + Number.EPSILON) * 10000) / 10000;

  const handleSubmit = async () => {
    if (!profile) return;
    setWithdrawalInitiated(true);
    setBlockedByDeposit(false);
    setBlockedUpgradeInfo(null);
    setBlockedTaskInfo(null);
    setBlockedTaskUpgradeInfo(null);
    setError(null);

    if (!connected || !rawAddress) {
      haptic('error');
      play('error');
      setError(t.connect_ton_wallet);
      return;
    }
    if (!wallet.trim()) {
      haptic('error');
      play('error');
      setError(t.enter_ton_address);
      return;
    }
    if (!isValidTonAddress(wallet.trim())) {
      haptic('error');
      play('error');
      setError(t.invalid_ton_address);
      return;
    }
    const enteredWallet = wallet.trim().toLowerCase();
    const connectedWalletForms = [
      rawAddress.toLowerCase(),
      toUserFriendlyAddress(rawAddress, true).toLowerCase(),
      toUserFriendlyAddress(rawAddress, false).toLowerCase(),
    ];
    if (!connectedWalletForms.includes(enteredWallet)) {
      haptic('error');
      play('error');
      setError(t.wd_err_wallet_mismatch);
      return;
    }
    const [
      {
        minimum,
        freeWithdrawalEnabled: freshFreeWithdrawalEnabled,
        showNextPlanUpgrade: freshShowNextPlanUpgrade,
        taskCompletionEnabled: freshTaskCompletionEnabled,
        minCompletedTasks: freshMinCompletedTasks,
        taskUpgradeEnabled: freshTaskUpgradeEnabled,
      },
      freshHierarchy,
      freshTaskProgress,
    ] = await Promise.all([
      loadMinimum(),
      loadPlanHierarchy(),
      loadTaskProgress(true),
    ]);
    if (minimum === null) {
      haptic('error');
      play('error');
      setError(t.min_withdrawal_unavailable);
      return;
    }
    if (amountNum < minimum) {
      haptic('error');
      play('error');
      setBlockedByDeposit(false);
      setBlockedUpgradeInfo(null);
      setBlockedTaskInfo(null);
      setBlockedTaskUpgradeInfo(null);
      setError(t.min_withdrawal.replace('{amount}', String(minimum)));
      return;
    }
    if (amountNum > withdrawableLimit) {
      haptic('error');
      play('error');
      setBlockedByDeposit(false);
      setBlockedUpgradeInfo(null);
      setBlockedTaskInfo(null);
      setBlockedTaskUpgradeInfo(null);
      setError(t.exceeds_withdrawable);
      return;
    }

    const hierarchyPlans = freshHierarchy?.plans ?? plans;
    const hierarchyFallback = freshHierarchy ? freshHierarchy.fallbackCurrentPlan : fallbackCurrentPlan;
    const { currentPlan: freshCurrentPlan, nextPlan: freshNextPlan } = resolveNextUpgradePlan(
      hierarchyPlans,
      profile.plan_id,
      hierarchyFallback,
    );
    const effectiveTaskCompletedCount = freshTaskProgress.completedTasksCount ?? completedTasksCount;
    const effectiveTasks = freshTaskProgress.tasks ?? (tasksLoaded ? activeTasksList : null);
    const effectiveCompletions = freshTaskProgress.completions ?? (completionsLoaded ? taskCompletionsList : null);
    const freshEligibleProgress = effectiveTasks && effectiveCompletions
      ? countEligibleTaskProgressClient({
          tasks: effectiveTasks,
          completions: effectiveCompletions,
          hasPaidWithdrawal: requests.some((r) => r.status === 'paid'),
        })
      : { totalEligibleTasks: 0, completedEligibleTasks: 0 };

    const primaryWarningKind = resolvePrimaryWithdrawalWarning({
      amount: amountNum,
      minWithdrawal: minimum,
      freeWithdrawalEnabled: freshFreeWithdrawalEnabled,
      freeWithdrawalOverride: profile.free_withdrawal_override ?? null,
      verifiedDeposit: profile.verified_deposit,
      totalDeposited: profile.total_deposited ?? 0,
      showNextPlanUpgradeRequirement: freshShowNextPlanUpgrade,
      hasNextPlan: Boolean(freshNextPlan),
      taskCompletionRequirementEnabled: freshTaskCompletionEnabled,
      minimumCompletedTasks: freshMinCompletedTasks,
      completedTasksCount: effectiveTaskCompletedCount,
      taskUpgradeRequirementEnabled: freshTaskUpgradeEnabled,
      completedEligibleTasksCount: freshEligibleProgress.completedEligibleTasks,
      totalEligibleTasksCount: freshEligibleProgress.totalEligibleTasks,
    });

    if ((freshShowNextPlanUpgrade || freshTaskCompletionEnabled || freshTaskUpgradeEnabled) && primaryWarningKind === 'deposit_required') {
      haptic('error');
      play('error');
      setError(null);
      setConfirming(false);
      setBlockedByDeposit(true);
      setBlockedUpgradeInfo(null);
      setBlockedTaskInfo(null);
      setBlockedTaskUpgradeInfo(null);
      return;
    }

    if (freshTaskCompletionEnabled && primaryWarningKind === 'task_completion_required') {
      haptic('error');
      play('error');
      setError(null);
      setConfirming(false);
      setBlockedByDeposit(false);
      setBlockedUpgradeInfo(null);
      setBlockedTaskUpgradeInfo(null);
      setBlockedTaskInfo({
        completedTasks: effectiveTaskCompletedCount,
        requiredTasks: freshMinCompletedTasks,
      });
      return;
    }

    if (freshTaskUpgradeEnabled && primaryWarningKind === 'task_upgrade_required') {
      haptic('error');
      play('error');
      setError(null);
      setConfirming(false);
      setBlockedByDeposit(false);
      setBlockedUpgradeInfo(null);
      setBlockedTaskInfo(null);
      setBlockedTaskUpgradeInfo({
        completedTasks: freshEligibleProgress.completedEligibleTasks,
        requiredTasks: freshEligibleProgress.completedEligibleTasks + 1,
        totalEligibleTasks: freshEligibleProgress.totalEligibleTasks,
      });
      return;
    }

    if (freshShowNextPlanUpgrade && primaryWarningKind === 'next_plan_upgrade' && freshNextPlan) {
      haptic('error');
      play('error');
      setError(null);
      setConfirming(false);
      setBlockedByDeposit(false);
      setBlockedTaskInfo(null);
      setBlockedTaskUpgradeInfo(null);
      setBlockedUpgradeInfo({
        currentPlanName: freshCurrentPlan?.name ?? null,
        nextPlanName: freshNextPlan.name,
        nextPlanPrice: freshNextPlan.price,
      });
      return;
    }

    setBlockedByDeposit(false);
    setBlockedUpgradeInfo(null);
    setBlockedTaskInfo(null);
    setBlockedTaskUpgradeInfo(null);
    setError(null);
    setConfirming(true);
  };

  const handleConfirm = async () => {
    if (!profile || !rawAddress || !wallet.trim()) return;

    setSubmitting(true);
    setError(null);

    const result = await submitWithdrawal(profile.id, amountNum, rawAddress, profile.tg_id);

    if (result.error) {
      haptic('error');
      play('error');
      if (result.error === 'FREE_MEMBER_BLOCKED') {
        setWithdrawalInitiated(true);
        setBlockedByDeposit(true);
        setBlockedUpgradeInfo(null);
        setBlockedTaskInfo(null);
        setBlockedTaskUpgradeInfo(null);
        if (result.nextPlanUpgradeRequired) {
          setShowNextPlanUpgrade(true);
        }
        if (result.taskCompletionRequired) {
          setTaskCompletionEnabled(true);
        }
        if (result.taskUpgradeRequired) {
          setTaskUpgradeEnabled(true);
        }
        setError(t.deposit_required_withdraw);
        void loadMinimum();
        void loadPlanHierarchy();
        void loadTaskProgress(true);
      } else if (result.error === 'NEXT_PLAN_UPGRADE_REQUIRED') {
        const depositUnmet =
          Boolean(result.depositRequired)
          || (!((profile.free_withdrawal_override ?? freeWithdrawalEnabled))
            && (!profile.verified_deposit || (profile.total_deposited ?? 0) <= 0));
        setShowNextPlanUpgrade(true);
        setWithdrawalInitiated(true);
        setBlockedTaskInfo(null);
        setBlockedTaskUpgradeInfo(null);
        if (result.taskUpgradeRequired) {
          setTaskUpgradeEnabled(true);
        }
        if (depositUnmet) {
          setBlockedByDeposit(true);
          setBlockedUpgradeInfo(null);
          setError(t.deposit_required_withdraw);
        } else {
          setBlockedByDeposit(false);
          if (result.nextPlanName && typeof result.nextPlanPrice === 'number') {
            setBlockedUpgradeInfo({
              currentPlanName: result.currentPlanName ?? null,
              nextPlanName: result.nextPlanName,
              nextPlanPrice: result.nextPlanPrice,
            });
            setError(null);
          } else {
            setBlockedUpgradeInfo(null);
            setError(t.next_plan_upgrade_title);
          }
        }
        void loadMinimum();
        void loadPlanHierarchy();
        void loadTaskProgress(true);
      } else if (result.error === 'TASK_COMPLETION_REQUIRED') {
        const depositUnmet =
          Boolean(result.depositRequired)
          || (!((profile.free_withdrawal_override ?? freeWithdrawalEnabled))
            && (!profile.verified_deposit || (profile.total_deposited ?? 0) <= 0));
        setTaskCompletionEnabled(true);
        setWithdrawalInitiated(true);
        setBlockedUpgradeInfo(null);
        setBlockedTaskUpgradeInfo(null);
        if (result.taskUpgradeRequired) {
          setTaskUpgradeEnabled(true);
        }
        if (depositUnmet) {
          setBlockedByDeposit(true);
          setBlockedTaskInfo(null);
          setError(t.deposit_required_withdraw);
        } else {
          setBlockedByDeposit(false);
          const requiredTasks = Math.max(1, Number(result.requiredTasks ?? minCompletedTasks) || 1);
          const completedTasks = Math.max(0, Number(result.completedTasks ?? completedTasksCount) || 0);
          setMinCompletedTasks(requiredTasks);
          setCompletedTasksCount(completedTasks);
          setBlockedTaskInfo({
            completedTasks,
            requiredTasks,
          });
          setError(null);
        }
        void loadMinimum();
        void loadTaskProgress(true);
      } else if (result.error === 'TASK_UPGRADE_REQUIRED') {
        const depositUnmet =
          Boolean(result.depositRequired)
          || (!((profile.free_withdrawal_override ?? freeWithdrawalEnabled))
            && (!profile.verified_deposit || (profile.total_deposited ?? 0) <= 0));
        setTaskUpgradeEnabled(true);
        setWithdrawalInitiated(true);
        setBlockedUpgradeInfo(null);
        setBlockedTaskInfo(null);
        if (depositUnmet) {
          setBlockedByDeposit(true);
          setBlockedTaskUpgradeInfo(null);
          setError(t.deposit_required_withdraw);
        } else {
          setBlockedByDeposit(false);
          const completedTasks = Math.max(0, Number(result.completedTasks ?? 0) || 0);
          const requiredTasks = Math.max(1, Number(result.requiredTasks ?? (completedTasks + 1)) || 1);
          const totalEligibleTasks = typeof result.totalEligibleTasks === 'number' ? result.totalEligibleTasks : null;
          setBlockedTaskUpgradeInfo({
            completedTasks,
            requiredTasks,
            totalEligibleTasks,
          });
          setError(null);
        }
        void loadMinimum();
        void loadTaskProgress(true);
      } else if (result.error === 'MINIMUM_WITHDRAWAL' && result.min) {
        setMinWithdrawal(Number(result.min));
        setBlockedByDeposit(false);
        setBlockedUpgradeInfo(null);
        setBlockedTaskInfo(null);
        setBlockedTaskUpgradeInfo(null);
        setError(t.min_withdrawal.replace('{amount}', String(result.min)));
      } else {
        setBlockedByDeposit(false);
        setBlockedUpgradeInfo(null);
        setBlockedTaskInfo(null);
        setBlockedTaskUpgradeInfo(null);
        setError(withdrawalErrorText(result.error, t));
      }
      setConfirming(false);
    } else {
      haptic('success');
      play('success');
      setSuccess(true);
      setWithdrawalInitiated(false);
      setBlockedByDeposit(false);
      setBlockedUpgradeInfo(null);
      setBlockedTaskInfo(null);
      setBlockedTaskUpgradeInfo(null);
      await refresh();
      const data = await fetchWithdrawalRequests(profile.id, profile.tg_id);
      if (data) {
        setRequests(data);
        setHistoryError(false);
      } else {
        setHistoryError(true);
      }
    }
    setSubmitting(false);
  };


  if (!profile) return null;

  const { currentPlan, nextPlan } = resolveNextUpgradePlan(plans, profile.plan_id, fallbackCurrentPlan);
  const upgradeNoticeDetails = blockedUpgradeInfo
    ? blockedUpgradeInfo
    : nextPlan
      ? {
          currentPlanName: currentPlan?.name ?? null,
          nextPlanName: nextPlan.name,
          nextPlanPrice: nextPlan.price,
        }
      : null;
  const effectiveCompletedTasks = blockedTaskInfo ? blockedTaskInfo.completedTasks : completedTasksCount;
  const effectiveRequiredTasks = blockedTaskInfo ? blockedTaskInfo.requiredTasks : minCompletedTasks;
  const liveEligibleProgress = tasksLoaded && completionsLoaded
    ? countEligibleTaskProgressClient({
        tasks: activeTasksList,
        completions: taskCompletionsList,
        hasPaidWithdrawal: requests.some((r) => r.status === 'paid'),
      })
    : { totalEligibleTasks: 0, completedEligibleTasks: 0 };
  const effectiveUpgradeCompletedTasks = blockedTaskUpgradeInfo
    ? blockedTaskUpgradeInfo.completedTasks
    : liveEligibleProgress.completedEligibleTasks;
  const effectiveUpgradeRequiredTasks = blockedTaskUpgradeInfo
    ? blockedTaskUpgradeInfo.requiredTasks
    : liveEligibleProgress.completedEligibleTasks + 1;
  const effectiveUpgradeTotalEligibleTasks = blockedTaskUpgradeInfo
    ? (blockedTaskUpgradeInfo.totalEligibleTasks ?? Math.max(liveEligibleProgress.totalEligibleTasks, effectiveUpgradeRequiredTasks))
    : liveEligibleProgress.totalEligibleTasks;

  const hasInitiatedWithdrawal = Boolean(
    confirming || withdrawalInitiated || blockedByDeposit || blockedUpgradeInfo || blockedTaskInfo || blockedTaskUpgradeInfo,
  );
  const primaryWarning = hasInitiatedWithdrawal && !success && !error
    ? resolvePrimaryWithdrawalWarning({
        amount: amountNum,
        minWithdrawal: minWithdrawal ?? null,
        freeWithdrawalEnabled,
        freeWithdrawalOverride: profile.free_withdrawal_override ?? null,
        verifiedDeposit: profile.verified_deposit,
        totalDeposited: profile.total_deposited ?? 0,
        showNextPlanUpgradeRequirement: showNextPlanUpgrade,
        hasNextPlan: Boolean(upgradeNoticeDetails),
        taskCompletionRequirementEnabled: taskCompletionEnabled,
        minimumCompletedTasks: effectiveRequiredTasks,
        completedTasksCount: effectiveCompletedTasks,
        taskUpgradeRequirementEnabled: taskUpgradeEnabled,
        completedEligibleTasksCount: effectiveUpgradeCompletedTasks,
        totalEligibleTasksCount: effectiveUpgradeTotalEligibleTasks,
      })
    : null;

  const showMinimumWarning = primaryWarning === 'minimum_withdrawal' && minWithdrawal !== null && minWithdrawal !== undefined;
  const showDepositWarning = primaryWarning === 'deposit_required' && (showNextPlanUpgrade || taskCompletionEnabled || taskUpgradeEnabled || blockedByDeposit);
  const showNextPlanUpgradeNotice = Boolean(
    primaryWarning === 'next_plan_upgrade'
    && showNextPlanUpgrade
    && upgradeNoticeDetails,
  );
  const showTaskCompletionNotice = Boolean(
    primaryWarning === 'task_completion_required'
    && (taskCompletionEnabled || blockedTaskInfo),
  );
  const showTaskUpgradeNotice = Boolean(
    primaryWarning === 'task_upgrade_required'
    && (taskUpgradeEnabled || blockedTaskUpgradeInfo),
  );
  const hasBlockingWarning = Boolean(
    error || showMinimumWarning || showDepositWarning || showNextPlanUpgradeNotice || showTaskCompletionNotice || showTaskUpgradeNotice,
  );

  const activeWarning = error ? (
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
      <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
      <p className="text-sm">{error}</p>
    </div>
  ) : showMinimumWarning ? (
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
      <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
      <p className="text-sm">{t.min_withdrawal.replace('{amount}', String(minWithdrawal))}</p>
    </div>
  ) : showDepositWarning ? (
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
      <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
      <p className="text-sm">{t.deposit_required_withdraw}</p>
    </div>
  ) : showTaskCompletionNotice ? (
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
      <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
      <div className="min-w-0">
        <p className="text-sm font-semibold">{t.task_completion_required_title}</p>
        <p className="text-sm mt-0.5">
          {formatTaskRequirementMessage(
            t.task_completion_required_desc_one,
            t.task_completion_required_desc,
            effectiveRequiredTasks,
            effectiveCompletedTasks,
          )}
        </p>
      </div>
    </div>
  ) : showTaskUpgradeNotice ? (
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
      <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
      <div className="min-w-0">
        <p className="text-sm font-semibold">{t.task_completion_required_title}</p>
        <p className="text-sm mt-0.5">
          {formatTaskRequirementMessage(
            t.task_upgrade_required_desc_one,
            t.task_upgrade_required_desc,
            effectiveUpgradeRequiredTasks,
            effectiveUpgradeCompletedTasks,
          )}
        </p>
      </div>
    </div>
  ) : showNextPlanUpgradeNotice && upgradeNoticeDetails ? (
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
      <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
      <div className="min-w-0">
        <p className="text-sm font-semibold">{t.next_plan_upgrade_title}</p>
        <p className="text-sm mt-0.5">
          {(upgradeNoticeDetails.currentPlanName ? t.next_plan_upgrade_desc : t.next_plan_upgrade_desc_no_current)
            .replace(/\{currentPlan\}/g, upgradeNoticeDetails.currentPlanName ? getPlanName(upgradeNoticeDetails.currentPlanName, lang) : '')
            .replace(/\{nextPlan\}/g, getPlanName(upgradeNoticeDetails.nextPlanName, lang))
            .replace(/\{price\}/g, formatPlanPrice(upgradeNoticeDetails.nextPlanPrice))}
        </p>
      </div>
    </div>
  ) : null;

  // === Success screens ===
  if (success) {
    return (
      <PageShell centered>
        <div className="glass-card-cyan rounded-3xl p-8 text-center max-w-sm w-full animate-bounce-in">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mx-auto mb-4">
            <Check size={32} className="text-emerald-400" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{t.withdrawal_requested}</h2>
          <p className="text-sm text-gray-400 mb-6">
            {t.withdrawal_requested_desc.replace('{amount}', formatBalance(amountNum))}
          </p>
          <button
            onClick={() => { setSuccess(false); setWithdrawalInitiated(false); setBlockedByDeposit(false); setBlockedUpgradeInfo(null); setBlockedTaskInfo(null); setBlockedTaskUpgradeInfo(null); setAmount(''); onBack(); }}
            className="w-full py-3 rounded-xl btn-aurevix-primary font-bold btn-press"
          >
            {t.done}
          </button>
        </div>
      </PageShell>
    );
  }

  // === Confirm withdrawal ===
  if (confirming) {
    return (
      <PageShell>
        <div className="flex items-center gap-3 mb-6">
          <button onClick={() => { setConfirming(false); setWithdrawalInitiated(false); setBlockedByDeposit(false); setBlockedUpgradeInfo(null); setBlockedTaskInfo(null); setBlockedTaskUpgradeInfo(null); }} className="p-2 rounded-xl glass-card btn-press">
            <ArrowLeft size={20} className="text-aurevix-sky" />
          </button>
          <h1 className="text-2xl font-bold gradient-text">{t.confirm_withdrawal}</h1>
        </div>

        <div className="glass-card rounded-3xl p-5 mb-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-gray-500 shrink-0">{t.amount}</span>
            <span className="text-base font-bold text-white text-right tabular-nums">{formatBalance(amountNum)} TON</span>
          </div>
          <div className="flex items-start justify-between gap-4">
            <span className="text-sm text-gray-500 shrink-0">{t.address}</span>
            <span className="max-w-[65%] break-all text-right text-xs font-mono text-white">{toUserFriendlyAddress(wallet.trim(), false)}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-gray-500 shrink-0">{t.network}</span>
            <span className="text-base font-semibold text-aurevix-sky text-right">TON</span>
          </div>
        </div>

        {activeWarning}

        <button
          onClick={handleConfirm}
          disabled={submitting || hasBlockingWarning}
          className="w-full py-4 rounded-2xl font-bold text-base btn-press btn-aurevix-primary disabled:opacity-50"
        >
          {submitting ? (
            <span className="flex items-center justify-center gap-2"><Loader2 size={18} className="animate-spin" /> {t.processing_dots}</span>
          ) : t.confirm_withdrawal}
        </button>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <div className="flex items-center gap-3 mb-6">
        <button onClick={() => { setWithdrawalInitiated(false); setBlockedByDeposit(false); setBlockedUpgradeInfo(null); setBlockedTaskInfo(null); setBlockedTaskUpgradeInfo(null); onBack(); }} className="p-2 rounded-xl glass-card btn-press">
          <ArrowLeft size={20} className="text-aurevix-sky" />
        </button>
        <h1 className="text-2xl font-bold gradient-text">{t.withdraw_title}</h1>
      </div>

      {/* Balance Card */}
      <div className="glass-card-cyan mb-4 rounded-2xl p-4">
        <p className="text-[11px] text-gray-500">{t.ton_balance}</p>
        <p className="numeric-display balance-value text-xl sm:text-2xl font-bold text-aurevix-sky glow-aurevix break-words">{formatBalance(tonBalance)} TON</p>
        <p className="mt-1 text-[11px] text-gray-500">{t.only_ton_withdrawable}</p>
      </div>

      {/* Wallet connection */}
      {!connected ? (
        <button
          onClick={() => { haptic('medium'); connect(); }}
          className="w-full py-3 rounded-xl mb-4 btn-aurevix-primary font-semibold text-sm btn-press flex items-center justify-center gap-2"
        >
          <Wallet size={16} className="shrink-0" /> {t.connect_ton_wallet}
        </button>
      ) : (
        <div className="glass-card rounded-xl p-3 mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <p className="text-xs text-gray-300">{t.wallet_connected_label}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyWallet()}
            className="flex items-center gap-1.5 text-[10px] text-aurevix-sky font-mono btn-press shrink-0"
            title={walletCopied ? t.copied : t.copy}
          >
            <span>{walletAddress?.slice(0, 8)}...{walletAddress?.slice(-6)}</span>
            {walletCopied ? <Check size={13} /> : <Copy size={13} />}
          </button>
        </div>
      )}

      {walletError && (
        <div className="flex items-center gap-2 mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
          <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
          <p className="text-xs text-red-400 min-w-0 break-words">{translateApiError(resolveWalletErrorMessage(walletError, t.wallet_in_use), t)}</p>
        </div>
      )}

      {/* Amount input */}
      <h2 className="text-sm font-semibold text-gray-300 mb-2">{t.amount}</h2>
      <div className="glass-card rounded-2xl p-4 mb-2">
        <div className="flex items-center gap-3">
          <input
            type="number"
            inputMode="decimal"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
              setBlockedByDeposit(false);
              setBlockedUpgradeInfo(null);
              setBlockedTaskInfo(null);
              setBlockedTaskUpgradeInfo(null);
              setWithdrawalInitiated(false);
            }}
            placeholder={t.enter_amount}
            className="min-w-0 flex-1 bg-transparent text-2xl font-bold text-white outline-none placeholder:text-gray-600"
          />
          <span className="shrink-0 pl-1 text-sm font-bold text-aurevix-sky">TON</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <span className={`text-[11px] min-w-0 ${minWithdrawal === null ? 'text-red-400' : 'text-gray-600'}`}>
          {minWithdrawal === undefined
            ? t.loading_dots
            : minWithdrawal === null
              ? t.min_withdrawal_unavailable
              : t.min_withdrawal.replace('{amount}', String(minWithdrawal))}
        </span>
        <button
          onClick={() => {
            haptic('light');
            setAmount(formatBalance(withdrawableLimit));
            setError(null);
            setBlockedByDeposit(false);
            setBlockedUpgradeInfo(null);
            setBlockedTaskInfo(null);
            setBlockedTaskUpgradeInfo(null);
            setWithdrawalInitiated(false);
          }}
          className="text-xs font-semibold text-aurevix-sky hover:text-aurevix-electric shrink-0"
        >
          {t.withdraw_max.replace('{amount}', formatBalance(withdrawableLimit))}
        </button>
      </div>

      {/* Wallet address */}
      <h2 className="text-sm font-semibold text-gray-300 mb-2">{t.ton_wallet_address}</h2>
      <div className="glass-card rounded-2xl p-4 mb-4">
        <input
          type="text"
          value={wallet}
          onChange={(e) => {
            setWallet(e.target.value);
            setError(null);
            setBlockedByDeposit(false);
            setBlockedUpgradeInfo(null);
            setBlockedTaskInfo(null);
            setBlockedTaskUpgradeInfo(null);
            setWithdrawalInitiated(false);
          }}
          placeholder={t.your_wallet}
          className="w-full bg-transparent text-sm text-white outline-none placeholder:text-gray-600 font-mono"
        />
      </div>

      {/* Summary */}
      {amountNum > 0 && (
        <div className="glass-card rounded-xl p-3 mb-4 space-y-1.5">
          <div className="flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.amount}</span><span className="text-white text-right tabular-nums">{formatBalance(amountNum)} TON</span></div>
          <div className="flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.processing}</span><span className="text-amber-400 text-right">{t.manual_24h}</span></div>
          <div className="flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.network}</span><span className="text-white text-right">TON</span></div>
        </div>
      )}

      {activeWarning}

      <button
        onClick={handleSubmit}
        disabled={submitting || minWithdrawal === undefined || minWithdrawal === null || !amount || !wallet.trim() || !connected || !rawAddress}
        className="w-full py-4 rounded-2xl font-bold text-base btn-press btn-aurevix-primary disabled:opacity-50"
      >
        {submitting ? (
          <span className="flex items-center justify-center gap-2"><Loader2 size={18} className="animate-spin" /> {t.processing_dots}</span>
        ) : t.request_withdrawal}
      </button>

      <p className="text-[11px] text-gray-600 text-center mt-3">
        {t.withdrawals_manual_note}
      </p>

      {/* ===== WITHDRAWAL HISTORY ===== */}
      <div className="mt-6">
        <p className="text-sm font-semibold text-gray-300 mb-2">{t.withdrawal_history}</p>
        {historyError ? (
          <div className="glass-card rounded-xl p-4 text-center">
            <p className="text-xs text-red-400">{t.wd_err_history}</p>
          </div>
        ) : requests.length === 0 ? (
          <div className="glass-card rounded-xl p-4 text-center">
            <p className="text-xs text-gray-500">{t.withdrawal_no_history}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {requests.map((req) => (
              <div key={req.id} id={`withdrawal-${req.id}`} className={`glass-card rounded-xl p-3 transition-all ${focusRequestId === req.id ? 'ring-2 ring-aurevix-electric/50 border-aurevix-electric/40' : ''}`}>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="numeric-display text-xs font-bold text-white min-w-0 truncate">{formatBalance(req.amount)} TON</p>
                  <div className="shrink-0">{statusBadge(req.status, t)}</div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] text-gray-500 font-mono min-w-0 truncate">{(() => { const a = toUserFriendlyAddress(req.wallet_address, false); return a.slice(0, 10) + '...' + a.slice(-6); })()}</p>
                  <p className="text-[10px] text-gray-600 shrink-0">{new Date(req.created_at).toLocaleDateString(getLocaleTag(lang))}</p>
                </div>
                {req.admin_note && (
                  <p className="text-[10px] text-gray-400 mt-1 italic">{req.admin_note}</p>
                )}
                <div className="mt-2 space-y-1.5 border-t border-white/5 pt-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyHistoryField(`${req.id}-address`, toUserFriendlyAddress(req.wallet_address, false))}
                    className="flex w-full items-center justify-between gap-2 text-left text-[10px] text-gray-400 font-mono btn-press"
                    title={t.address}
                  >
                    <span className="min-w-0 truncate">{t.address}: {(() => { const a = toUserFriendlyAddress(req.wallet_address, false); return a.slice(0, 10) + '...' + a.slice(-6); })()}</span>
                    {copiedHistoryField === `${req.id}-address` ? <Check size={13} className="shrink-0 text-emerald-400" /> : <Copy size={13} className="shrink-0 text-aurevix-sky" />}
                  </button>
                  {req.status === 'paid' && req.tx_hash && (
                    <button
                      type="button"
                      onClick={() => void handleCopyHistoryField(`${req.id}-tx`, req.tx_hash as string)}
                      className="flex w-full items-center justify-between gap-2 text-left text-[10px] text-aurevix-sky font-mono btn-press"
                      title="TX"
                    >
                      <span className="min-w-0 truncate">TX: {req.tx_hash.slice(0, 16)}...{req.tx_hash.slice(-8)}</span>
                      {copiedHistoryField === `${req.id}-tx` ? <Check size={13} className="shrink-0 text-emerald-400" /> : <Copy size={13} className="shrink-0" />}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PageShell>
  );
}
