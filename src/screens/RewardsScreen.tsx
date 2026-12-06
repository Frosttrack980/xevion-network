import { useEffect, useState } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { claimDailyReward, fetchTransactions } from '@/lib/api';
import { formatBalance, formatDateTime, getAppDateKey } from '@/lib/format';
import { translateApiError, translateTransactionDescription } from '@/lib/localizeDynamic';
import { haptic } from '@/lib/telegram';
import { Flame, Gift, Check, Calendar, Loader2 } from 'lucide-react';
import type { Transaction } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';

const dayRewards = [0.10, 0.20, 0.30, 0.40, 0.50, 0.75, 1.00];
const REWARDS_PAGE_SIZE = 5;

export function RewardsScreen({ onBack }: { onBack: () => void }) {
  const { profile, refresh } = useProfile();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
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
  const displayStreak = currentStreak > 0 ? ((currentStreak - 1) % 7) + 1 : 0;
  const nextRewardIndex = alreadyClaimed ? Math.max(0, displayStreak - 1) : Math.min(6, displayStreak);
  const nextRewardValue = dayRewards[nextRewardIndex] ?? dayRewards[0];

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
      <ScreenHeader
        kicker={copy.arena_title}
        title={copy.arena_daily_checkin}
        subtitle={t.login_every_day}
        onBack={onBack}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Streak Stage & 7-Day Escalating Path */}
        <section className="lg:col-span-7 space-y-5 min-w-0">
          <div className="xvn-stage-spotlight rounded-3xl border xvn-hairline-border p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b xvn-hairline-border">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center shrink-0">
                  <Flame size={28} className="text-amber-400" />
                </div>
                <div>
                  <p className="font-display text-4xl font-extrabold text-white leading-none tabular-nums">
                    {currentStreak}
                  </p>
                  <p className="text-xs text-gray-400 mt-1">{t.day_streak}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[11px] uppercase tracking-wider text-gray-500">{copy.rewards_next_unlock}</p>
                <p className="font-display text-xl font-extrabold text-aurevix-sky tabular-nums">
                  +{nextRewardValue.toFixed(2)} AVX
                </p>
                {alreadyClaimed && (
                  <p className="text-[11px] text-emerald-400 font-semibold inline-flex items-center gap-1 mt-0.5">
                    <Check size={12} /> {t.claimed_today}
                  </p>
                )}
              </div>
            </div>

            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400 mt-5 mb-3">
              {copy.rewards_cycle_title}
            </p>

            {/* 7-Node Stepped Progression Grid (spacious & zero squished text on 390px) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {dayRewards.map((reward, i) => {
                const day = i + 1;
                const isClaimed = day <= displayStreak;
                const isToday = day === displayStreak + 1 && !alreadyClaimed;
                const isDay7 = day === 7;
                return (
                  <div
                    key={day}
                    className={`rounded-2xl p-3 border transition-colors flex flex-col justify-between gap-2 ${
                      isDay7 ? 'col-span-2 sm:col-span-2' : ''
                    } ${
                      isClaimed
                        ? 'border-emerald-400/35 bg-emerald-500/10'
                        : isToday
                        ? 'border-aurevix-electric/65 bg-aurevix-electric/15 shadow-aurevix'
                        : 'xvn-hairline-border opacity-85'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-gray-400">
                        {t.day_short}{day}
                      </span>
                      {isClaimed ? (
                        <Check size={14} className="text-emerald-400 shrink-0" />
                      ) : (
                        <Gift size={14} className={isToday ? 'text-aurevix-sky shrink-0' : 'text-gray-400 shrink-0'} />
                      )}
                    </div>
                    <p className={`font-display text-base font-extrabold tabular-nums ${
                      isClaimed ? 'text-emerald-400' : isToday ? 'text-aurevix-sky' : 'text-white'
                    }`}>
                      +{reward.toFixed(2)} <span className="text-[11px] font-semibold opacity-80">AVX</span>
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleClaim}
            disabled={alreadyClaimed || claiming}
            className={`w-full min-h-[50px] py-3.5 rounded-2xl font-bold text-base btn-press transition-all ${
              alreadyClaimed
                ? 'border border-aurevix-silver/20 text-gray-500'
                : 'btn-aurevix-primary'
            }`}
          >
            {claiming ? t.claiming : alreadyClaimed ? t.come_back_tomorrow : t.claim_daily}
          </button>

          {error && (
            <p className="text-sm text-red-400 text-center">{error}</p>
          )}

          {result && (
            <div className="rounded-2xl p-4 text-center animate-bounce-in border border-emerald-500/35 bg-emerald-500/10">
              <Gift size={28} className="text-emerald-400 mx-auto mb-1.5" />
              <p className="numeric-display text-lg font-bold text-emerald-400">+{result.reward.toFixed(2)} AVX</p>
              <p className="text-xs text-gray-300">{t.reward_claimed.replace('{day}', String(result.rewardDay))} · {t.day_streak}: {result.streak}</p>
            </div>
          )}
        </section>

        {/* Right: Cadence Rules & Daily Claim Ledger */}
        <aside className="lg:col-span-5 space-y-6 min-w-0">
          <div className="rounded-3xl border xvn-hairline-border p-5">
            <div className="flex items-center gap-2 mb-3">
              <Calendar size={15} className="text-aurevix-sky" />
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-300">{t.how_it_works}</p>
            </div>
            <ul className="space-y-2 text-xs text-gray-400 leading-relaxed">
              <li>· {t.claim_build_streak}</li>
              <li>· {t.rewards_increase}</li>
              <li>· {t.miss_day_reset}</li>
              <li>· {t.cycle_repeats}</li>
            </ul>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400">{t.rewards_history}</h2>
              <span className="text-[11px] text-gray-500">{t.rewards_latest_claims}</span>
            </div>
            {historyLoading ? (
              <div className="py-8 flex items-center justify-center text-gray-400 border-y xvn-hairline-border">
                <Loader2 size={18} className="animate-spin text-aurevix-sky" />
              </div>
            ) : dailyHistory.length === 0 ? (
              <div className="py-8 text-center text-sm text-gray-500 border-y xvn-hairline-border">
                {t.rewards_no_history}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="xvn-divide-hairline border-y xvn-hairline-border">
                  {dailyHistory.map((transaction) => (
                    <div key={transaction.id} className="py-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Gift size={17} className="text-amber-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white">{t.rewards_daily_reward}</p>
                          <p className="text-[11px] text-gray-500 truncate">
                            {translateTransactionDescription(
                              transaction.description ? transaction.description.replace(/\bMNX\b/g, 'AVX').replace(/\bMintrix\b/gi, 'XEVION') : '',
                              t,
                              lang,
                              transaction.type,
                            )} · {formatDateTime(transaction.created_at, lang)}
                          </p>
                        </div>
                      </div>
                      <span className="text-sm font-bold text-emerald-400 tabular-nums flex-shrink-0">
                        +{formatBalance(transaction.amount)}
                      </span>
                    </div>
                  ))}
                </div>
                {historyHasMore && (
                  <button
                    type="button"
                    onClick={() => void handleLoadMore()}
                    disabled={historyLoadingMore}
                    className="w-full min-h-[44px] rounded-xl border border-aurevix-electric/40 py-2.5 text-sm font-bold text-aurevix-sky transition-colors hover:bg-aurevix-electric/10 disabled:opacity-50"
                  >
                    {historyLoadingMore ? t.rewards_loading : t.rewards_load_more}
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </PageShell>
  );
}
