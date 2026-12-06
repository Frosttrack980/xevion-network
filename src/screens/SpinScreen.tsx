import { useEffect, useMemo, useRef, useState } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useInterval } from '@/hooks/useInterval';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { processSpin, fetchSpinHistory, fetchTotalSpinCount, fetchSpinPrizesResult, fetchClaimableBonusGrants, claimBonusSpinGrant, expireBonusSpins, type BonusSpinClaimState } from '@/lib/api';
import { haptic } from '@/lib/telegram';
import { getAppDateKey, getLocaleTag } from '@/lib/format';
import { formatCountdownLocalized, translateApiError } from '@/lib/localizeDynamic';
import { AlertCircle, CheckCircle2, Clock3, Gift, LoaderCircle, Sparkles, Timer } from 'lucide-react';
import type { SpinHistory, SpinPrize } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';

const WHEEL_COLORS = [
  '#0D9488', '#F59E0B', '#0F766E', '#6366F1', '#14B8A6',
  '#0284C7', '#10B981', '#D97706', '#0EA5E9', '#475569',
];

const HISTORY_PAGE_SIZE = 5;

const FALLBACK_PRIZES: SpinPrize[] = [
  { id: 'f0', prize_value: 0.05, label: '0.05 AVX', prize_order: 0, color: WHEEL_COLORS[0], is_active: true, probability: 30 },
  { id: 'f1', prize_value: 0.10, label: '0.10 AVX', prize_order: 1, color: WHEEL_COLORS[1], is_active: true, probability: 25 },
  { id: 'f2', prize_value: 0.25, label: '0.25 AVX', prize_order: 2, color: WHEEL_COLORS[2], is_active: true, probability: 15 },
  { id: 'f3', prize_value: 0.50, label: '0.50 AVX', prize_order: 3, color: WHEEL_COLORS[3], is_active: true, probability: 10 },
  { id: 'f4', prize_value: 1.00, label: '1.00 AVX', prize_order: 4, color: WHEEL_COLORS[4], is_active: true, probability: 8 },
  { id: 'f5', prize_value: 2.00, label: '2.00 AVX', prize_order: 5, color: WHEEL_COLORS[5], is_active: true, probability: 5 },
  { id: 'f6', prize_value: 5.00, label: '5.00 AVX', prize_order: 6, color: WHEEL_COLORS[6], is_active: true, probability: 4 },
  { id: 'f7', prize_value: 10.00, label: '10.00 AVX', prize_order: 7, color: WHEEL_COLORS[7], is_active: true, probability: 2 },
  { id: 'f8', prize_value: 25.00, label: '25.00 AVX', prize_order: 8, color: WHEEL_COLORS[8], is_active: true, probability: 0.8 },
  { id: 'f9', prize_value: 50.00, label: '50.00 AVX', prize_order: 9, color: WHEEL_COLORS[9], is_active: true, probability: 0.2 },
];

function formatPrize(value: number): string {
  return value.toFixed(4);
}

function formatWheelValue(value: number): string {
  return formatPrize(value);
}

function formatPrizeLabel(value: number): string {
  return `${formatPrize(value)} AVX`;
}

function polarPoint(cx: number, cy: number, radius: number, angle: number): [number, number] {
  const radians = (angle - 90) * Math.PI / 180;
  return [cx + radius * Math.cos(radians), cy + radius * Math.sin(radians)];
}

function segmentPath(index: number, total: number): string {
  const startAngle = index * (360 / total);
  const endAngle = (index + 1) * (360 / total);
  const [startX, startY] = polarPoint(50, 50, 47, startAngle);
  const [endX, endY] = polarPoint(50, 50, 47, endAngle);
  return `M 50 50 L ${startX} ${startY} A 47 47 0 0 1 ${endX} ${endY} Z`;
}

