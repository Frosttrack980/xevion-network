import { useState, useEffect, useCallback, useRef } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { usePlanRefreshSignal } from '@/hooks/usePlanRefreshSignal';
import { formatBalance, formatMiningRate } from '@/lib/format';
import { haptic } from '@/lib/telegram';
import { fetchInvestmentPlansResult, fetchInvestmentPlanById, purchasePlan } from '@/lib/api';
import type { InvestmentPlan } from '@/lib/supabase';
import {
  Lock,
  Check,
  Wallet,
  ArrowUp,
  AlertCircle,
  RefreshCw,
  Activity,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import { useInterval } from '@/hooks/useInterval';
import { useLanguage } from '@/hooks/useLanguage';
import { getNodeTierCode, getNodeTierName, getPlanDescription } from '@/lib/planNames';
import { translateApiError } from '@/lib/localizeDynamic';
import { getPlanCardColors, resolveComputeNodeIcon, resolvePlanIcon } from '@/lib/planIcons';
import { useSound } from '@/hooks/useSound';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import { resolveWalletErrorMessage } from '@/lib/walletHelpers';
import { getXevionCopy } from '@/lib/xevionCopy';
import { OrbitalComputeCore } from '@/components/xevion/OrbitalComputeCore';
import { XevionLoader } from '@/components/xevion/XevionLoader';
import { AnimatedCheck, KineticBurst } from '@/components/xevion/KineticBurst';

type NodeTab = 'core' | 'tiers' | 'protocol';

export function MiningScreen({ isActive = true }: { isActive?: boolean }) {
  const { profile, refresh, syncMiningRate, miningRate } = useProfile();
  const { connected, walletAddress, connect, walletError } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
  const [activeTab, setActiveTab] = useState<NodeTab>('core');
  const [plans, setPlans] = useState<InvestmentPlan[]>([]);
  const [fallbackCurrentPlan, setFallbackCurrentPlan] = useState<InvestmentPlan | null>(null);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchaseSuccess, setPurchaseSuccess] = useState<string | null>(null);
  const [utcNowMs, setUtcNowMs] = useState(() => Date.now());
  const hasLoadedPlansRef = useRef(false);

  useInterval(() => {
    if (document.visibilityState === 'visible') {
      setUtcNowMs(Date.now());
    }
  }, isActive ? 30_000 : null);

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
    if (!isActive) return;
    setUtcNowMs(Date.now());
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        setUtcNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [isActive]);

  useEffect(() => {
    if (!profileId || !isActive) return;
    void loadPlans(!hasLoadedPlansRef.current);
  }, [profileId, isActive, loadPlans]);

  usePlanRefreshSignal(Boolean(profileId && isActive), () => {
    void loadPlans(false);
  });

  const handlePurchasePlan = async (plan: InvestmentPlan) => {
    if (!profile) return;
    if (!connected) {
      haptic('medium');
      play('tap');
      connect();
      return;
    }
    if (profile.plan_id === plan.id) return;

    setPurchasing(plan.id);
    setPurchaseError(null);
    setPurchaseSuccess(null);

    const result = await purchasePlan(profile.id, plan.id, profile.tg_id);
    if (result && !result.error) {
      haptic('success');
      play('reward');
      setPurchaseSuccess(t.activated_plan.replace('{plan}', getNodeTierName(plan.name, lang)));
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
  const currentDailyYield = (currentPlan ? currentPlan.mining_rate : miningRate) * 24;
  const nextUpgradePlan = plans.find((p) => p.price > currentPlanPrice);
  const utcNow = new Date(utcNowMs);
  const utcSecondsElapsed = utcNow.getUTCHours() * 3600 + utcNow.getUTCMinutes() * 60 + utcNow.getUTCSeconds();
  const utcCycleProgress = Math.min(100, Math.max(0, (utcSecondsElapsed / 86400) * 100));
  const dailyProjectedTotal = miningRate * 24;
  const cycleAccruedEstimate = connected ? dailyProjectedTotal * (utcCycleProgress / 100) : 0;
  const currentPlanLabel = currentPlan
    ? getNodeTierName(currentPlan.name, lang)
    : profile.plan_id && plansLoading
      ? '...'
      : profile.plan_id && plansError
        ? '—'
        : t.free;

  const handleConnectWallet = () => {
    haptic('medium');
    play('tap');
    connect();
  };

  return (
    <PageShell>
      <ScreenHeader
        kicker={connected ? copy.cmd_node_live : copy.cmd_node_standby}
        title={copy.node_title}
        subtitle={copy.node_sub}
        rightSlot={
          connected && walletAddress ? (
            <div className="xvn-desk-inset rounded-lg px-3 py-2 text-right">
              <p className="xvn-kicker-label">{t.plan}</p>
              <p className="text-xs font-bold text-white">{currentPlanLabel}</p>
              <p className="font-mono text-[10px] text-xvn-volt">
                {walletAddress.slice(0, 6)}...{walletAddress.slice(-4)}
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleConnectWallet}
              className="btn-xvn-primary min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 btn-press"
            >
              <Wallet size={14} />
              <span>{t.connect_ton_wallet}</span>
            </button>
          )
        }
      />

      {/* Segmented Mode Selector */}
      <div className="mb-6">
        <nav
          className="inline-flex w-full sm:w-auto xvn-desk-inset p-1 rounded-lg overflow-x-auto no-scrollbar"
          role="tablist"
          aria-label={copy.node_title}
        >
          {([
            { id: 'core' as const, label: copy.node_tab_core },
            { id: 'tiers' as const, label: copy.node_tab_tiers },
            { id: 'protocol' as const, label: copy.node_tab_guide },
          ]).map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => { haptic('light'); play('tap'); setActiveTab(tab.id); }}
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

      {/* Purchase / Wallet Feedback */}
      {walletError && (
        <div className="mb-4 flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-lg xvn-shake">
          <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
          <p className="text-xs text-red-400 text-left min-w-0 break-words">
            {translateApiError(resolveWalletErrorMessage(walletError, t.wallet_in_use), t)}
          </p>
        </div>
      )}
      {purchaseError && (
        <div className="w-full bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-2.5 mb-4 text-center xvn-shake">
          <p className="text-xs text-red-400">{purchaseError}</p>
        </div>
      )}
      {purchaseSuccess && (
        <div className="relative overflow-visible w-full bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-4 py-2.5 mb-4 text-center xvn-pop-in">
          <KineticBurst active={Boolean(purchaseSuccess)} tone="emerald" size={110} />
          <p className="relative z-10 text-xs text-emerald-400 flex items-center justify-center gap-1.5 font-semibold">
            <AnimatedCheck size={16} /> {purchaseSuccess}
          </p>
        </div>
      )}

      {activeTab === 'core' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start xvn-reveal">
          {/* Compute Core & 24h Telemetry Projection Stage */}
          <section className="lg:col-span-7 xvn-desk-panel xvn-telemetry-grid rounded-xl p-5 sm:p-6 xvn-stagger-1">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b xvn-hairline-border">
              <span className="xvn-kicker-label">{t.total_mined}</span>
              <div className={`flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider ${connected ? 'text-emerald-400' : 'text-gray-400'}`}>
                {connected ? (
                  <>
                    {isActive && (
                      <span className="flex items-end gap-0.5 h-3" aria-hidden="true">
                        <span className="w-[2.5px] h-2 rounded-full bg-emerald-400 xvn-eq-bar" style={{ ['--delay' as string]: '0ms' }} />
                        <span className="w-[2.5px] h-3 rounded-full bg-emerald-400 xvn-eq-bar" style={{ ['--delay' as string]: '170ms' }} />
                        <span className="w-[2.5px] h-2 rounded-full bg-emerald-400 xvn-eq-bar" style={{ ['--delay' as string]: '340ms' }} />
                      </span>
                    )}
                    <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                      {isActive && <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 xvn-energy-ring" />}
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                    </span>
                  </>
                ) : (
                  <Activity size={13} className="shrink-0" />
                )}
                <span>{connected ? copy.cmd_node_live : copy.cmd_node_standby}</span>
              </div>
            </div>

            <div className="text-center mb-5">
              <div className="inline-flex flex-wrap items-baseline justify-center gap-x-2 max-w-full">
                <span className="numeric-display font-display text-[clamp(2rem,8.5vw,2.85rem)] leading-tight font-extrabold text-white glow-xvn tabular-nums break-all">
                  {formatBalance(displayMined)}
                </span>
                <span className="font-mono text-sm text-xvn-volt font-bold tracking-wider">AVX</span>
              </div>
            </div>

            <OrbitalComputeCore
              miningRate={miningRate}
              connected={connected}
              rateUnit={t.avx_per_hr}
              dailyUnit={t.avx_per_daily}
              projectionLabel={copy.node_telemetry_window}
              active={isActive}
            />

            {/* 24h UTC Cycle Bar */}
            <div className="mt-5 pt-4 border-t xvn-hairline-border">
              <div className="flex items-center justify-between gap-2 text-xs mb-2">
                <span className="xvn-kicker-label">
                  {copy.node_telemetry_window}
                </span>
                <span className="font-mono font-bold text-xvn-volt tabular-nums">
                  {connected ? `${formatMiningRate(cycleAccruedEstimate)} / ${formatMiningRate(dailyProjectedTotal)} AVX` : `${utcCycleProgress.toFixed(0)}% UTC`}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[var(--xvn-surface-inset)] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    connected ? `bg-xvn-teal ${isActive ? 'xvn-sweep-bar' : ''}` : 'bg-gray-500/40'
                  }`}
                  style={{ width: `${Math.max(4, utcCycleProgress)}%` }}
                />
              </div>
            </div>
          </section>

          {/* Right 5 Cols: Hardware Spec Ledger */}
          <aside className="lg:col-span-5 space-y-4 xvn-stagger-2">
            {!connected && (
              <div className="xvn-desk-panel rounded-xl p-5 space-y-3">
                <p className="text-xs text-gray-400 leading-relaxed">{t.connect_wallet_desc}</p>
                <button
                  type="button"
                  onClick={handleConnectWallet}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-lg btn-xvn-primary font-bold text-xs btn-press flex items-center justify-center gap-2"
                >
                  <Wallet size={15} />
                  <span>{t.connect_ton_wallet}</span>
                </button>
              </div>
            )}

            <div className="xvn-desk-panel rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b xvn-hairline-border">
                <h2 className="xvn-kicker-label">{copy.node_tab_core}</h2>
              </div>
              <div className="xvn-divide-hairline">
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-gray-400">{copy.node_capacity}</span>
                  <span className="text-sm font-mono font-bold text-white tabular-nums">
                    {formatMiningRate(miningRate)} {t.avx_per_hr}
                  </span>
                </div>
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-gray-400">{copy.node_daily_projection}</span>
                  <span className="text-sm font-mono font-bold text-xvn-volt tabular-nums">
                    {formatMiningRate(miningRate * 24)} {t.avx_per_daily}
                  </span>
                </div>
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-gray-400">{t.plan}</span>
                  <span className="text-sm font-bold text-white truncate">{currentPlanLabel}</span>
                </div>
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-gray-400">{t.auto_mining}</span>
                  <span className={`font-mono text-xs font-semibold ${connected ? 'text-emerald-400' : 'text-gray-400'}`}>
                    {connected ? copy.cmd_node_live : copy.cmd_node_standby}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => { haptic('light'); play('tap'); setActiveTab('tiers'); }}
              className={`w-full min-h-[48px] rounded-xl px-5 py-3 text-sm font-bold flex items-center justify-between btn-press ${
                connected ? 'btn-xvn-primary' : 'btn-xvn-secondary text-xvn-volt'
              }`}
            >
              <span>{t.mining_plans}</span>
              <ChevronRight size={18} />
            </button>
          </aside>
        </div>
      )}

      {activeTab === 'tiers' && (
        <div className="w-full space-y-4 xvn-reveal">
          <div className="xvn-desk-panel rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="xvn-kicker-label">{t.mining_plans}</h2>
              <p className="text-xs text-gray-400 mt-0.5">{t.upgrade_faster}</p>
            </div>
            <div className="xvn-desk-inset rounded-lg px-3 py-1.5 font-mono text-xs tabular-nums">
              <span className="text-gray-400">{t.ton_balance}: </span>
              <strong className="text-xvn-volt">{formatBalance(profile.ton_balance)} TON</strong>
            </div>
          </div>

          {plansLoading && (
            <div className="xvn-desk-panel rounded-xl py-12 flex flex-col items-center justify-center gap-3">
              <XevionLoader size="md" />
              <p className="text-sm text-gray-400">{t.loading_plans}</p>
            </div>
          )}

          {!plansLoading && plansError && (
            <div className="xvn-desk-panel rounded-xl py-10 px-4 text-center border-red-500/25">
              <AlertCircle size={26} className="text-red-400 mx-auto mb-2" />
              <p className="text-sm text-red-300 mb-4">{plansError}</p>
              <button
                type="button"
                onClick={() => void loadPlans(true)}
                className="btn-xvn-primary px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 btn-press min-h-[44px]"
              >
                <RefreshCw size={14} /> {t.retry}
              </button>
            </div>
          )}

          {!plansLoading && !plansError && plans.length === 0 && (
            <div className="xvn-desk-panel rounded-xl py-10 px-4 text-center">
              <p className="text-sm font-semibold text-white mb-1">{t.no_plans_title}</p>
              <p className="text-xs text-gray-400 mb-4">{t.no_plans_desc}</p>
              <button
                type="button"
                onClick={() => void loadPlans(true)}
                className="btn-xvn-secondary px-4 py-2 rounded-lg text-xs font-semibold text-xvn-volt inline-flex items-center gap-1.5 btn-press min-h-[44px]"
              >
                <RefreshCw size={14} /> {t.retry}
              </button>
            </div>
          )}

          {/* Engineered Compute Rig Matrix */}
          {plans.length > 0 && (
            <div className="xvn-desk-panel rounded-xl overflow-hidden xvn-divide-hairline">
              {plans.map((plan, idx) => {
                const baseIcon = resolvePlanIcon(plan.icon, plan.name, plan.sort_order);
                const Icon = resolveComputeNodeIcon(plan.icon, plan.name, plan.sort_order, baseIcon);
                const colors = getPlanCardColors(plan.name);
                const tierCode = getNodeTierCode(plan.name, plan.sort_order);
                const isCurrent = profile.plan_id === plan.id;
                const canAfford = plan.price === 0 || profile.ton_balance >= plan.price;
                const isPurchasing = purchasing === plan.id;
                const isLowerOrEqualTier = plan.price > 0 && plan.price <= currentPlanPrice && !isCurrent;
                const isNextTier = nextUpgradePlan?.id === plan.id;
                const dailyYield = plan.mining_rate * 24;
                const dailyDelta = dailyYield - currentDailyYield;
                const staggerClass = `xvn-stagger-${Math.min(8, idx + 1)}`;

                return (
                  <div
                    key={plan.id}
                    className={`px-4 sm:px-5 py-4 flex items-center justify-between gap-3 transition-colors ${staggerClass} ${
                      isCurrent
                        ? 'bg-xvn-teal/[0.08]'
                        : isNextTier
                        ? 'bg-xvn-teal/[0.03]'
                        : isLowerOrEqualTier
                        ? 'opacity-80'
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-3.5 flex-1 min-w-0">
                      <div className={`w-10 h-10 rounded-lg border ${colors.border} ${colors.bg} flex items-center justify-center flex-shrink-0`}>
                        <Icon size={18} className={colors.text} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {tierCode && (
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded xvn-desk-inset text-xvn-volt shrink-0">
                              {tierCode}
                            </span>
                          )}
                          <p className="text-sm font-bold text-white truncate">{getNodeTierName(plan.name, lang)}</p>
                          {isCurrent && (
                            <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-0.5 shrink-0">
                              <Check size={10} /> {t.active}
                            </span>
                          )}
                          {isNextTier && !isCurrent && (
                            <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-xvn-volt shrink-0">
                              {copy.rewards_next_unlock}
                            </span>
                          )}
                          {isLowerOrEqualTier && (
                            <span className="text-[10px] text-gray-500 font-bold flex items-center gap-0.5 shrink-0">
                              <Lock size={10} /> {t.locked}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-500 truncate mt-0.5">{getPlanDescription(plan.description, lang)}</p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1">
                          <span className="numeric-display text-[11px] text-xvn-volt font-mono tabular-nums">
                            {formatMiningRate(dailyYield)} {t.avx_per_daily}
                          </span>
                          {!isCurrent && !isLowerOrEqualTier && dailyDelta > 0 && (
                            <span className="numeric-display text-[11px] text-emerald-400 font-mono tabular-nums">
                              +{formatMiningRate(dailyDelta)} {t.avx_per_daily}
                            </span>
                          )}
                          {plan.daily_roi > 0 && (
                            <span className="numeric-display text-[11px] text-amber-400 font-mono tabular-nums">
                              {plan.daily_roi}% {t.daily_roi}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handlePurchasePlan(plan)}
                      disabled={isCurrent || isPurchasing || isLowerOrEqualTier || (!canAfford && plan.price > 0)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold btn-press flex-shrink-0 ${
                        isCurrent
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : isLowerOrEqualTier
                          ? 'xvn-desk-inset text-gray-400 cursor-not-allowed'
                          : !canAfford && plan.price > 0
                          ? 'btn-xvn-secondary text-gray-400'
                          : 'btn-xvn-primary'
                      }`}
                    >
                      {isCurrent ? (
                        <span className="flex items-center gap-1"><Check size={12} /> {t.active}</span>
                      ) : isLowerOrEqualTier ? (
                        <span className="flex items-center gap-1"><Lock size={12} /></span>
                      ) : isPurchasing ? (
                        <XevionLoader size="xs" tone="on-accent" />
                      ) : plan.price === 0 ? (
                        <span>{t.free}</span>
                      ) : !canAfford ? (
                        <span className="flex items-center gap-1 tabular-nums whitespace-nowrap"><Lock size={12} /> {plan.price} TON</span>
                      ) : (
                        <span className="flex items-center gap-1 tabular-nums whitespace-nowrap"><ArrowUp size={12} /> {plan.price} TON</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'protocol' && (
        <section className="max-w-3xl xvn-desk-panel rounded-xl overflow-hidden xvn-reveal">
          <div className="px-5 py-4 border-b xvn-hairline-border flex items-center gap-2.5 text-xvn-volt">
            <ShieldCheck size={19} className="shrink-0" />
            <h2 className="font-display text-lg font-bold text-white">{copy.node_protocol_title}</h2>
          </div>
          <div className="xvn-divide-hairline">
            <div className="p-5 flex gap-4">
              <span className="font-mono text-xs font-bold text-xvn-volt shrink-0">01</span>
              <p className="text-sm text-gray-300 leading-relaxed max-w-[65ch]">{copy.node_protocol_p1}</p>
            </div>
            <div className="p-5 flex gap-4">
              <span className="font-mono text-xs font-bold text-xvn-volt shrink-0">02</span>
              <p className="text-sm text-gray-400 leading-relaxed max-w-[65ch]">{copy.node_protocol_p2}</p>
            </div>
            <div className="p-5 flex gap-4">
              <span className="font-mono text-xs font-bold text-gray-500 shrink-0">03</span>
              <p className="text-xs text-gray-500 leading-relaxed max-w-[65ch]">{t.mining_desc}</p>
            </div>
          </div>
        </section>
      )}
    </PageShell>
  );
}
