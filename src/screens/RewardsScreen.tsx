import { useEffect, useState } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { claimDailyReward, fetchTransactions } from '@/lib/api';
import { formatBalance, formatDateTime, getAppDateKey } from '@/lib/format';
import { translateApiError, translateTransactionDescription } from '@/lib/localizeDynamic';
import { haptic } from '@/lib/telegram';
import { Flame, Gift, Check, Calendar, ArrowLeft, Loader2 } from 'lucide-react';
import type { Transaction } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';

const dayRewards = [0.10, 0.20, 0.30, 0.40, 0.50, 0.75, 1.00];
const REWARDS_PAGE_SIZE = 5;

export function RewardsScreen({ onBack }: { onBack: () => void }) {
  const { profile, refresh } = useProfile();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const [claiming, setClaiming] = useState(false);
  const [claimedTodayDate, setClaimedTodayDate] = useState<string | null>(null);
  const [result, setResult] = useState<{ reward: number; streak: number; rewardDay: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dailyHistory, setDailyHistory] = useState<Transaction[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyHasMore, setHistoryHasMore] = useState(false);

  useEffect(() => {
    if (!profile) return;
    let active = true;
    setHistoryLoading(true);
    fetchTransactions(profile.id, profile.tg_id, 'daily', 0, REWARDS_PAGE_SIZE).then((transactions) => {
      if (!active) return;
      setDailyHistory(transactions);
      setHistoryHasMore(transactions.length === REWARDS_PAGE_SIZE);
      setHistoryLoading(false);
    });
    return () => { active = false; };
  }, [profile?.id, profile?.last_daily_claim]);

  if (!profile) return null;

  const today = getAppDateKey();
  const alreadyClaimed = claimedTodayDate === today || profile.last_daily_claim === today;
  const currentStreak = profile.daily_streak;
  const displayStreak = ((currentStreak - 1) % 7) + 1;

  const handleLoadMore = async () => {
    if (!profile || historyLoading || historyLoadingMore || !historyHasMore) return;
    setHistoryLoadingMore(true);
    const transactions = await fetchTransactions(profile.id, profile.tg_id, 'daily', dailyHistory.length, REWARDS_PAGE_SIZE);
    setDailyHistory((current) => [...current, ...transactions]);
    setHistoryHasMore(transactions.length === REWARDS_PAGE_SIZE);
    setHistoryLoadingMore(false);
  };

  const handleClaim = async () => {
    if (!profile || alreadyClaimed) return;
    setClaiming(true);
    setError(null);
    const data = await claimDailyReward(profile.id, profile.tg_id);
    if (data && !data.error) {
      haptic('success');
      play('reward');
      const reward = typeof data.reward === 'number' ? data.reward : 0;
      const streak = typeof data.streak === 'number' ? data.streak : 0;
      const rewardDay = typeof data.reward_day === 'number' ? data.reward_day : ((streak - 1) % 7) + 1;
      setResult({ reward, streak, rewardDay });
      setClaimedTodayDate(today);
      await refresh();
      const refreshedTransactions = await fetchTransactions(profile.id, profile.tg_id, 'daily', 0, REWARDS_PAGE_SIZE);
      setDailyHistory(refreshedTransactions);
      setHistoryHasMore(refreshedTransactions.length === REWARDS_PAGE_SIZE);
    } else {
      haptic('error');
      play('error');
      const rawClaimError = data?.error || '';
      setError(rawClaimError ? translateApiError(rawClaimError, t) : t.failed_claim);
      if (rawClaimError.toLowerCase().includes('already claimed')) {
        setClaimedTodayDate(today);
        await refresh();
      }
    }
    setClaiming(false);
  };

  return (
    <PageShell>
      <div className="flex items-center gap-3 mb-2">
        <button onClick={onBack} className="p-2 rounded-xl glass-card btn-press">
          <ArrowLeft size={20} className="text-aurevix-sky" />
        </button>
        <h1 className="text-2xl font-bold gradient-text">{t.daily_rewards}</h1>
      </div>
      <p className="text-sm text-gray-400 mb-6">{t.login_every_day}</p>

      {/* Streak Display */}
      <div className="glass-card-cyan rounded-3xl p-6 mb-6 text-center relative overflow-hidden">
        <div className="absolute -top-12 -right-12 w-36 h-36 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
        <div className="relative">
          <Flame size={46} className="text-amber-400 mx-auto mb-3 animate-float" />
          <p className="font-display text-5xl font-bold text-white mb-1 tabular-nums">{currentStreak}</p>
          <p className="text-sm text-gray-400">{t.day_streak}</p>
          {alreadyClaimed && (
            <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30">
              <Check size={14} className="text-emerald-400" />
              <span className="text-xs text-emerald-400 font-medium">{t.claimed_today}</span>
            </div>
          )}
        </div>
      </div>

      {/* 7-day calendar */}
      <div className="grid min-w-0 grid-cols-7 gap-1.5 mb-6 sm:gap-2">
        {dayRewards.map((reward, i) => {
          const day = i + 1;
          const isClaimed = day <= displayStreak;
          const isToday = day === displayStreak + 1 && !alreadyClaimed;
          return (
            <div
              key={i}
              className={`min-w-0 overflow-hidden rounded-xl px-0.5 py-1.5 text-center border sm:p-2 ${
                isClaimed
                  ? 'glass-card border-emerald-400/35'
                  : isToday
                  ? 'glass-card-cyan border-aurevix-electric/55 shadow-aurevix'
                  : 'bg-navy-100/70 border-aurevix-silver/15 opacity-90'
              }`}
            >
              <p className="text-[9px] text-gray-500 mb-1">{t.day_short}{day}</p>
              {isClaimed ? (
                <Check size={16} className="text-emerald-400 mx-auto" />
              ) : (
                <Gift size={16} className={isToday ? 'text-aurevix-sky mx-auto' : 'text-gray-400 mx-auto'} />
              )}
              <p className={`text-[10px] font-bold mt-1 ${
                isClaimed ? 'text-emerald-400' : isToday ? 'text-aurevix-sky' : 'text-gray-400'
              }`}>
                <span className="numeric-display block whitespace-nowrap text-[clamp(7px,2.5vw,10px)] leading-tight tracking-tight">{reward.toFixed(2)}</span>
              </p>
            </div>
          );
        })}
      </div>

      {/* Claim Button */}
      <button
        onClick={handleClaim}
        disabled={alreadyClaimed || claiming}
        className={`w-full py-4 rounded-2xl font-bold text-base btn-press transition-all ${
          alreadyClaimed
            ? 'bg-navy-100 text-gray-500 border border-aurevix-silver/15'
            : 'btn-aurevix-primary'
        }`}
      >
        {claiming ? t.claiming : alreadyClaimed ? t.come_back_tomorrow : t.claim_daily}
      </button>

      {error && (
        <p className="text-sm text-red-400 text-center mt-3">{error}</p>
      )}

      {result && (
        <div className="glass-card rounded-2xl p-4 mt-4 text-center animate-bounce-in border-emerald-500/30">
          <Gift size={32} className="text-emerald-400 mx-auto mb-2" />
          <p className="numeric-display text-lg font-bold text-emerald-400">+{result.reward.toFixed(2)} AVX</p>
          <p className="text-xs text-gray-400">{t.reward_claimed.replace('{day}', String(result.rewardDay))} · {t.day_streak}: {result.streak}</p>
        </div>
      )}

      {/* Info */}
      <div className="glass-card rounded-xl p-4 mt-6">
        <div className="flex items-center gap-2 mb-2">
          <Calendar size={16} className="text-aurevix-sky" />
          <p className="text-sm font-semibold text-white">{t.how_it_works}</p>
        </div>
        <ul className="space-y-1.5 text-xs text-gray-400">
          <li>- {t.claim_build_streak}</li>
          <li>- {t.rewards_increase}</li>
          <li>- {t.miss_day_reset}</li>
          <li>- {t.cycle_repeats}</li>
        </ul>
      </div>

      <section className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-bold text-white">{t.rewards_history}</h2>
          <span className="text-[10px] text-gray-500">{t.rewards_latest_claims}</span>
        </div>
        {historyLoading ? (
          <div className="glass-card rounded-xl p-5 flex items-center justify-center text-gray-400">
            <Loader2 size={18} className="animate-spin text-aurevix-sky" />
          </div>
        ) : dailyHistory.length === 0 ? (
          <div className="glass-card rounded-xl p-5 text-center text-sm text-gray-500">
            {t.rewards_no_history}
          </div>
        ) : (
          <div className="space-y-2">
            {dailyHistory.map((transaction) => (
              <div key={transaction.id} className="glass-card rounded-xl p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/10 flex items-center justify-center flex-shrink-0">
                    <Gift size={18} className="text-amber-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{t.rewards_daily_reward}</p>
                    <p className="text-[10px] text-gray-500 truncate">
                      {translateTransactionDescription(
                        transaction.description ? transaction.description.replace(/\bMNX\b/g, 'AVX').replace(/\bMintrix\b/gi, 'AUREVIX') : '',
                        t,
                        lang,
                        transaction.type,
                      )} · {formatDateTime(transaction.created_at, lang)}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-bold text-emerald-400 tabular-nums flex-shrink-0">+{formatBalance(transaction.amount)}</span>
              </div>
            ))}
            {historyHasMore && (
              <button
                type="button"
                onClick={() => void handleLoadMore()}
                disabled={historyLoadingMore}
                className="w-full rounded-xl border border-aurevix-electric/40 py-3 text-sm font-bold text-aurevix-sky transition-colors hover:bg-aurevix-electric/10 disabled:opacity-50"
              >
                {historyLoadingMore ? t.rewards_loading : t.rewards_load_more}
              </button>
            )}
          </div>
        )}
      </section>
    </PageShell>
  );
}
