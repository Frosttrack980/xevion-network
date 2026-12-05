import { useState, useEffect, useCallback, useRef } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import {
  fetchTasksResult,
  fetchTaskCompletionsResult,
  fetchTaskCompletions,
  fetchDepositVerificationsResult,
  fetchWithdrawalRequests,
  fetchSwapHistoryResult,
  fetchReferralsResult,
  fetchReferralDisplaySettings,
  completeTask,
  verifyChannelAndCompleteTask,
} from '@/lib/api';
import { countReferralTaskProgress } from '@/lib/referralHelpers';
import {
  countAvailableTasks,
  getChannelTaskUrl,
  getTaskRequirementProgress,
  getTaskRewardCurrency,
  isChannelVerificationTask,
  isSafeTaskActionUrl,
  isTaskCompleted,
  isTelegramTaskActionUrl,
  type TaskProgressSnapshot,
  type TaskRequirementProgress,
} from '@/lib/tasks';
import { formatBalance } from '@/lib/format';
import { translateApiError, translateTaskText } from '@/lib/localizeDynamic';
import { haptic, isInsideTelegram, openExternalLink, openTelegramLink } from '@/lib/telegram';
import type { Task, TaskCompletion } from '@/lib/supabase';
import {
  Check,
  ExternalLink,
  Users,
  Send,
  Youtube,
  Twitter,
  Wallet,
  CheckSquare,
  Trophy,
  Loader2,
  AlertCircle,
  Repeat2,
  RefreshCw,
  Lock,
} from 'lucide-react';
import { PageShell } from '@/components/PageShell';

const iconMap: Record<string, typeof Check> = {
  'check-square': CheckSquare,
  send: Send,
  youtube: Youtube,
  twitter: Twitter,
  users: Users,
  wallet: Wallet,
  trophy: Trophy,
  'repeat-2': Repeat2,
};

type TaskProgressLoadedMap = Record<TaskRequirementProgress['kind'], boolean>;

const EMPTY_PROGRESS_SNAPSHOT: TaskProgressSnapshot = {
  hasConfirmedDeposit: false,
  hasPaidWithdrawal: false,
  completedSwaps: 0,
  totalReferrals: 0,
  depositedReferrals: 0,
};

const EMPTY_PROGRESS_LOADED: TaskProgressLoadedMap = {
  first_deposit: false,
  first_withdrawal: false,
  swap_count: false,
  referral_count: false,
  referral_deposit_count: false,
};

