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
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';
import { resolveWalletErrorMessage } from '@/lib/walletHelpers';
import { translateApiError } from '@/lib/localizeDynamic';
import { TonMark } from '@/components/xevion/AssetMark';
import { XevionLoader } from '@/components/xevion/XevionLoader';
import { AnimatedCheck, KineticBurst } from '@/components/xevion/KineticBurst';
import {
  Wallet, Check, Copy, AlertCircle,
  Clock, XCircle, ShieldCheck,
} from 'lucide-react';

function statusBadge(status: WithdrawalRequest['status'], t: ReturnType<typeof useLanguage>['t']) {
  switch (status) {
    case 'approved': return <span className="flex items-center gap-1 font-mono text-[10px] text-xvn-volt font-bold"><Check size={10} /> {t.approved}</span>;
    case 'paid': return <span className="flex items-center gap-1 font-mono text-[10px] text-emerald-400 font-bold"><Check size={10} /> {t.paid}</span>;
    case 'rejected': return <span className="flex items-center gap-1 font-mono text-[10px] text-red-400 font-bold"><XCircle size={10} /> {t.rejected}</span>;
    default: return <span className="flex items-center gap-1 font-mono text-[10px] text-amber-400 font-bold"><Clock size={10} /> {t.pending}</span>;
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
  const copy = getXevionCopy(lang);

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

  const resetClearanceFlags = () => {
    setError(null);
    setBlockedByDeposit(false);
    setBlockedUpgradeInfo(null);
    setBlockedTaskInfo(null);
    setBlockedTaskUpgradeInfo(null);
    setWithdrawalInitiated(false);
  };

  const amountNum = parseFloat(amount) || 0;
  const withdrawableLimit = Math.floor((Math.min(tonBalance, eligibleTon) + Number.EPSILON) * 10000) / 10000;
  const eligibleRatioPct = tonBalance > 0
    ? Math.min(100, Math.round((withdrawableLimit / tonBalance) * 100))
    : 0;

  const handleUseConnectedWallet = () => {
    const friendly = rawAddress ? toUserFriendlyAddress(rawAddress, false) : walletAddress;
    if (!friendly) return;
    haptic('light');
    play('tap');
    setWallet(friendly);
    resetClearanceFlags();
  };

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
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3 xvn-shake">
      <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
      <p className="text-sm">{error}</p>
    </div>
  ) : showMinimumWarning ? (
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3 xvn-shake">
      <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
      <p className="text-sm">{t.min_withdrawal.replace('{amount}', String(minWithdrawal))}</p>
    </div>
  ) : showDepositWarning ? (
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3 xvn-shake">
      <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
      <p className="text-sm">{t.deposit_required_withdraw}</p>
    </div>
  ) : showTaskCompletionNotice ? (
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3 xvn-shake">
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
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3 xvn-shake">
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
    <div className="flex items-start gap-2 mb-3 text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3 xvn-shake">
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

  if (success) {
    return (
      <PageShell centered>
        <div className="xvn-desk-panel rounded-2xl p-8 text-center max-w-sm w-full xvn-pop-in relative overflow-hidden">
          <div className="relative w-16 h-16 mx-auto mb-4 flex items-center justify-center">
            <KineticBurst active tone="emerald" size={140} />
            <div className="relative z-10 w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center xvn-pop-in">
              <AnimatedCheck size={28} className="text-emerald-400" />
            </div>
          </div>
          <h2 className="font-display text-xl font-bold text-white mb-2">{t.withdrawal_requested}</h2>
          <p className="text-sm text-gray-400 mb-6">
            {t.withdrawal_requested_desc.replace('{amount}', formatBalance(amountNum))}
          </p>
          <button
            type="button"
            onClick={() => { setSuccess(false); resetClearanceFlags(); setAmount(''); onBack(); }}
            className="w-full min-h-[46px] py-3 rounded-xl btn-xvn-primary font-bold btn-press"
          >
            {t.done}
          </button>
        </div>
      </PageShell>
    );
  }

  if (confirming) {
    return (
      <PageShell>
        <ScreenHeader
          kicker={copy.vault_title}
          title={t.confirm_withdrawal}
          onBack={() => { setConfirming(false); setWithdrawalInitiated(false); setBlockedByDeposit(false); setBlockedUpgradeInfo(null); setBlockedTaskInfo(null); setBlockedTaskUpgradeInfo(null); }}
        />

        <div className="max-w-lg mx-auto space-y-5 xvn-reveal">
          <div className="xvn-desk-panel rounded-2xl overflow-hidden xvn-divide-hairline">
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <span className="text-sm text-gray-500 shrink-0">{t.amount}</span>
              <span className="font-mono text-base font-bold text-white text-right tabular-nums">{formatBalance(amountNum)} TON</span>
            </div>
            <div className="px-5 py-4 flex items-start justify-between gap-4">
              <span className="text-sm text-gray-500 shrink-0">{t.address}</span>
              <span className="max-w-[65%] break-all text-right text-xs font-mono text-white">{toUserFriendlyAddress(wallet.trim(), false)}</span>
            </div>
            <div className="px-5 py-4 flex items-center justify-between gap-3">
              <span className="text-sm text-gray-500 shrink-0">{t.network}</span>
              <span className="font-mono text-base font-semibold text-xvn-volt text-right">TON</span>
            </div>
          </div>

          {activeWarning}

          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || hasBlockingWarning}
            className="w-full min-h-[50px] py-3.5 rounded-xl font-bold text-base btn-press btn-xvn-primary"
          >
            {submitting ? (
              <span className="flex items-center justify-center gap-2"><XevionLoader size="xs" tone="on-accent" /> {t.processing_dots}</span>
            ) : t.confirm_withdrawal}
          </button>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <ScreenHeader
        kicker={copy.vault_title}
        title={copy.vault_transfer}
        subtitle={t.withdraw_title}
        onBack={() => { setWithdrawalInitiated(false); setBlockedByDeposit(false); setBlockedUpgradeInfo(null); setBlockedTaskInfo(null); setBlockedTaskUpgradeInfo(null); onBack(); }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Clearance Telemetry & Transfer Form */}
        <div className="lg:col-span-7 min-w-0 space-y-5 xvn-reveal xvn-stagger-1">
          {/* Liquidity & Clearance Overview */}
          <div className="xvn-desk-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <TonMark size={16} />
                  <p className="xvn-kicker-label">{t.ton_balance}</p>
                </div>
                <p className="font-display numeric-display balance-value text-2xl sm:text-3xl font-extrabold text-xvn-volt">
                  {formatBalance(tonBalance)} TON
                </p>
              </div>
              <div className="pl-4 border-l xvn-hairline-border text-right shrink-0">
                <p className="xvn-kicker-label">{copy.wd_withdrawable_cap}</p>
                <p className="font-mono text-base sm:text-lg font-bold text-emerald-400 tabular-nums mt-0.5">
                  {formatBalance(withdrawableLimit)} TON
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t xvn-hairline-border">
              <div className="flex items-center justify-between text-[11px] text-gray-400">
                <span>{copy.wd_eligibility_title}</span>
                <span className="font-mono font-bold text-xvn-volt tabular-nums">{eligibleRatioPct}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-[var(--xvn-surface-inset)] overflow-hidden">
                <div
                  className={`h-full rounded-full bg-xvn-teal transition-all duration-500 ${isActive && eligibleRatioPct > 0 ? 'xvn-sweep-bar' : ''}`}
                  style={{ width: `${eligibleRatioPct}%` }}
                />
              </div>
              <p className="text-[11px] text-gray-500">{t.only_ton_withdrawable}</p>
            </div>
          </div>

          {!connected ? (
            <button
              type="button"
              onClick={() => { haptic('medium'); connect(); }}
              className="w-full min-h-[48px] py-3 rounded-xl btn-xvn-primary font-semibold text-sm btn-press flex items-center justify-center gap-2"
            >
              <Wallet size={16} className="shrink-0" /> {t.connect_ton_wallet}
            </button>
          ) : (
            <div className="xvn-desk-panel rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Wallet size={14} className="text-emerald-400 shrink-0" />
                <p className="text-xs text-gray-300">{t.wallet_connected_label}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyWallet()}
                className="flex items-center gap-1.5 min-h-[36px] text-[11px] text-xvn-volt font-mono btn-press shrink-0"
                title={walletCopied ? t.copied : t.copy}
              >
                <span>{walletAddress?.slice(0, 8)}...{walletAddress?.slice(-6)}</span>
                {walletCopied ? <Check size={13} /> : <Copy size={13} />}
              </button>
            </div>
          )}

          {walletError && (
            <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl xvn-shake">
              <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
              <p className="text-xs text-red-400 min-w-0 break-words">{translateApiError(resolveWalletErrorMessage(walletError, t.wallet_in_use), t)}</p>
            </div>
          )}

          {/* Transfer Order Desk */}
          <div className="xvn-desk-panel rounded-2xl p-5 space-y-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h2 className="xvn-kicker-label">{t.amount}</h2>
                <button
                  type="button"
                  onClick={() => {
                    haptic('light');
                    setAmount(formatBalance(withdrawableLimit));
                    resetClearanceFlags();
                  }}
                  className="min-h-[44px] px-2 -my-2 -mr-2 inline-flex items-center rounded-md font-mono text-xs font-semibold text-xvn-volt hover:bg-xvn-teal/10 hover:text-xvn-teal"
                >
                  {t.withdraw_max.replace('{amount}', formatBalance(withdrawableLimit))}
                </button>
              </div>
              <div className="xvn-desk-inset rounded-lg px-4 py-2 flex items-center gap-3">
                <TonMark size={20} />
                <input
                  type="number"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    resetClearanceFlags();
                  }}
                  placeholder={t.enter_amount}
                  className="min-h-[44px] py-1 min-w-0 flex-1 bg-transparent font-display text-2xl sm:text-3xl font-extrabold text-white outline-none placeholder:text-gray-600 tabular-nums"
                />
                <span className="shrink-0 font-mono text-sm font-bold text-xvn-volt">TON</span>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {[
                  { label: '25%', frac: 0.25 },
                  { label: '50%', frac: 0.5 },
                  { label: 'MAX', frac: 1 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      haptic('light');
                      setAmount(formatBalance(Math.max(0, withdrawableLimit * preset.frac)));
                      resetClearanceFlags();
                    }}
                    className="min-h-[42px] rounded-lg btn-xvn-secondary font-mono text-xs font-semibold btn-press"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className={`font-mono text-[11px] mt-2 ${minWithdrawal === null ? 'text-red-400' : 'text-gray-500'}`}>
                {minWithdrawal === undefined
                  ? t.loading_dots
                  : minWithdrawal === null
                    ? t.min_withdrawal_unavailable
                    : t.min_withdrawal.replace('{amount}', String(minWithdrawal))}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="xvn-kicker-label">{t.ton_wallet_address}</h2>
                {connected && (rawAddress || walletAddress) && (
                  <button
                    type="button"
                    onClick={handleUseConnectedWallet}
                    className="min-h-[44px] px-2 -my-2 -mr-2 inline-flex items-center rounded-md text-xs font-semibold text-xvn-volt hover:bg-xvn-teal/10 hover:text-xvn-teal"
                  >
                    {copy.wd_use_connected}
                  </button>
                )}
              </div>
              <div className="xvn-desk-inset rounded-lg px-3.5 py-0.5">
                <input
                  type="text"
                  value={wallet}
                  onChange={(e) => {
                    setWallet(e.target.value);
                    resetClearanceFlags();
                  }}
                  placeholder={t.your_wallet}
                  className="w-full min-h-[44px] py-2 bg-transparent text-sm text-white outline-none placeholder:text-gray-600 font-mono"
                />
              </div>
            </div>

            {activeWarning}

            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || minWithdrawal === undefined || minWithdrawal === null || !amount || !wallet.trim() || !connected || !rawAddress}
              className="w-full min-h-[50px] py-3.5 rounded-xl font-bold text-base btn-press btn-xvn-primary"
            >
              {submitting ? (
                <span className="flex items-center justify-center gap-2"><XevionLoader size="xs" tone="on-accent" /> {t.processing_dots}</span>
              ) : t.request_withdrawal}
            </button>
          </div>
        </div>

        {/* Right 5 Cols: Transfer Rules & History Ledger */}
        <aside className="lg:col-span-5 space-y-5 min-w-0 xvn-reveal xvn-stagger-2">
          <div className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b xvn-hairline-border flex items-center gap-2 text-xvn-volt">
              <ShieldCheck size={15} />
              <h2 className="xvn-kicker-label text-xvn-volt">{copy.wd_summary_title}</h2>
            </div>
            <div className="xvn-divide-hairline">
              <div className="px-4 py-3 flex justify-between gap-3 text-xs">
                <span className="text-gray-500">{t.processing}</span>
                <span className="text-amber-400 font-semibold">{t.manual_24h}</span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-3 text-xs">
                <span className="text-gray-500">{t.network}</span>
                <span className="font-mono text-white font-semibold">TON</span>
              </div>
              {amountNum > 0 && (
                <div className="px-4 py-3 flex justify-between gap-3 text-xs">
                  <span className="text-gray-500">{t.amount}</span>
                  <span className="font-mono text-emerald-400 font-bold tabular-nums">{formatBalance(amountNum)} TON</span>
                </div>
              )}
            </div>
            <p className="px-4 py-3 border-t xvn-hairline-border text-[11px] text-gray-500 leading-relaxed">{t.withdrawals_manual_note}</p>
          </div>

          <div className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b xvn-hairline-border">
              <p className="xvn-kicker-label">{t.withdrawal_history}</p>
            </div>
            {historyError ? (
              <div className="py-8 text-center">
                <p className="text-xs text-red-400">{t.wd_err_history}</p>
              </div>
            ) : requests.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-xs text-gray-500">{t.withdrawal_no_history}</p>
              </div>
            ) : (
              <div className="xvn-divide-hairline">
                {requests.map((req) => (
                  <div key={req.id} id={`withdrawal-${req.id}`} className={`px-4 py-3.5 transition-all ${focusRequestId === req.id ? 'bg-xvn-teal/10' : ''}`}>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <p className="numeric-display font-mono text-xs font-bold text-white min-w-0 truncate">{formatBalance(req.amount)} TON</p>
                      <div className="shrink-0">{statusBadge(req.status, t)}</div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] text-gray-500 font-mono min-w-0 truncate">{(() => { const a = toUserFriendlyAddress(req.wallet_address, false); return a.slice(0, 10) + '...' + a.slice(-6); })()}</p>
                      <p className="text-[10px] font-mono text-gray-600 shrink-0">{new Date(req.created_at).toLocaleDateString(getLocaleTag(lang))}</p>
                    </div>
                    {req.admin_note && (
                      <p className="text-[10px] text-gray-400 mt-1 italic">{req.admin_note}</p>
                    )}
                    <div className="mt-2 space-y-1 pt-2 border-t xvn-hairline-border">
                      <button
                        type="button"
                        onClick={() => void handleCopyHistoryField(`${req.id}-address`, toUserFriendlyAddress(req.wallet_address, false))}
                        className="flex w-full min-h-[32px] items-center justify-between gap-2 text-left text-[10px] text-gray-400 font-mono btn-press"
                        title={t.address}
                      >
                        <span className="min-w-0 truncate">{t.address}: {(() => { const a = toUserFriendlyAddress(req.wallet_address, false); return a.slice(0, 10) + '...' + a.slice(-6); })()}</span>
                        {copiedHistoryField === `${req.id}-address` ? <Check size={13} className="shrink-0 text-emerald-400" /> : <Copy size={13} className="shrink-0 text-xvn-volt" />}
                      </button>
                      {req.status === 'paid' && req.tx_hash && (
                        <button
                          type="button"
                          onClick={() => void handleCopyHistoryField(`${req.id}-tx`, req.tx_hash as string)}
                          className="flex w-full min-h-[32px] items-center justify-between gap-2 text-left text-[10px] text-xvn-volt font-mono btn-press"
                          title="TX"
                        >
                          <span className="min-w-0 truncate">TX: {req.tx_hash.slice(0, 16)}...{req.tx_hash.slice(-8)}</span>
                          {copiedHistoryField === `${req.id}-tx` ? <Check size={13} className="shrink-0 text-emerald-400" /> : <Copy size={13} />}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </PageShell>
  );
}
