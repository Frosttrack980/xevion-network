import { useState, useEffect, useCallback, useRef } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { usePlanRefreshSignal } from '@/hooks/usePlanRefreshSignal';
import { formatBalance, formatMiningRate } from '@/lib/format';
import { haptic } from '@/lib/telegram';
import { fetchInvestmentPlansResult, fetchInvestmentPlanById, purchasePlan } from '@/lib/api';
import type { InvestmentPlan } from '@/lib/supabase';
import { Pickaxe, Zap, Crown, Lock, Check, Loader2, Wallet, ArrowUp, AlertCircle, RefreshCw } from 'lucide-react';
import { useLanguage } from '@/hooks/useLanguage';
import { getPlanName, getPlanDescription } from '@/lib/planNames';
import { translateApiError } from '@/lib/localizeDynamic';
import { getPlanCardColors, resolvePlanIcon } from '@/lib/planIcons';
import { useSound } from '@/hooks/useSound';
import { PageShell } from '@/components/PageShell';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import { resolveWalletErrorMessage } from '@/lib/walletHelpers';

export function MiningScreen({ isActive = true }: { isActive?: boolean }) {
  const { profile, refresh, syncMiningRate, miningRate } = useProfile();
  const { connected, walletAddress, connect, walletError } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const [plans, setPlans] = useState<InvestmentPlan[]>([]);
  const [fallbackCurrentPlan, setFallbackCurrentPlan] = useState<InvestmentPlan | null>(null);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchaseSuccess, setPurchaseSuccess] = useState<string | null>(null);
  const hasLoadedPlansRef = useRef(false);

  const displayMined = useLiveCounter(profile?.total_mined ?? 0, miningRate, Boolean(profile && connected), profile?.last_mine_at);
  const profileId = profile?.id;
  const profilePlanId = profile?.plan_id;

  const loadPlans = useCallback(async (showSpinner = false) => {
    if (!profileId) return;
    if (showSpinner || !hasLoadedPlansRef.current) {
      setPlansLoading(true);
    }
    if (showSpinner) {
      setPlansError(null);
    }
    try {
      const result = await fetchInvestmentPlansResult(true);
      if (result.error) {
        if (!hasLoadedPlansRef.current || showSpinner) {
          setPlans([]);
          setFallbackCurrentPlan(null);
          setPlansError(t.plans_load_error);
        }
      } else {
        hasLoadedPlansRef.current = true;
        setPlansError(null);
        setPlans(result.data);
        const activeMatch = profilePlanId
          ? result.data.find((plan) => plan.id === profilePlanId) ?? null
          : null;
        if (profilePlanId && !activeMatch) {
          const currentResult = await fetchInvestmentPlanById(profilePlanId, true);
          setFallbackCurrentPlan(currentResult.data);
          if (typeof currentResult.data?.mining_rate === 'number') {
            syncMiningRate(currentResult.data.mining_rate);
          }
        } else {
          setFallbackCurrentPlan(null);
          if (typeof activeMatch?.mining_rate === 'number') {
            syncMiningRate(activeMatch.mining_rate);
          }
        }
      }
    } catch {
      if (!hasLoadedPlansRef.current || showSpinner) {
        setPlans([]);
        setFallbackCurrentPlan(null);
        setPlansError(t.plans_load_error);
      }
    } finally {
      setPlansLoading(false);
    }
  }, [profileId, profilePlanId, syncMiningRate, t.plans_load_error]);

  useEffect(() => {
    if (!profileId || !isActive) return;
    void loadPlans(!hasLoadedPlansRef.current);
  }, [profileId, isActive, loadPlans]);

  usePlanRefreshSignal(Boolean(profileId && isActive), () => {
    void loadPlans(false);
  });

  // Mining accrual is now handled globally in AppContent so it continues on every screen

  const handlePurchasePlan = async (plan: InvestmentPlan) => {
    if (!profile) return;
    if (profile.plan_id === plan.id) return;

    setPurchasing(plan.id);
    setPurchaseError(null);
    setPurchaseSuccess(null);

    const result = await purchasePlan(profile.id, plan.id, profile.tg_id);
    if (result && !result.error) {
      haptic('success');
      play('reward');
      setPurchaseSuccess(t.activated_plan.replace('{plan}', getPlanName(plan.name, lang)));
      await Promise.all([refresh(), loadPlans(false)]);
      setTimeout(() => setPurchaseSuccess(null), 3000);
    } else {
      haptic('error');
      play('error');
      setPurchaseError(result?.error ? translateApiError(result.error, t) : t.failed_activate);
      void loadPlans(false);
      setTimeout(() => setPurchaseError(null), 4000);
    }
    setPurchasing(null);
  };

  if (!profile) return null;

  const currentPlan = plans.find((p) => p.id === profile.plan_id)
    ?? (fallbackCurrentPlan && fallbackCurrentPlan.id === profile.plan_id ? fallbackCurrentPlan : undefined);
  const currentPlanPrice = currentPlan ? currentPlan.price : 0;

  // Wallet gate — must connect before mining
  if (!connected) {
    return (
      <PageShell centered>
        <div className="glass-card-cyan rounded-3xl p-8 text-center max-w-sm w-full">
          <div className="w-16 h-16 rounded-2xl bg-aurevix-electric/15 border border-aurevix-electric/30 flex items-center justify-center mx-auto mb-4">
            <Wallet size={30} className="text-aurevix-sky" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{t.connect_wallet}</h2>
          <p className="text-sm text-gray-400 mb-6">{t.connect_wallet_desc}</p>
          <button
            onClick={() => { haptic('medium'); connect(); }}
            className="w-full py-3.5 rounded-xl btn-aurevix-primary font-bold btn-press flex items-center justify-center gap-2"
          >
            <Wallet size={18} />
            {t.connect_ton_wallet}
          </button>
          {walletError && (
            <div className="mt-4 flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
              <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
              <p className="text-xs text-red-400 text-left min-w-0 break-words">{translateApiError(resolveWalletErrorMessage(walletError, t.wallet_in_use), t)}</p>
            </div>
          )}
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      {/* Title */}
      <h1 className="text-2xl font-bold gradient-text mb-1.5 text-center">{t.auto_mining}</h1>
      <p className="text-sm text-gray-400 mb-1 text-center">{t.mining_runs_247}</p>
      <p className="text-[11px] text-aurevix-sky/80 mb-6 font-mono text-center">{walletAddress?.slice(0, 10)}...{walletAddress?.slice(-6)}</p>

      {/* Live balance counter */}
      <div className="glass-card-cyan rounded-3xl p-5 mb-5 w-full relative overflow-hidden">
        <div className="absolute -top-12 -right-12 w-36 h-36 rounded-full bg-aurevix-electric/15 blur-3xl pointer-events-none" />
        <div className="relative text-center">
          <p className="text-xs text-gray-400 mb-1">{t.total_mined}</p>
          <div className="inline-flex flex-wrap items-baseline justify-center gap-x-2 gap-y-0.5 max-w-full">
            <span className="numeric-display font-display text-[clamp(1.75rem,8vw,2.25rem)] leading-tight font-bold text-white glow-aurevix tabular-nums break-all">{formatBalance(displayMined)}</span>
            <span className="text-sm text-aurevix-sky font-bold tracking-wider flex-shrink-0">AVX</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="numeric-display text-[11px] text-gray-400 tabular-nums">
              {t.mining_at} {formatMiningRate(miningRate)} {t.avx_per_hr}
            </span>
          </div>
        </div>
      </div>

      {/* Current plan + stats */}
      <div className="grid grid-cols-2 gap-3 w-full mb-4">
        <div className="glass-card-cyan rounded-2xl p-3.5 text-center min-w-0 overflow-hidden">
          <Zap size={18} className="text-aurevix-electric mx-auto mb-1" />
          <p className="numeric-display text-xs font-bold text-white tabular-nums truncate">{formatMiningRate(miningRate)}</p>
          <p className="text-[10px] text-gray-500 mt-0.5 truncate">{t.mnx_per_hour}</p>
        </div>
        <div className="glass-card rounded-2xl p-3.5 text-center min-w-0 overflow-hidden">
          <Crown size={18} className="text-amber-400 mx-auto mb-1" />
          <p className="text-xs font-bold text-white truncate">
            {currentPlan
              ? getPlanName(currentPlan.name, lang)
              : profile.plan_id && plansLoading
                ? '...'
                : profile.plan_id && plansError
                  ? '—'
                  : t.free}
          </p>
          <p className="text-[10px] text-gray-500 mt-0.5 truncate">{t.plan}</p>
        </div>
      </div>

      {/* AUREVIX Mining Core animation */}
      <div className="relative w-40 h-40 mb-5 mx-auto flex items-center justify-center">
        <div className="absolute inset-0 rounded-full bg-aurevix-electric/15 blur-2xl animate-pulse-slow" />
        <div className="absolute inset-2 rounded-full border-2 border-dashed border-aurevix-electric/35 animate-spin-slow" />
        <div className="absolute inset-6 rounded-full border border-aurevix-silver/25 animate-spin-slow" style={{ animationDirection: 'reverse' }} />
        <div className="absolute inset-8 rounded-full mining-core-orb flex items-center justify-center shadow-aurevix">
          <Pickaxe size={44} className="mining-core-icon" />
        </div>
      </div>

      {/* Purchase feedback */}
      {purchaseError && (
        <div className="w-full bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2 mb-3 text-center animate-slide-up">
          <p className="text-xs text-red-400">{purchaseError}</p>
        </div>
      )}
      {purchaseSuccess && (
        <div className="w-full bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-4 py-2 mb-3 text-center animate-bounce-in">
          <p className="text-xs text-emerald-400 flex items-center justify-center gap-1">
            <Check size={14} /> {purchaseSuccess}
          </p>
        </div>
      )}

      {/* Investment Plans */}
      <div className="w-full mt-2">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-gray-300">{t.mining_plans}</h2>
          <span className="text-[10px] text-gray-500">{t.upgrade_faster}</span>
        </div>

        {plansLoading && (
          <div className="glass-card rounded-2xl p-6 text-center">
            <Loader2 size={22} className="text-aurevix-sky animate-spin mx-auto mb-2" />
            <p className="text-sm text-gray-400">{t.loading_plans}</p>
          </div>
        )}

        {!plansLoading && plansError && (
          <div className="glass-card rounded-2xl p-6 text-center border border-red-500/20">
            <AlertCircle size={26} className="text-red-400 mx-auto mb-2" />
            <p className="text-sm text-red-300 mb-4">{plansError}</p>
            <button
              type="button"
              onClick={() => void loadPlans()}
              className="btn-aurevix-primary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 btn-press"
            >
              <RefreshCw size={14} /> {t.retry}
            </button>
          </div>
        )}

        {!plansLoading && !plansError && plans.length === 0 && (
          <div className="glass-card rounded-2xl p-6 text-center">
            <div className="w-12 h-12 rounded-xl bg-aurevix-electric/10 border border-aurevix-electric/20 flex items-center justify-center mx-auto mb-3">
              <Pickaxe size={22} className="text-aurevix-sky" />
            </div>
            <p className="text-sm font-semibold text-white mb-1">{t.no_plans_title}</p>
            <p className="text-xs text-gray-400 mb-4">{t.no_plans_desc}</p>
            <button
              type="button"
              onClick={() => void loadPlans()}
              className="px-4 py-2 rounded-xl border border-aurevix-silver/20 text-xs font-semibold text-aurevix-sky hover:border-aurevix-electric/40 inline-flex items-center gap-1.5 btn-press"
            >
              <RefreshCw size={14} /> {t.retry}
            </button>
          </div>
        )}

        <div className="space-y-2.5">
          {plans.map((plan) => {
            const Icon = resolvePlanIcon(plan.icon, plan.name, plan.sort_order);
            const colors = getPlanCardColors(plan.name);
            const isCurrent = profile.plan_id === plan.id;
            const canAfford = plan.price === 0 || profile.ton_balance >= plan.price;
            const isPurchasing = purchasing === plan.id;
            const isLowerOrEqualTier = plan.price > 0 && plan.price <= currentPlanPrice && !isCurrent;

            return (
              <div
                key={plan.id}
                className={`rounded-2xl p-3.5 flex items-center justify-between gap-2 border transition-all ${
                  isCurrent
                    ? 'glass-card-cyan border-aurevix-electric/50 shadow-aurevix'
                    : isLowerOrEqualTier
                    ? 'glass-card border-gray-600/35 opacity-85'
                    : `glass-card ${colors.border}`
                }`}
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className={`w-11 h-11 rounded-xl ${colors.bg} flex items-center justify-center flex-shrink-0`}>
                    <Icon size={20} className={colors.text} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-semibold text-white truncate">{getPlanName(plan.name, lang)}</p>
                      {isCurrent && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-bold flex items-center gap-0.5 shrink-0">
                          <Check size={10} /> {t.active}
                        </span>
                      )}
                      {isLowerOrEqualTier && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-gray-600/20 text-gray-500 font-bold flex items-center gap-0.5 shrink-0">
                          <Lock size={10} /> {t.locked}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-gray-500 truncate">{getPlanDescription(plan.description, lang)}</p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                      <span className="numeric-display text-[10px] text-aurevix-sky font-mono tabular-nums">{formatMiningRate(plan.mining_rate * 24)} {t.avx_per_daily}</span>
                      {plan.daily_roi > 0 && (
                        <span className="numeric-display text-[10px] text-amber-400 tabular-nums">{plan.daily_roi}% {t.daily_roi}</span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => handlePurchasePlan(plan)}
                  disabled={isCurrent || isPurchasing || isLowerOrEqualTier || (!canAfford && plan.price > 0)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold btn-press flex-shrink-0 ${
                    isCurrent
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : isLowerOrEqualTier
                      ? 'bg-gray-600/20 text-gray-400'
                      : !canAfford && plan.price > 0
                      ? 'bg-navy-100 text-gray-500 border border-aurevix-silver/15'
                      : 'btn-aurevix-primary'
                  }`}
                >
                  {isCurrent ? (
                    <span className="flex items-center gap-1"><Check size={12} /> {t.active}</span>
                  ) : isLowerOrEqualTier ? (
                    <span className="flex items-center gap-1"><Lock size={12} /></span>
                  ) : isPurchasing ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : plan.price === 0 ? (
                    <span className="flex items-center gap-1">{t.free}</span>
                  ) : !canAfford ? (
                    <span className="flex items-center gap-1 tabular-nums"><Lock size={12} /> {plan.price}</span>
                  ) : (
                    <span className="flex items-center gap-1 tabular-nums"><ArrowUp size={12} /> {plan.price}</span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-[11px] text-gray-600 text-center mt-4 max-w-sm">{t.mining_desc}</p>
    </PageShell>
  );
}
