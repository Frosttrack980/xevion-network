import { useState, useEffect, useCallback, useRef } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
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
import type { Screen } from '@/components/BottomNav';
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
  AlertCircle,
  Repeat2,
  RefreshCw,
  Lock,
  Flame,
  Disc3,
  ChevronRight,
} from 'lucide-react';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { computeXevionProgression } from '@/lib/xevionProgression';
import { getXevionCopy } from '@/lib/xevionCopy';
import { EvolutionArcGauge } from '@/components/xevion/EvolutionArcGauge';
import { XevionLoader } from '@/components/xevion/XevionLoader';
import { AnimatedCheck, KineticBurst } from '@/components/xevion/KineticBurst';

type ArenaTab = 'missions' | 'evolution';
type MissionFilter = 'all' | 'active' | 'done';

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

export function TasksScreen({
  isActive = true,
  onNavigate,
}: {
  isActive?: boolean;
  onNavigate?: (s: Screen) => void;
} = {}) {
  const { profile, refresh } = useProfile();
  const { connected } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
  const [arenaTab, setArenaTab] = useState<ArenaTab>('missions');
  const [missionFilter, setMissionFilter] = useState<MissionFilter>('all');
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
        fetchProgressState(profile.id, profileTgId ?? profile.tg_id),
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
  const filteredTasks = tasks.filter((task) => {
    const done = isTaskCompleted(task, completions);
    if (missionFilter === 'active') return !done;
    if (missionFilter === 'done') return done;
    return true;
  });
  const progression = computeXevionProgression(profile, { walletConnected: connected });
  const nextRankHint = progression.nextRank
    ? copy.cmd_xp_to_next
        .replace('{xp}', String(progression.xpToNext))
        .replace('{next}', copy.ranks[progression.nextRank.id])
    : copy.cmd_max_rank;

  return (
    <PageShell>
      <ScreenHeader kicker={copy.arena_title} title={copy.arena_title} subtitle={copy.arena_sub} />

      {/* Daily Arena Launchpads */}
      {onNavigate && (
        <div className="grid grid-cols-2 gap-3 mb-5">
          <button
            type="button"
            onClick={() => { haptic('light'); play('tap'); onNavigate('rewards'); }}
            className="group xvn-desk-panel xvn-card-interactive rounded-xl p-3.5 sm:px-4 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-h-[58px] text-left xvn-reveal xvn-stagger-1"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 min-w-0 w-full">
              <div className="flex items-center justify-between gap-2">
                <div className="w-9 h-9 rounded-lg xvn-desk-inset flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105">
                  <Flame size={18} className="text-amber-400" />
                </div>
                <ChevronRight size={15} className="text-gray-500 shrink-0 sm:hidden transition-transform duration-150 group-hover:translate-x-0.5" />
              </div>
              <div className="min-w-0 text-left">
                <p className="text-xs sm:text-sm font-bold text-white leading-snug break-words">{copy.arena_daily_checkin}</p>
                <p className="text-[11px] font-mono text-gray-400 tabular-nums mt-0.5">{profile.daily_streak}{t.day_short} · {t.streak}</p>
              </div>
            </div>
            <ChevronRight size={15} className="text-gray-500 shrink-0 hidden sm:block transition-transform duration-150 group-hover:translate-x-0.5" />
          </button>
          <button
            type="button"
            onClick={() => { haptic('light'); play('tap'); onNavigate('spin'); }}
            className="group xvn-desk-panel xvn-card-interactive rounded-xl p-3.5 sm:px-4 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-h-[58px] text-left xvn-reveal xvn-stagger-2"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 min-w-0 w-full">
              <div className="flex items-center justify-between gap-2">
                <div className="w-9 h-9 rounded-lg xvn-desk-inset flex items-center justify-center shrink-0">
                  <Disc3 size={18} className="text-xvn-volt transition-transform duration-200 group-hover:rotate-45" />
                </div>
                <ChevronRight size={15} className="text-gray-500 shrink-0 sm:hidden transition-transform duration-150 group-hover:translate-x-0.5" />
              </div>
              <div className="min-w-0 text-left">
                <p className="text-xs sm:text-sm font-bold text-white leading-snug break-words">{copy.arena_pulse_wheel}</p>
                <p className="text-[11px] text-xvn-volt leading-snug break-words mt-0.5">{t.spin_now}</p>
              </div>
            </div>
            <ChevronRight size={15} className="text-gray-500 shrink-0 hidden sm:block transition-transform duration-150 group-hover:translate-x-0.5" />
          </button>
        </div>
      )}

      {/* Arena Segmented Control */}
      <div className="mb-6">
        <nav
          className="inline-flex w-full sm:w-auto xvn-desk-inset p-1 rounded-lg overflow-x-auto no-scrollbar"
          role="tablist"
          aria-label={copy.arena_title}
        >
          {([
            { id: 'missions' as const, label: copy.arena_tab_quests },
            { id: 'evolution' as const, label: copy.arena_tab_ranks },
          ]).map((tab) => {
            const selected = arenaTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => { haptic('light'); play('tap'); setArenaTab(tab.id); }}
                className={`flex-1 sm:flex-initial min-h-[40px] px-4 py-2 rounded-md text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                  selected
                    ? 'bg-xvn-teal/20 text-xvn-volt border border-xvn-teal/40'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {arenaTab === 'missions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start xvn-reveal">
          {/* Left 4 Cols: Telemetry Summary & Filter Rail */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="xvn-desk-panel rounded-xl p-4 grid grid-cols-2 divide-x xvn-hairline-border">
              <div className="pr-3 min-w-0">
                <p className="xvn-kicker-label truncate">{t.tasks_completed}</p>
                <p className="font-display text-2xl font-extrabold text-emerald-400 tabular-nums mt-1">{completions.length}</p>
              </div>
              <div className="pl-3 min-w-0">
                <p className="xvn-kicker-label truncate">{t.available}</p>
                <p className="font-display text-2xl font-extrabold text-white tabular-nums mt-1">{availableTaskCount}</p>
              </div>
            </div>

            <div className="xvn-desk-panel rounded-xl p-2 flex lg:flex-col gap-1.5">
              {([
                { id: 'all' as const, label: copy.tasks_filter_all, count: tasks.length },
                { id: 'active' as const, label: copy.tasks_filter_ready, count: availableTaskCount },
                { id: 'done' as const, label: copy.tasks_filter_done, count: completions.length },
              ]).map((f) => {
                const selected = missionFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => { haptic('light'); play('tap'); setMissionFilter(f.id); }}
                    className={`flex-1 min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 transition-colors btn-press ${
                      selected
                        ? 'bg-xvn-teal/20 text-xvn-volt border border-xvn-teal/40'
                        : 'text-gray-400 hover:text-white hover:bg-white/[0.03]'
                    }`}
                  >
                    <span className="truncate">{f.label}</span>
                    <span className="font-mono text-[11px] tabular-nums opacity-85">{f.count}</span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right 8 Cols: Mission Execution Stream */}
          <div className="lg:col-span-8 min-w-0">
            {error && (
              <div className="flex items-center gap-2 mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg xvn-shake">
                <AlertCircle size={16} className="text-red-400 flex-shrink-0" />
                <p className="text-sm text-red-400">{error}</p>
              </div>
            )}

            {success && (
              <div className="relative flex items-center gap-2.5 mb-4 p-3 bg-emerald-500/10 border border-emerald-500/25 rounded-lg xvn-pop-in overflow-hidden">
                <div className="relative w-5 h-5 flex items-center justify-center shrink-0">
                  <KineticBurst active tone="emerald" size={76} />
                  <AnimatedCheck size={16} className="text-emerald-400 relative z-10" />
                </div>
                <p className="text-sm text-emerald-400">{success}</p>
              </div>
            )}

            {loading && (
              <div className="xvn-desk-panel rounded-xl py-12 flex flex-col items-center justify-center">
                <XevionLoader size="md" label={t.loading_tasks} />
              </div>
            )}

            {!loading && loadError && (
              <div className="xvn-desk-panel rounded-xl py-10 px-4 text-center border-red-500/25">
                <AlertCircle size={28} className="text-red-400 mx-auto mb-2" />
                <p className="text-sm text-red-300 mb-4">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadTasksData()}
                  className="btn-xvn-primary px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 btn-press min-h-[44px]"
                >
                  <RefreshCw size={14} /> {t.retry}
                </button>
              </div>
            )}

            {!loading && !loadError && tasks.length === 0 && (
              <div className="xvn-desk-panel rounded-xl py-12 px-4 text-center">
                <CheckSquare size={26} className="text-xvn-volt mx-auto mb-3" />
                <p className="text-sm font-semibold text-white mb-1">{t.no_tasks_title}</p>
                <p className="text-xs text-gray-400">{t.no_tasks_desc}</p>
              </div>
            )}

            {!loading && !loadError && tasks.length > 0 && filteredTasks.length === 0 && (
              <div className="xvn-desk-panel rounded-xl py-12 px-4 text-center">
                <CheckSquare size={24} className="text-gray-500 mx-auto mb-2" />
                <p className="text-sm text-gray-400">{copy.tasks_empty_filtered}</p>
              </div>
            )}

            <div className="space-y-3">
              {filteredTasks.map((task, idx) => {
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
                const reqPercent = reqProgress && reqProgress.target > 0
                  ? Math.min(100, Math.round((reqProgress.current / reqProgress.target) * 100))
                  : 0;
                const staggerClass = `xvn-stagger-${Math.min(8, idx + 1)}`;

                return (
                  <div
                    key={task.id}
                    className={`xvn-desk-panel rounded-xl p-4 flex items-center justify-between gap-3 transition-colors xvn-reveal ${staggerClass} ${isDone ? 'opacity-80' : 'hover:border-xvn-teal/35'}`}
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <div className="w-10 h-10 rounded-lg xvn-desk-inset flex items-center justify-center shrink-0 mt-0.5">
                        <Icon size={18} className="text-xvn-volt" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-white break-words">{localizedTask.title}</p>
                        {localizedTask.description && (
                          <p className="text-[11px] text-gray-500 break-words mt-0.5">{localizedTask.description}</p>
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
                          <div className="mt-1.5 space-y-1 max-w-[240px]">
                            <div className="h-1.5 w-full rounded-sm bg-[var(--xvn-surface-inset)] overflow-hidden">
                              <div
                                className={`h-full rounded-sm transition-all ${reqProgress.met ? 'bg-emerald-400 xvn-sweep-bar' : 'bg-xvn-teal'}`}
                                style={{ width: `${reqPercent}%` }}
                              />
                            </div>
                            <p className={`text-[11px] font-mono tabular-nums ${reqProgress.met ? 'text-emerald-400 font-medium' : 'text-gray-400'}`}>
                              {reqProgress.met
                                ? t.task_ready_to_claim
                                : t.task_progress
                                    .replace('{current}', String(reqProgress.current))
                                    .replace('{target}', String(reqProgress.target))}
                            </p>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 mt-1.5">
                          <Trophy size={12} className="text-amber-400 shrink-0" />
                          <span className="font-mono text-xs font-bold text-emerald-400 tabular-nums">
                            +{formatBalance(completionReward ?? task.reward)} {displayRewardCurrency}
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleComplete(task)}
                      disabled={isDone || isCompleting || isLocked}
                      className={`min-h-[44px] px-3.5 sm:px-4 py-2 rounded-lg text-xs font-bold btn-press flex items-center gap-1 shrink-0 ${
                        isDone || isLocked
                          ? 'xvn-desk-inset text-gray-400 cursor-not-allowed'
                          : 'btn-xvn-primary'
                      }`}
                    >
                      {isDone ? (
                        <span className="flex items-center gap-1"><Check size={14} /> {t.completed}</span>
                      ) : isCompleting ? (
                        <span className="flex items-center gap-1.5"><XevionLoader size="xs" tone="on-accent" /> {t.verifying}</span>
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
          </div>
        </div>
      )}

      {arenaTab === 'evolution' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start xvn-reveal">
          <div className="lg:col-span-5 xvn-desk-panel rounded-xl p-5">
            <EvolutionArcGauge
              rankName={copy.ranks[progression.rank.id]}
              levelLabel={copy.cmd_evolution_level.replace('{level}', String(progression.rank.level))}
              xp={progression.xp}
              xpUnit={copy.xp_unit}
              progressPercent={progression.progressPercent}
              nextRankHint={nextRankHint}
              milestonesSummary={`${progression.unlockedCount}/${progression.milestones.length}`}
            />
          </div>

          <div className="lg:col-span-7 xvn-desk-panel rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b xvn-hairline-border flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">{copy.arena_milestones_title}</h3>
                <p className="text-[11px] text-gray-500">{copy.arena_milestones_sub}</p>
              </div>
              <span className="font-mono text-xs font-bold text-xvn-volt tabular-nums">
                {progression.unlockedCount}/{progression.milestones.length}
              </span>
            </div>
            <div className="xvn-divide-hairline">
              {progression.milestones.map((milestone) => (
                <div
                  key={milestone.id}
                  className={`px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 ${milestone.unlocked ? '' : 'opacity-80'}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        milestone.unlocked
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : 'xvn-desk-inset text-gray-500'
                      }`}
                    >
                      {milestone.unlocked ? <Check size={15} /> : <Lock size={14} />}
                    </div>
                    <span className="text-sm font-semibold text-white truncate">
                      {copy.milestones[milestone.id]}
                    </span>
                  </div>
                  <span className={`font-mono text-xs font-bold shrink-0 tabular-nums ${
                    milestone.unlocked ? 'text-emerald-400' : 'text-gray-400'
                  }`}>
                    {milestone.progressLabel}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
