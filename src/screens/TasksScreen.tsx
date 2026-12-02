import { useState, useEffect, useCallback } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import {
  fetchTasksResult,
  fetchTaskCompletionsResult,
  fetchTaskCompletions,
  completeTask,
  verifyChannelAndCompleteTask,
} from '@/lib/api';
import {
  countAvailableTasks,
  isChannelVerificationTask,
  isSafeTaskActionUrl,
  isTaskCompleted,
  isTelegramTaskActionUrl,
} from '@/lib/tasks';
import { formatBalance } from '@/lib/format';
import { haptic, isInsideTelegram, openExternalLink, openTelegramLink } from '@/lib/telegram';
import type { Task, TaskCompletion } from '@/lib/supabase';
import { Check, ExternalLink, Users, Send, Youtube, Twitter, Wallet, CheckSquare, Trophy, Loader2, AlertCircle, Repeat2, RefreshCw } from 'lucide-react';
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

export function TasksScreen() {
  const { profile, refresh } = useProfile();
  const { t } = useLanguage();
  const { play } = useSound();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [completions, setCompletions] = useState<TaskCompletion[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [completing, setCompleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [channelReadyToVerify, setChannelReadyToVerify] = useState<string | null>(null);

  const profileId = profile?.id;
  const profileTgId = profile?.tg_id;

  const loadTasksData = useCallback(async () => {
    if (!profileId || !profileTgId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [tasksRes, completionsRes] = await Promise.all([
        fetchTasksResult(),
        fetchTaskCompletionsResult(profileId, profileTgId),
      ]);
      if (tasksRes.error) {
        setTasks([]);
        setLoadError(t.tasks_load_error);
      } else {
        setTasks(tasksRes.data);
        setCompletions(completionsRes.data);
        if (completionsRes.error) {
          setError(completionsRes.error);
        }
      }
    } catch {
      setTasks([]);
      setLoadError(t.tasks_load_error);
    } finally {
      setLoading(false);
    }
  }, [profileId, profileTgId, t.tasks_load_error]);

  useEffect(() => {
    if (!profileId || !profileTgId) return;
    void loadTasksData();
  }, [profileId, profileTgId, loadTasksData]);

  const handleComplete = async (task: Task) => {
    if (!profile) return;
    const isDone = isTaskCompleted(task, completions);
    if (isDone) return;

    setError(null);
    setSuccess(null);

    // For channel verification tasks, open the channel first, then verify
    if (isChannelVerificationTask(task)) {
      if (!isInsideTelegram()) {
        setError(t.telegram_required);
        return;
      }

      if (channelReadyToVerify !== task.id) {
        haptic('light');
        if (task.action_url && isSafeTaskActionUrl(task.action_url)) {
          openTelegramLink(task.action_url);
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
        setCompletions(await fetchTaskCompletions(profile.id, profile.tg_id));
        setSuccess(result.alreadyCompleted
          ? t.completed
          : t.earned_mnx.replace('{amount}', formatBalance(result.reward || task.reward)));
        setChannelReadyToVerify(null);
        await refresh();
        setTimeout(() => setSuccess(null), 5000);
      } else {
        haptic('error');
        play('error');
        setError(result.error || t.verification_failed);
        setTimeout(() => setError(null), 5000);
        if (task.verification_type === 'channel_join_request') setChannelReadyToVerify(null);
      }
      setCompleting(null);
      return;
    }

    // Non-verification tasks: open link if present, then complete
    if (task.action_url && isSafeTaskActionUrl(task.action_url)) {
      haptic('light');
      if (isTelegramTaskActionUrl(task.action_url)) {
        openTelegramLink(task.action_url);
      } else {
        openExternalLink(task.action_url);
      }
    }

    setCompleting(task.id);
    const result = await completeTask(profile.id, task.id, profile.tg_id);
    if (result && !result.error) {
      haptic('success');
      setSuccess(t.earned_mnx.replace('{amount}', formatBalance(result.reward || task.reward)));
      play('coin');
      await refresh();
      setCompletions(await fetchTaskCompletions(profile.id, profile.tg_id));
      setTimeout(() => setSuccess(null), 3000);
    } else {
      haptic('error');
      play('error');
      setError(result?.error || t.failed_complete);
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
      <div className="glass-card-cyan rounded-2xl p-4 mb-6 flex items-center justify-between">
        <div>
          <p className="text-[11px] text-gray-500">{t.tasks_completed}</p>
          <p className="font-display text-2xl font-bold text-emerald-400 tabular-nums">{completions.length}</p>
        </div>
        <div className="text-right">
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
          const isCompleting = completing === task.id;
          return (
            <div
              key={task.id}
              className={`glass-card rounded-2xl p-4 flex items-center justify-between gap-3 ${
                isDone ? 'opacity-85 border-emerald-500/20' : ''
              }`}
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                  isDone ? 'bg-emerald-500/10 border border-emerald-500/20' : 'bg-aurevix-electric/10 border border-aurevix-electric/20'
                }`}>
                  <Icon size={22} className={isDone ? 'text-emerald-400' : 'text-aurevix-sky'} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white">{task.title}</p>
                  <p className="text-[11px] text-gray-500">{task.description}</p>
                  {task.verification_type === 'first_deposit' && (
                    <p className="text-[11px] text-amber-400/90 mt-1">{t.requires_deposit}</p>
                  )}
                  {task.verification_type === 'referral_deposit_count' && (
                    <p className="text-[11px] text-amber-400/90 mt-1">{t.requires_referrals.replace('{count}', String(task.verification_requirement))}</p>
                  )}
                  <div className="flex items-center gap-1 mt-1">
                    <Trophy size={12} className="text-amber-400" />
                    <span className="text-xs font-bold text-emerald-400 tabular-nums">+{formatBalance(completions.find((completion) => completion.task_id === task.id && (task.verification_type !== 'channel_join_request' || completion.channel_id === task.verification_channel_id))?.reward ?? task.reward)} AVX</span>
                  </div>
                </div>
              </div>
              <button
                onClick={() => handleComplete(task)}
                disabled={isDone || isCompleting}
                className={`px-4 py-2 rounded-xl text-xs font-bold btn-press flex items-center gap-1 shrink-0 ${
                  isDone
                    ? 'bg-navy-100/80 text-gray-500 border border-aurevix-silver/15'
                    : 'btn-aurevix-primary'
                }`}
              >
                {isDone ? (
                  <span className="flex items-center gap-1"><Check size={14} /> {t.completed}</span>
                ) : isCompleting ? (
                  <span className="flex items-center gap-1"><Loader2 size={14} className="animate-spin" /> {t.verifying}</span>
                ) : isChannelTask ? (
                  <span className="flex items-center gap-1">
                    {channelReadyToVerify === task.id ? <Check size={14} /> : <ExternalLink size={14} />}
                    {channelReadyToVerify === task.id ? t.verify : t.join_verify}
                  </span>
                ) : task.action_url ? (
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
