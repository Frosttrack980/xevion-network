import { useEffect, useState } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { claimDailyReward, fetchTransactions } from '@/lib/api';
import { formatBalance, formatDateTime, getAppDateKey, isSameUtcDay } from '@/lib/format';
import { translateApiError, translateTransactionDescription } from '@/lib/localizeDynamic';
import { haptic } from '@/lib/telegram';
import { Flame, Gift, Check, Calendar } from 'lucide-react';
import type { Transaction } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';
import { AvxMark } from '@/components/xevion/AssetMark';
import { XevionLoader } from '@/components/xevion/XevionLoader';
import { AnimatedCheck, KineticBurst } from '@/components/xevion/KineticBurst';
import { useAnimatedNumber } from '@/hooks/useAnimatedNumber';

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

  const animatedStreak = Math.round(useAnimatedNumber(profile?.daily_streak ?? 0, 500));
  const animatedReward = useAnimatedNumber(result?.reward ?? 0, 520);

  if (!profile) return null;

  const today = getAppDateKey();
  const alreadyClaimed = isSameUtcDay(claimedTodayDate) || isSameUtcDay(profile.last_daily_claim);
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Streak Vault & 7-Day Escalating Matrix */}
        <section className="lg:col-span-7 space-y-5 min-w-0 xvn-stagger-1">
          <div className="xvn-desk-panel rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b xvn-hairline-border">
              <div className="flex items-center gap-4">
                <div className="relative w-12 h-12 rounded-2xl bg-amber-400/10 border border-amber-400/30 flex items-center justify-center shrink-0">
                  {!alreadyClaimed && (
                    <span className="absolute -inset-1 rounded-2xl border border-amber-400/45 xvn-energy-ring pointer-events-none" />
                  )}
                  <Flame size={24} className={`text-amber-400 ${!alreadyClaimed ? 'xvn-nexus-pulse' : ''}`} />
                </div>
                <div>
                  <p className="font-display text-3xl sm:text-4xl font-extrabold text-white leading-none tabular-nums">
                    {animatedStreak}
                  </p>
                  <p className="xvn-kicker-label mt-1.5">{t.day_streak}</p>
                </div>
              </div>
              <div className="pl-4 border-l xvn-hairline-border text-right">
                <p className="xvn-kicker-label">{copy.rewards_next_unlock}</p>
                <div className="flex items-center justify-end gap-1.5 mt-1">
                  <AvxMark size={15} />
                  <p className="font-mono text-lg font-extrabold text-xvn-volt tabular-nums">
                    +{nextRewardValue.toFixed(2)} AVX
                  </p>
                </div>
                {alreadyClaimed && (
                  <p className="text-[11px] text-emerald-400 font-semibold inline-flex items-center gap-1 mt-0.5">
                    <Check size={12} /> {t.claimed_today}
                  </p>
                )}
              </div>
            </div>

            <p className="xvn-kicker-label mt-5 mb-3">
              {copy.rewards_cycle_title}
            </p>

            {/* 7-Day Escalating Cadence Matrix */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {dayRewards.map((reward, i) => {
                const day = i + 1;
                const isClaimed = day <= displayStreak;
                const isToday = day === displayStreak + 1 && !alreadyClaimed;
                const isDay7 = day === 7;
                return (
                  <div
                    key={day}
                    className={`relative rounded-xl p-3 border transition-all duration-150 flex flex-col justify-between gap-2 xvn-stagger-${day} ${
                      isDay7 ? 'col-span-2 sm:col-span-2' : ''
                    } ${
                      isClaimed
                        ? 'border-emerald-400/35 bg-emerald-500/10'
                        : isToday
                        ? 'border-xvn-teal/70 bg-xvn-teal/15 shadow-xvn xvn-sweep-bar'
                        : 'xvn-desk-inset opacity-85'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-gray-400">
                        {t.day_short}{day}
                      </span>
                      {isClaimed ? (
                        <Check size={14} className="text-emerald-400 shrink-0" />
                      ) : (
                        <Gift size={14} className={isToday ? 'text-xvn-volt shrink-0 xvn-nexus-pulse' : 'text-gray-400 shrink-0'} />
                      )}
                    </div>
                    <p className={`font-mono text-sm sm:text-base font-extrabold tabular-nums ${
                      isClaimed ? 'text-emerald-400' : isToday ? 'text-xvn-volt' : 'text-white'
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
            className={`w-full min-h-[50px] py-3.5 rounded-xl font-bold text-base btn-press transition-all flex items-center justify-center gap-2 ${
              alreadyClaimed
                ? 'btn-xvn-secondary text-gray-500 cursor-not-allowed'
                : 'btn-xvn-primary'
            }`}
          >
            {claiming && <XevionLoader size="xs" tone="on-accent" />}
            <span>{claiming ? t.claiming : alreadyClaimed ? t.come_back_tomorrow : t.claim_daily}</span>
          </button>

          {error && (
            <p className="text-sm text-red-400 text-center xvn-shake">{error}</p>
          )}

          {result && (
            <div className="relative overflow-visible rounded-xl p-5 text-center xvn-pop-in border border-emerald-500/45 bg-emerald-500/12">
              <KineticBurst active={Boolean(result)} tone="emerald" size={140} />
              <div className="relative z-10 flex flex-col items-center">
                <div className="w-11 h-11 rounded-full bg-emerald-500/20 border border-emerald-400/45 flex items-center justify-center mb-2">
                  <AnimatedCheck size={24} />
                </div>
                <p className="numeric-display font-mono text-xl font-extrabold text-emerald-400 tabular-nums">
                  +{animatedReward.toFixed(2)} AVX
                </p>
                <p className="text-xs text-gray-300 mt-1">
                  {t.reward_claimed.replace('{day}', String(result.rewardDay))} · {t.day_streak}: {result.streak}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Right 5 Cols: Cadence Rules & Claim History Ledger */}
        <aside className="lg:col-span-5 space-y-5 min-w-0 xvn-stagger-2">
          <div className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b xvn-hairline-border flex items-center gap-2">
              <Calendar size={14} className="text-xvn-volt" />
              <p className="xvn-kicker-label">{t.how_it_works}</p>
            </div>
            <ul className="xvn-divide-hairline text-xs text-gray-400 leading-relaxed">
              <li className="px-4 py-3">{t.claim_build_streak}</li>
              <li className="px-4 py-3">{t.rewards_increase}</li>
              <li className="px-4 py-3">{t.miss_day_reset}</li>
              <li className="px-4 py-3">{t.cycle_repeats}</li>
            </ul>
          </div>

          <div className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b xvn-hairline-border flex flex-wrap items-center justify-between gap-2">
              <h2 className="xvn-kicker-label">{t.rewards_history}</h2>
              <span className="text-[11px] font-mono text-gray-500">{t.rewards_latest_claims}</span>
            </div>
            {historyLoading ? (
              <div className="py-10 flex items-center justify-center text-gray-400">
                <XevionLoader size="sm" />
              </div>
            ) : dailyHistory.length === 0 ? (
              <div className="py-10 text-center text-sm text-gray-500">
                {t.rewards_no_history}
              </div>
            ) : (
              <div>
                <div className="xvn-divide-hairline">
                  {dailyHistory.map((transaction) => (
                    <div key={transaction.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg xvn-desk-inset flex items-center justify-center shrink-0">
                          <Gift size={15} className="text-amber-400" />
                        </div>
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
                      <span className="font-mono text-xs sm:text-sm font-bold text-emerald-400 tabular-nums flex-shrink-0">
                        +{formatBalance(transaction.amount)} AVX
                      </span>
                    </div>
                  ))}
                </div>
                {historyHasMore && (
                  <div className="p-3 border-t xvn-hairline-border">
                    <button
                      type="button"
                      onClick={() => void handleLoadMore()}
                      disabled={historyLoadingMore}
                      className="w-full min-h-[44px] rounded-lg btn-xvn-secondary py-2 text-xs font-bold text-xvn-volt"
                    >
                      {historyLoadingMore ? t.rewards_loading : t.rewards_load_more}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </PageShell>
  );
}