export function SpinScreen({ onBack, isActive }: { onBack: () => void; isActive: boolean }) {
  const { profile, refresh } = useProfile();
  const { t, lang } = useLanguage();
  const { play, startSpin, stopSpin } = useSound();
  const copy = getXevionCopy(lang);
  const spinTimeoutRef = useRef<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prizes, setPrizes] = useState<SpinPrize[]>(FALLBACK_PRIZES);
  const [history, setHistory] = useState<SpinHistory[]>([]);
  const [totalSpins, setTotalSpins] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [bonusClaim, setBonusClaim] = useState<BonusSpinClaimState | null>(null);
  const [claimingGrantId, setClaimingGrantId] = useState<string | null>(null);
  const [bonusClaimMsg, setBonusClaimMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useInterval(() => setNow(Date.now()), isActive && bonusClaim ? 1000 : null);

  useEffect(() => {
    void fetchSpinPrizesResult().then(({ data }) => {
      if (data.length > 0) setPrizes(data);
    });
  }, []);

  useEffect(() => {
    if (!profile) return;

    let active = true;
    setHistory([]);
    setHistoryError(null);
    setHistoryLoading(true);

    fetchSpinHistory(profile.id, profile.tg_id, HISTORY_PAGE_SIZE, 0).then((response) => {
      if (!active) return;
      setHistory(response.data);
      setHistoryHasMore(response.data.length === HISTORY_PAGE_SIZE);
      setHistoryError(response.error);
      setHistoryLoading(false);
    });

    fetchTotalSpinCount(profile.id, profile.tg_id).then((response) => {
      if (active && !response.error) setTotalSpins(response.data);
    });

    return () => {
      active = false;
    };
  }, [profile?.id, profile?.tg_id]);

  useEffect(() => {
    if (!profile || !isActive) return;
    let active = true;
    fetchTotalSpinCount(profile.id, profile.tg_id).then((response) => {
      if (active && !response.error) setTotalSpins(response.data);
    });
    return () => { active = false; };
  }, [isActive, profile?.id, profile?.tg_id]);

  const wheelSegments = useMemo(
    () => [...prizes].sort((a, b) => a.prize_order - b.prize_order),
    [prizes],
  );

  useEffect(() => () => { if (spinTimeoutRef.current) clearTimeout(spinTimeoutRef.current); stopSpin(); }, [stopSpin]);

  useEffect(() => {
    if (!profile || !isActive) return;
    void refresh();
  }, [isActive, profile?.id, profile?.tg_id, refresh]);

  useEffect(() => {
    if (!profile || !isActive) return;
    let active = true;
    fetchClaimableBonusGrants(profile.id, profile.tg_id).then((res) => {
      if (!active) return;
      setBonusClaim(res.data);
      if (res.data) {
        const expiredGrants = res.data.claimable.filter((g) => g.claim_deadline && new Date(g.claim_deadline) < new Date());
        if (expiredGrants.length > 0) {
          void expireBonusSpins(profile.id, profile.tg_id).then((expireRes) => {
            if (expireRes.error || !active) return;
            fetchClaimableBonusGrants(profile.id, profile.tg_id).then((refreshed) => {
              if (active) setBonusClaim(refreshed.data);
            });
          });
        }
      }
    });
    return () => { active = false; };
  }, [isActive, profile?.id, profile?.tg_id, profile?.bonus_spins]);

  if (!profile) return null;

  const today = getAppDateKey();
  const alreadySpun = profile.last_spin_at === today;
  const bonusSpins = profile.bonus_spins ?? 0;
  const canSpin = !alreadySpun || bonusSpins > 0;
  const segmentAngle = 360 / wheelSegments.length;

  const loadMoreHistory = async () => {
    if (!profile || historyLoading || !historyHasMore) return;

    setHistoryLoading(true);
    setHistoryError(null);
    const response = await fetchSpinHistory(profile.id, profile.tg_id, HISTORY_PAGE_SIZE, history.length);
    setHistory((current) => [...current, ...response.data]);
    setHistoryHasMore(response.data.length === HISTORY_PAGE_SIZE);
    setHistoryError(response.error);
    setHistoryLoading(false);
  };

  const handleClaimBonus = async (grantId: string) => {
    if (!profile || claimingGrantId) return;
    setClaimingGrantId(grantId);
    setBonusClaimMsg(null);
    const res = await claimBonusSpinGrant(profile.id, profile.tg_id, grantId);
    setClaimingGrantId(null);
    if (res.error) {
      haptic('error');
      setBonusClaimMsg({ type: 'error', text: translateApiError(res.error, t) });
    } else {
      haptic('success');
      play('reward');
      setBonusClaimMsg({ type: 'success', text: t.bonus_claimed_success.replace('{count}', String(res.claimedAmount ?? 0)) });
      await refresh();
    }
    const refreshed = await fetchClaimableBonusGrants(profile.id, profile.tg_id);
    setBonusClaim(refreshed.data);
    window.setTimeout(() => setBonusClaimMsg(null), 4000);
  };

  const handleSpin = async () => {
    if (!canSpin || spinning) return;

    setSpinning(true);
    setError(null);
    setResult(null);

    const data = await processSpin(profile.id, profile.tg_id);
    if (data && !data.error && typeof data.prize === 'number' && typeof data.index === 'number') {
      haptic('success');
      startSpin();
      const desiredFinal = (360 - data.index * segmentAngle - segmentAngle / 2) % 360;
      setRotation((current) => {
        const currentMod = ((current % 360) + 360) % 360;
        let delta = desiredFinal - currentMod;
        if (delta < 0) delta += 360;
        return current + 360 * 5 + delta;
      });

      spinTimeoutRef.current = window.setTimeout(async () => {
        spinTimeoutRef.current = null;
        stopSpin();
        setResult(data.prize);
        setSpinning(false);
        play('reward');
        await refresh();
        const [updatedHistory, updatedTotal] = await Promise.all([
          fetchSpinHistory(profile.id, profile.tg_id, HISTORY_PAGE_SIZE, 0),
          fetchTotalSpinCount(profile.id, profile.tg_id),
        ]);
        setHistory(updatedHistory.data);
        if (!updatedTotal.error) setTotalSpins(updatedTotal.data);
        setHistoryHasMore(updatedHistory.data.length === HISTORY_PAGE_SIZE);
        setHistoryError(updatedHistory.error);
      }, 4000);
      return;
    }

    haptic('error');
    play('error');
    setError(data?.error ? translateApiError(data.error, t) : t.failed_spin);
    setSpinning(false);
  };

  return (
    <PageShell>
      <ScreenHeader
        kicker={copy.arena_title}
        title={copy.arena_pulse_wheel}
        subtitle={t.one_free_spin}
        onBack={onBack}
        rightSlot={
          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="text-gray-400">{t.total_spins} <strong className="text-aurevix-sky tabular-nums">{totalSpins}</strong></span>
            {bonusSpins > 0 && (
              <span className="text-gray-400">· {t.bonus_spins} <strong className="text-emerald-400 tabular-nums">{bonusSpins}</strong></span>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Rotary Pedestal Stage & Spin CTA */}
        <div className="lg:col-span-7 flex flex-col items-center min-w-0">
          {bonusClaim && bonusClaim.claimable.length > 0 && (
            <div className="w-full mb-5 rounded-2xl border border-amber-400/40 bg-amber-400/5 p-4">
              <div className="flex items-center gap-2 mb-2">
                <Sparkles size={16} className="text-amber-400" />
                <h3 className="text-sm font-bold text-white">{t.claim_bonus}</h3>
              </div>
              <div className="space-y-2">
                {bonusClaim.claimable.map((grant) => {
                  const deadlineMs = grant.claim_deadline ? new Date(grant.claim_deadline).getTime() - now : null;
                  const urgent = deadlineMs !== null && deadlineMs < 3600000;
                  return (
                    <button
                      key={grant.id}
                      type="button"
                      onClick={() => void handleClaimBonus(grant.id)}
                      disabled={claimingGrantId === grant.id}
                      className="w-full min-h-[44px] flex items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-navy-100/70 px-3 py-2.5 text-left btn-press disabled:opacity-50"
                    >
                      <div className="min-w-0">
                        <p className="numeric-display text-sm font-bold text-amber-400">+{grant.amount} {t.bonus_spins_unit}</p>
                        {grant.claim_deadline && (
                          <p className={`text-[10px] flex items-center gap-1 mt-0.5 ${urgent ? 'text-red-400' : 'text-gray-400'}`}>
                            <Timer size={10} />
                            {deadlineMs !== null && deadlineMs > 0
                              ? t.claim_deadline_remaining.replace('{time}', formatCountdownLocalized(deadlineMs, t))
                              : t.bonus_expired}
                          </p>
                        )}
                        {grant.reason && <p className="text-[10px] text-gray-500 mt-0.5 truncate">{grant.reason}</p>}
                      </div>
                      <span className="flex-shrink-0 text-xs font-bold text-amber-400">
                        {claimingGrantId === grant.id ? t.claiming_bonus : t.claim_bonus}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {bonusClaimMsg && (
            <div className={`w-full rounded-xl p-3 mb-4 text-center text-sm font-semibold ${bonusClaimMsg.type === 'error' ? 'bg-red-500/10 border border-red-500/20 text-red-300' : 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-400'} animate-bounce-in`}>
              {bonusClaimMsg.text}
            </div>
          )}

          {/* Spotlight Wheel Stage */}
          <div className="w-full xvn-stage-spotlight xvn-telemetry-grid rounded-3xl border xvn-hairline-border py-8 px-4 flex flex-col items-center mb-5">
            <div className="relative w-[min(82vw,340px)] aspect-square">
              <div className="absolute inset-0 rounded-full border-2 border-aurevix-electric shadow-aurevix-lg bg-navy-300 p-1.5">
                <div
                  className="wheel-transition w-full h-full rounded-full"
                  style={{ transform: `rotate(${rotation}deg)` }}
                >
                  <svg viewBox="0 0 100 100" className="w-full h-full" role="img" aria-label={t.spin_wheel_aria}>
                    <circle cx="50" cy="50" r="48" fill="#080B10" />
                    {wheelSegments.map((prize, index) => {
                      const middleAngle = index * segmentAngle + segmentAngle / 2;
                      const [labelX, labelY] = polarPoint(50, 50, 30, middleAngle);
                      return (
                        <g key={prize.id}>
                          <path d={segmentPath(index, wheelSegments.length)} fill={WHEEL_COLORS[index] ?? prize.color} stroke="#080B10" strokeWidth="0.8" />
                          <text x={labelX} y={labelY} textAnchor="middle" dominantBaseline="middle" fontSize="4.2" fontWeight="800" fill="white" stroke="#080B10" strokeWidth="0.35" paintOrder="stroke">
                            {formatWheelValue(prize.prize_value)}
                          </text>
                        </g>
                      );
                    })}
                    <circle cx="50" cy="50" r="46.5" fill="none" stroke="#CBD5E1" strokeWidth="0.8" opacity="0.85" />
                  </svg>
                </div>
              </div>

              <div className="absolute -top-1 left-1/2 -translate-x-1/2 z-20">
                <div className="w-0 h-0 border-l-[15px] border-r-[15px] border-t-[26px] border-l-transparent border-r-transparent border-t-aurevix-sky" />
              </div>

              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-10 w-24 h-24 rounded-full spin-wheel-hub shadow-aurevix flex items-center justify-center">
                <span className="font-display text-sm font-extrabold tracking-wider text-on-accent">{t.spin_label}</span>
              </div>
            </div>
          </div>

          {result !== null && (
            <div className="w-full rounded-2xl p-4 sm:p-5 mb-5 text-center border border-aurevix-electric/50 bg-emerald-500/10 animate-bounce-in">
              <div className="flex items-center justify-center gap-3">
                <Gift size={32} className="text-emerald-400 flex-shrink-0" />
                <div>
                  <p className="font-display text-xl sm:text-2xl font-extrabold text-emerald-400">{t.congratulations}</p>
                  <p className="numeric-display text-sm sm:text-base font-bold text-white mt-0.5">{t.won_mnx.replace('{amount}', formatPrize(result))}</p>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleSpin}
            disabled={!canSpin || spinning}
            className={`w-full min-h-[50px] py-3.5 rounded-2xl font-extrabold text-base btn-press transition-all flex items-center justify-center ${
              !canSpin || spinning
                ? 'border border-aurevix-silver/20 text-gray-500'
                : 'btn-aurevix-primary'
            }`}
          >
            {spinning ? t.spinning : !canSpin ? t.come_back_tomorrow : alreadySpun && bonusSpins > 0 ? t.spin_now_bonus.replace('{count}', String(bonusSpins)) : t.spin_now}
          </button>

          {error && <p className="text-sm text-red-400 text-center mt-3">{error}</p>}
        </div>

        {/* Right: Prize Spectrum Matrix & Spin History */}
        <aside className="lg:col-span-5 space-y-6 min-w-0">
          <section className="possible-prizes-section w-full rounded-3xl border xvn-hairline-border p-4 sm:p-5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400 mb-3">{t.possible_prizes}</h2>
            <div className="grid grid-cols-5 lg:grid-cols-2 gap-1.5 sm:gap-2.5">
              {wheelSegments.map((prize, index) => (
                <div
                  key={prize.id}
                  className="possible-prize-card min-w-0 overflow-hidden rounded-lg px-1 py-2 sm:rounded-xl sm:px-2.5 sm:py-2.5 text-center border border-white/20 shadow-lg"
                  style={{ background: `linear-gradient(145deg, ${WHEEL_COLORS[index]} 0%, #080B10 125%)` }}
                  aria-label={formatPrizeLabel(prize.prize_value)}
                >
                  <p className="numeric-display text-[10px] sm:text-xs leading-tight font-extrabold" style={{ color: '#FFFFFF', textShadow: '0 1px 2px rgba(8, 11, 16, 0.85)' }}>
                    {formatPrize(prize.prize_value)}
                    <span className="block lg:inline lg:ml-1 text-[8px] sm:text-[10px] font-bold opacity-85">AVX</span>
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="w-full">
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400">{t.spin_history}</h2>
              {history.length > 0 && <span className="text-[10px] text-gray-500">{t.latest_spins}</span>}
            </div>

            {historyLoading && history.length === 0 && (
              <div className="flex items-center justify-center gap-2 py-6 text-sm text-gray-300 border-y xvn-hairline-border">
                <LoaderCircle size={18} className="animate-spin text-aurevix-sky" />
                {t.loading_history}
              </div>
            )}

            {!historyLoading && historyError && history.length === 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-300">
                <AlertCircle size={18} className="flex-shrink-0" />
                {translateApiError(historyError, t)}
              </div>
            )}

            {!historyLoading && !historyError && history.length === 0 && (
              <p className="py-5 text-center text-sm text-gray-400 border-y xvn-hairline-border">{t.no_spin_history}</p>
            )}

            {history.length > 0 && (
              <div className="space-y-3">
                <div className="xvn-divide-hairline border-y xvn-hairline-border">
                  {history.map((spin) => (
                    <div key={spin.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="numeric-display text-sm font-extrabold text-emerald-400">{formatPrize(spin.prize_amount)} AVX</p>
                          {spin.is_bonus && (
                            <span className="text-[10px] font-bold text-amber-300">
                              · {t.bonus_spin}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-400">
                          <span>{new Date(spin.spun_at).toLocaleDateString(getLocaleTag(lang))}</span>
                          <span>{new Date(spin.spun_at).toLocaleTimeString(getLocaleTag(lang), { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      </div>
                      <span className={`flex flex-shrink-0 items-center gap-1 text-[11px] font-bold ${
                        spin.reward_status === 'credited' ? 'text-aurevix-sky' : spin.reward_status === 'pending' ? 'text-amber-400' : 'text-red-400'
                      }`}>
                        {spin.reward_status === 'credited' ? <CheckCircle2 size={15} /> : spin.reward_status === 'failed' ? <AlertCircle size={15} /> : <Clock3 size={15} />}
                        {spin.reward_status === 'credited' ? t.credited : spin.reward_status === 'pending' ? t.pending : t.failed}
                      </span>
                    </div>
                  ))}
                </div>

                {historyHasMore && (
                  <button
                    type="button"
                    onClick={loadMoreHistory}
                    disabled={historyLoading}
                    className="w-full min-h-[44px] rounded-xl border border-aurevix-electric/40 py-2.5 text-sm font-bold text-aurevix-sky transition-colors hover:bg-aurevix-electric/10 disabled:opacity-50"
                  >
                    {historyLoading ? t.loading_dots : t.load_more}
                  </button>
                )}

                {historyError && <p className="text-center text-xs text-red-300">{translateApiError(historyError, t)}</p>}
              </div>
            )}
          </section>
        </aside>
      </div>
    </PageShell>
  );
}