export function TasksScreen({ isActive = true }: { isActive?: boolean } = {}) {
  const { profile, refresh } = useProfile();
  const { t } = useLanguage();
  const { play } = useSound();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [completions, setCompletions] = useState<TaskCompletion[]>([]);
  const [progressSnapshot, setProgressSnapshot] = useState<TaskProgressSnapshot>(EMPTY_PROGRESS_SNAPSHOT);
  const [progressLoaded, setProgressLoaded] = useState<TaskProgressLoadedMap>(EMPTY_PROGRESS_LOADED);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [completing, setCompleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [channelReadyToVerify, setChannelReadyToVerify] = useState<string | null>(null);
  const [visitedLinkTasks, setVisitedLinkTasks] = useState<Record<string, boolean>>({});
  const [referralWalletRequired, setReferralWalletRequired] = useState(false);
  const hasLoadedTasksRef = useRef(false);

  const profileId = profile?.id;
  const profileTgId = profile?.tg_id;
  const profileWalletAddress = profile?.wallet_address ?? null;
  const profileFirstWalletAt = profile?.first_wallet_connected_at ?? null;

  const fetchProgressState = useCallback(async (id: string, tgId: number) => {
    const [depositRes, withdrawalRes, swapRes, referralRes, referralSettingsRes] = await Promise.allSettled([
      fetchDepositVerificationsResult(id, tgId),
      fetchWithdrawalRequests(id, tgId),
      fetchSwapHistoryResult(id, tgId),
      fetchReferralsResult(id, tgId),
      fetchReferralDisplaySettings(true),
    ]);

    const walletRequired = referralSettingsRes.status === 'fulfilled'
      ? Boolean(referralSettingsRes.value.wallet_connection_required)
      : false;
    setReferralWalletRequired(walletRequired);

    const nextSnapshot: TaskProgressSnapshot = { ...EMPTY_PROGRESS_SNAPSHOT };
    const nextLoaded: TaskProgressLoadedMap = { ...EMPTY_PROGRESS_LOADED };

    if (depositRes.status === 'fulfilled' && !depositRes.value.error) {
      nextSnapshot.hasConfirmedDeposit = depositRes.value.data.some(
        (item) => item.status === 'confirmed' && item.credited && Number(item.amount) > 0,
      );
      nextLoaded.first_deposit = true;
    }

    if (withdrawalRes.status === 'fulfilled' && withdrawalRes.value !== null) {
      nextSnapshot.hasPaidWithdrawal = withdrawalRes.value.some((item) => item.status === 'paid');
      nextLoaded.first_withdrawal = true;
    }

    if (swapRes.status === 'fulfilled' && !swapRes.value.error) {
      nextSnapshot.completedSwaps = swapRes.value.data.filter((item) => item.status === 'completed').length;
      nextLoaded.swap_count = true;
    }

    if (referralRes.status === 'fulfilled' && !referralRes.value.error) {
      const counts = countReferralTaskProgress(referralRes.value.data, walletRequired);
      nextSnapshot.totalReferrals = counts.totalReferrals;
      nextSnapshot.depositedReferrals = counts.depositedReferrals;
      nextLoaded.referral_count = true;
      nextLoaded.referral_deposit_count = true;
    }

    setProgressSnapshot(nextSnapshot);
    setProgressLoaded(nextLoaded);
  }, []);

  const loadTasksData = useCallback(async (silent = false) => {
    if (!profileId || !profileTgId) return;
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    try {
      const [tasksRes, completionsRes] = await Promise.all([
        fetchTasksResult(),
        fetchTaskCompletionsResult(profileId, profileTgId),
        fetchProgressState(profileId, profileTgId),
      ]);
      if (tasksRes.error) {
        if (!silent) {
          setTasks([]);
          setLoadError(t.tasks_load_error);
        }
      } else {
        setTasks(tasksRes.data);
        hasLoadedTasksRef.current = true;
        if (!completionsRes.error) {
          setCompletions(completionsRes.data);
        } else if (!silent) {
          setCompletions(completionsRes.data);
          setError(translateApiError(completionsRes.error, t));
        }
        setLoadError(null);
      }
    } catch {
      if (!silent) {
        setTasks([]);
        setLoadError(t.tasks_load_error);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [fetchProgressState, profileId, profileTgId, t]);

  useEffect(() => {
    if (!profileId || !profileTgId || !isActive) return;
    void loadTasksData(hasLoadedTasksRef.current);
  }, [isActive, profileId, profileTgId, profileWalletAddress, profileFirstWalletAt, loadTasksData]);

  useEffect(() => {
    if (!profileId || !profileTgId || !isActive) return;
    let lastResumeAt = 0;
    const handleResume = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastResumeAt < 1500) return;
      lastResumeAt = now;
      void fetchProgressState(profileId, profileTgId);
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    return () => {
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [isActive, fetchProgressState, profileId, profileTgId]);

  const getRequirementLabel = useCallback((req: TaskRequirementProgress): string => {
    switch (req.kind) {
      case 'first_deposit':
        return t.requires_deposit;
      case 'first_withdrawal':
        return t.requires_withdrawal;
      case 'swap_count':
        return t.requires_swaps.replace('{count}', String(req.target));
      case 'referral_count':
        return t.requires_normal_referrals.replace('{count}', String(req.target));
      case 'referral_deposit_count':
        return t.requires_referrals.replace('{count}', String(req.target));
    }
  }, [t]);

  const handleComplete = async (task: Task) => {
    if (!profile) return;
    const isDone = isTaskCompleted(task, completions);
    if (isDone) return;

    setError(null);
    setSuccess(null);

    const reqProgress = getTaskRequirementProgress(task, progressSnapshot);
    if (reqProgress && progressLoaded[reqProgress.kind] && !reqProgress.met) {
      haptic('error');
      setError(getRequirementLabel(reqProgress));
      setTimeout(() => setError(null), 4000);
      return;
    }

    // For channel verification tasks, open the channel first, then verify
    if (isChannelVerificationTask(task)) {
      if (!isInsideTelegram()) {
        setError(t.telegram_required);
        return;
      }

      if (channelReadyToVerify !== task.id) {
        haptic('light');
        const channelUrl = getChannelTaskUrl(task);
        if (channelUrl && isSafeTaskActionUrl(channelUrl)) {
          if (isTelegramTaskActionUrl(channelUrl)) {
            openTelegramLink(channelUrl);
          } else {
            openExternalLink(channelUrl);
          }
        }
        setChannelReadyToVerify(task.id);
        setSuccess(t.return_to_app_verify);
        return;
      }

      setCompleting(task.id);
      const result = await verifyChannelAndCompleteTask(
        profile.id,
        task.id,
        profile.tg_id,
        task.verification_channel_id || '',
        task.verification_channel_username || '',
      );

      if (result.success) {
        haptic('success');
        play('coin');
        const [nextCompletions] = await Promise.all([
          fetchTaskCompletions(profile.id, profile.tg_id),
          refresh(),
        ]);
        setCompletions(nextCompletions);
        const rewardCurrency = getTaskRewardCurrency(result.reward_currency ?? task.reward_currency);
        setSuccess(result.alreadyCompleted
          ? t.completed
          : t.task_earned
              .replace('{amount}', formatBalance(result.reward || task.reward))
              .replace('{currency}', rewardCurrency));
        setChannelReadyToVerify(null);
        setTimeout(() => setSuccess(null), 5000);
      } else {
        haptic('error');
        play('error');
        setError(result.error ? translateApiError(result.error, t) : t.verification_failed);
        setTimeout(() => setError(null), 5000);
        if (task.verification_type === 'channel_join_request') setChannelReadyToVerify(null);
      }
      setCompleting(null);
      return;
    }

    // Standard link tasks require visiting the link first, then tapping Claim upon returning
    const hasSafeLink = !reqProgress && Boolean(task.action_url && isSafeTaskActionUrl(task.action_url));
    if (hasSafeLink && task.action_url && !visitedLinkTasks[task.id]) {
      haptic('light');
      if (isTelegramTaskActionUrl(task.action_url)) {
        openTelegramLink(task.action_url);
      } else {
        openExternalLink(task.action_url);
      }
      setVisitedLinkTasks((prev) => ({ ...prev, [task.id]: true }));
      setSuccess(t.task_visit_to_unlock);
      setTimeout(() => setSuccess(null), 4000);
      return;
    }

    setCompleting(task.id);
    const result = await completeTask(profile.id, task.id, profile.tg_id);
    if (result && !result.error) {
      haptic('success');
      const rewardCurrency = getTaskRewardCurrency(result.reward_currency ?? task.reward_currency);
      setSuccess(
        t.task_earned
          .replace('{amount}', formatBalance(result.reward || task.reward))
          .replace('{currency}', rewardCurrency),
      );
      play('coin');
      const [, nextCompletions] = await Promise.all([
        refresh(),
        fetchTaskCompletions(profile.id, profile.tg_id),
        fetchProgressState(profile.id, profile.tg_id),
      ]);
      setCompletions(nextCompletions);
      setTimeout(() => setSuccess(null), 3000);
    } else {
      haptic('error');
      play('error');
      setError(result?.error ? translateApiError(result.error, t) : t.failed_complete);
      await fetchProgressState(profile.id, profile.tg_id);
      setTimeout(() => setError(null), 4000);
    }
    setCompleting(null);
  };

  if (!profile) return null;

  const availableTaskCount = countAvailableTasks(tasks, completions);

  return (
    <PageShell>
      <h1 className="text-2xl font-bold gradient-text mb-2">{t.tasks_title}</h1>
      <p className="text-sm text-gray-400 mb-6">{t.tasks_desc}</p>

      {/* Total earned from tasks */}
      <div className="glass-card-cyan rounded-2xl p-4 mb-6 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] text-gray-500">{t.tasks_completed}</p>
          <p className="font-display text-2xl font-bold text-emerald-400 tabular-nums">{completions.length}</p>
        </div>
        <div className="text-right min-w-0">
          <p className="text-[11px] text-gray-500">{t.available}</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">{availableTaskCount}</p>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl animate-slide-up">
          <AlertCircle size={16} className="text-red-400 flex-shrink-0" />
          <p className="text-sm text-red-400">{error}</p>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 mb-4 p-3 bg-emerald-500/10 border border-emerald-500/25 rounded-xl animate-bounce-in">
          <Check size={16} className="text-emerald-400 flex-shrink-0" />
          <p className="text-sm text-emerald-400">{success}</p>
        </div>
      )}

      {loading && (
        <div className="glass-card rounded-xl p-6 text-center">
          <p className="text-sm text-gray-500">{t.loading_tasks}</p>
        </div>
      )}

      {!loading && loadError && (
        <div className="glass-card rounded-2xl p-6 text-center border border-red-500/20">
          <AlertCircle size={28} className="text-red-400 mx-auto mb-2" />
          <p className="text-sm text-red-300 mb-4">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadTasksData()}
            className="btn-aurevix-primary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 btn-press"
          >
            <RefreshCw size={14} /> {t.retry}
          </button>
        </div>
      )}

      {!loading && !loadError && tasks.length === 0 && (
        <div className="glass-card rounded-2xl p-6 text-center">
          <div className="w-12 h-12 rounded-xl bg-aurevix-electric/10 border border-aurevix-electric/20 flex items-center justify-center mx-auto mb-3">
            <CheckSquare size={22} className="text-aurevix-sky" />
          </div>
          <p className="text-sm font-semibold text-white mb-1">{t.no_tasks_title}</p>
          <p className="text-xs text-gray-400">{t.no_tasks_desc}</p>
        </div>
      )}

      <div className="space-y-3">
        {tasks.map((task) => {
          const isDone = isTaskCompleted(task, completions);
          const Icon = iconMap[task.icon] || CheckSquare;
          const isChannelTask = isChannelVerificationTask(task);
          const reqProgress = getTaskRequirementProgress(task, progressSnapshot);
          const isMetricLoaded = reqProgress ? progressLoaded[reqProgress.kind] : false;
          const isLocked = !isDone && Boolean(reqProgress && isMetricLoaded && !reqProgress.met);
          const isRequirementMet = Boolean(reqProgress && isMetricLoaded && reqProgress.met);
          const hasLinkStep = !reqProgress && !isChannelTask && Boolean(task.action_url && isSafeTaskActionUrl(task.action_url));
          const isLinkVisited = Boolean(visitedLinkTasks[task.id]);
          const isCompleting = completing === task.id;
          const matchedCompletion = completions.find(
            (completion) =>
              completion.task_id === task.id &&
              (task.verification_type !== 'channel_join_request' || completion.channel_id === task.verification_channel_id),
          );
          const completionReward = matchedCompletion?.reward;
          const displayRewardCurrency = getTaskRewardCurrency(matchedCompletion?.reward_currency ?? task.reward_currency);
          const localizedTask = translateTaskText(task, t);

          return (
            <div
              key={task.id}
              className={`glass-card rounded-2xl p-4 flex items-center justify-between gap-3 ${
                isDone ? 'opacity-85 border-emerald-500/20' : ''
              }`}
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 bg-aurevix-electric/10 border border-aurevix-electric/20">
                  <Icon size={22} className="text-aurevix-sky" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white break-words">{localizedTask.title}</p>
                  {localizedTask.description && (
                    <p className="text-[11px] text-gray-500 break-words">{localizedTask.description}</p>
                  )}
                  {reqProgress && (
                    <p className={`text-[11px] mt-1 break-words ${isRequirementMet && !isDone ? 'text-emerald-400' : 'text-amber-400/90'}`}>
                      {getRequirementLabel(reqProgress)}
                    </p>
                  )}
                  {referralWalletRequired && reqProgress && (reqProgress.kind === 'referral_count' || reqProgress.kind === 'referral_deposit_count') && (
                    <p className="text-[10px] text-gray-400 mt-0.5 break-words">
                      {t.referral_wallet_required_task_hint}
                    </p>
                  )}
                  {!isDone && reqProgress && isMetricLoaded && (
                    <p className={`text-[11px] mt-0.5 tabular-nums ${reqProgress.met ? 'text-emerald-400 font-medium' : 'text-gray-400'}`}>
                      {reqProgress.met
                        ? t.task_ready_to_claim
                        : t.task_progress
                            .replace('{current}', String(reqProgress.current))
                            .replace('{target}', String(reqProgress.target))}
                    </p>
                  )}
                  <div className="flex items-center gap-1 mt-1">
                    <Trophy size={12} className="text-amber-400 shrink-0" />
                    <span className="text-xs font-bold text-emerald-400 tabular-nums">+{formatBalance(completionReward ?? task.reward)} {displayRewardCurrency}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleComplete(task)}
                disabled={isDone || isCompleting || isLocked}
                className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-bold btn-press flex items-center gap-1 shrink-0 ${
                  isDone || isLocked
                    ? 'bg-navy-100/80 text-gray-500 border border-aurevix-silver/15 cursor-not-allowed'
                    : 'btn-aurevix-primary'
                }`}
              >
                {isDone ? (
                  <span className="flex items-center gap-1"><Check size={14} /> {t.completed}</span>
                ) : isCompleting ? (
                  <span className="flex items-center gap-1"><Loader2 size={14} className="animate-spin" /> {t.verifying}</span>
                ) : isLocked && reqProgress ? (
                  <span className="flex items-center gap-1 tabular-nums">
                    <Lock size={14} /> {reqProgress.current}/{reqProgress.target}
                  </span>
                ) : isChannelTask ? (
                  <span className="flex items-center gap-1">
                    {channelReadyToVerify === task.id ? <Check size={14} /> : <ExternalLink size={14} />}
                    {channelReadyToVerify === task.id ? t.verify : t.join_verify}
                  </span>
                ) : hasLinkStep && !isLinkVisited ? (
                  <span className="flex items-center gap-1"><ExternalLink size={14} /> {t.go}</span>
                ) : (
                  <span className="flex items-center gap-1"><Check size={14} /> {t.claim}</span>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </PageShell>
  );
}
