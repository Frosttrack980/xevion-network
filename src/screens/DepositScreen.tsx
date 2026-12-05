import { useState, useEffect, useCallback, useRef } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { usePlanRefreshSignal } from '@/hooks/usePlanRefreshSignal';
import { useLanguage } from '@/hooks/useLanguage';
import { getPlanName } from '@/lib/planNames';
import { getPlanCardColors, resolvePlanIcon } from '@/lib/planIcons';
import { useSound } from '@/hooks/useSound';
import {
  fetchInvestmentPlansResult,
  fetchInvestmentPlanById,
  fetchDepositSettingsResult,
  fetchDepositVerificationsResult,
  submitDeposit,
  retryPendingDepositsWithOutcome,
} from '@/lib/api';
import { haptic } from '@/lib/telegram';
import { formatBalance, formatDateTime, formatMiningRate } from '@/lib/format';
import { copyText } from '@/lib/clipboard';
import { isPlaceholderTonAddress } from '@/lib/config';
import { resolveWalletErrorMessage } from '@/lib/walletHelpers';
import { translateApiError } from '@/lib/localizeDynamic';
import type { InvestmentPlan, DepositVerification } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import {
  ArrowLeft, Wallet, Check, Copy, Pickaxe, Loader2, AlertCircle,
  Clock, XCircle, Unlink, RefreshCw,
} from 'lucide-react';

const MIN_CUSTOM_DEPOSIT = 5;

function statusBadge(status: DepositVerification['status'], t: ReturnType<typeof useLanguage>['t']) {
  if (status === 'confirmed') return <span className="flex items-center gap-1 text-[10px] text-emerald-400 font-bold"><Check size={10} /> {t.confirmed}</span>;
  if (status === 'failed') return <span className="flex items-center gap-1 text-[10px] text-red-400 font-bold"><XCircle size={10} /> {t.failed}</span>;
  if (status === 'review') return <span className="flex items-center gap-1 text-[10px] text-sky-400 font-bold"><AlertCircle size={10} /> {t.status_review}</span>;
  return <span className="flex items-center gap-1 text-[10px] text-amber-400 font-bold"><Clock size={10} /> {t.pending}</span>;
}

function uniqueDeposits(deposits: DepositVerification[]) {
  const seen = new Set<string>();
  return deposits.filter((deposit) => {
    const key = deposit.tx_hash || deposit.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function DepositScreen({ onBack, isActive = true }: { onBack: () => void; isActive?: boolean }) {
  const { profile, refresh, syncMiningRate, miningRate } = useProfile();
  const { connected, needsReconnect, walletAddress, connect, disconnect, sendTransaction, walletError } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();

  const [plans, setPlans] = useState<InvestmentPlan[]>([]);
  const [fallbackCurrentPlan, setFallbackCurrentPlan] = useState<InvestmentPlan | null>(null);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<InvestmentPlan | null>(null);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<'plans' | 'custom'>('plans');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [depositStatus, setDepositStatus] = useState<'idle' | 'pending' | 'confirmed' | 'failed'>('idle');
  const [history, setHistory] = useState<DepositVerification[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [walletCopied, setWalletCopied] = useState(false);
  const hasLoadedPlansRef = useRef(false);
  const hasLoadedHistoryRef = useRef(false);

  const profileId = profile?.id;
  const profileTgId = profile?.tg_id;
  const profilePlanId = profile?.plan_id;

  const loadPlans = useCallback(async (showSpinner = false) => {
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
        const paidPlans = result.data.filter((pl) => pl.price > 0);
        setPlans(paidPlans);
        setSelectedPlan((prev) => {
          if (!prev) return null;
          const refreshed = paidPlans.find((pl) => pl.id === prev.id) ?? null;
          if (!refreshed) {
            setAmount('');
            return null;
          }
          if (refreshed.price !== prev.price) {
            setAmount(String(refreshed.price));
          }
          return refreshed;
        });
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
  }, [profilePlanId, syncMiningRate, t.plans_load_error]);

  const loadHistory = useCallback(async (retryPending = false, showSpinner = false) => {
    if (!profileId || profileTgId === undefined) return;
    if (showSpinner && !hasLoadedHistoryRef.current) setHistoryLoading(true);
    setHistoryError(null);
    let loadedDeposits: DepositVerification[] | null = null;
    try {
      const result = await fetchDepositVerificationsResult(profileId, profileTgId);
      if (result.error) {
        if (!hasLoadedHistoryRef.current || showSpinner) {
          setHistoryError(t.deposit_history_load_error);
        }
      } else {
        hasLoadedHistoryRef.current = true;
        loadedDeposits = result.data;
        setHistory(uniqueDeposits(result.data));
      }
    } catch {
      if (!hasLoadedHistoryRef.current || showSpinner) {
        setHistoryError(t.deposit_history_load_error);
      }
    } finally {
      setHistoryLoading(false);
    }

    if (retryPending && loadedDeposits) {
      void retryPendingDepositsWithOutcome(profileId, profileTgId, loadedDeposits).then(async ({ confirmed, updated }) => {
        if (!updated) return;
        const latestResult = await fetchDepositVerificationsResult(profileId, profileTgId);
        if (!latestResult.error) {
          setHistory(uniqueDeposits(latestResult.data));
        }
        if (confirmed) {
          await refresh();
        }
      });
    }
  }, [profileId, profileTgId, refresh, t.deposit_history_load_error]);

  useEffect(() => {
    if (!isActive) return;
    void loadPlans(!hasLoadedPlansRef.current);
  }, [isActive, loadPlans]);

  usePlanRefreshSignal(isActive, () => {
    void loadPlans(false);
  });

  useEffect(() => {
    if (!profileId || profileTgId === undefined || !isActive) return;
    let lastResumeAt = 0;
    void loadHistory(true, !hasLoadedHistoryRef.current);
    const retryInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadHistory(true);
    }, 15000);
    const refreshOnResume = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastResumeAt < 1500) return;
      lastResumeAt = now;
      void loadHistory(false);
    };
    document.addEventListener('visibilitychange', refreshOnResume);
    window.addEventListener('focus', refreshOnResume);
    return () => {
      window.clearInterval(retryInterval);
      document.removeEventListener('visibilitychange', refreshOnResume);
      window.removeEventListener('focus', refreshOnResume);
    };
  }, [profileId, profileTgId, isActive, loadHistory]);

  // Mining claim is handled globally in App.tsx — no duplicate polling here.

  const displayBalance = useLiveCounter(profile?.balance ?? 0, miningRate, Boolean(profile && connected), profile?.last_mine_at, true);

  if (!profile) return null;

  const amountNum = amount === '' ? (selectedPlan ? selectedPlan.price : 0) : (parseFloat(amount) || 0);

  const handleCopyWallet = async () => {
    if (!walletAddress) return;
    const copied = await copyText(walletAddress);
    if (!copied) return;
    haptic('success');
    play('tap');
    setWalletCopied(true);
    setTimeout(() => setWalletCopied(false), 2000);
  };

  const handleSelectPlan = (plan: InvestmentPlan) => {
    haptic('light');
    setSelectedPlan(plan);
    setAmount(String(plan.price));
    setError(null);
    setDepositStatus('idle');
  };

  const handleDeposit = async () => {
    if (!connected) {
      haptic('error');
      play('error');
      setError(t.connect_wallet_first);
      return;
    }
    if (needsReconnect) {
      haptic('medium');
      setError(t.reconnect_wallet_desc);
      connect();
      return;
    }
    if (amountNum <= 0) {
      haptic('error');
      play('error');
      setError(t.enter_amount);
      return;
    }
    if (mode === 'custom' && amountNum < MIN_CUSTOM_DEPOSIT) {
      haptic('error');
      play('error');
      setError(t.min_custom_deposit.replace('{amount}', String(MIN_CUSTOM_DEPOSIT)));
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const settingsRes = await fetchDepositSettingsResult();
      if (settingsRes.error) {
        setError(t.deposit_settings_unavailable);
        setDepositStatus('failed');
        play('error');
        setSubmitting(false);
        return;
      }

      const currentReceivingAddress = settingsRes.data?.ton_receiving_address;
      if (!currentReceivingAddress || isPlaceholderTonAddress(currentReceivingAddress)) {
        setError(t.deposit_address_unconfigured);
        setDepositStatus('failed');
        play('error');
        setSubmitting(false);
        return;
      }

      const nanoAmount = Math.round(amountNum * 1e9).toString();

      const transaction: Parameters<typeof sendTransaction>[0] = {
        validUntil: Math.floor(Date.now() / 1000) + 600,
        messages: [{
          address: currentReceivingAddress,
          amount: nanoAmount,
        }],
      };

      const result = await sendTransaction(transaction);

      if (!result || !result.boc) {
        setError(t.tx_cancelled);
        setDepositStatus('failed');
        play('error');
        setSubmitting(false);
        return;
      }

      const txHash = result.boc;
      setDepositStatus('pending');

      const depositResult = await submitDeposit(profile.id, amountNum, 'TON', txHash, currentReceivingAddress, walletAddress, selectedPlan?.id);

      if (depositResult.status === 'duplicate') {
        setError(t.tx_already_submitted);
        setDepositStatus('failed');
      } else if (depositResult.error && depositResult.status !== 'pending') {
        setError(translateApiError(depositResult.error, t));
        setDepositStatus('failed');
      } else if (depositResult.status === 'confirmed') {
        haptic('success');
        play('success');
        setDepositStatus('confirmed');
        await refresh();
      } else {
        haptic('success');
        play('notification');
        setDepositStatus('pending');
        await refresh();
      }

      await loadHistory(false);

    } catch {
      setError(t.tx_failed);
      setDepositStatus('failed');
      play('error');
    }

    setSubmitting(false);
  };

  if (depositStatus === 'confirmed') {
    return (
      <PageShell centered>
        <div className="glass-card-cyan rounded-3xl p-8 text-center max-w-sm w-full animate-bounce-in">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mx-auto mb-4">
            <Check size={32} className="text-emerald-400" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{t.deposit_confirmed}</h2>
          <p className="text-sm text-gray-400 mb-2">
            {t.deposit_confirmed_desc.replace('{amount}', formatBalance(amountNum))}
          </p>
          {selectedPlan && (
            <p className="text-xs text-aurevix-sky mb-4">{t.plan_now_active.replace('{plan}', getPlanName(selectedPlan.name, lang))}</p>
          )}
          <button
            onClick={() => { setDepositStatus('idle'); setAmount(''); setSelectedPlan(null); onBack(); }}
            className="w-full py-3 rounded-xl btn-aurevix-primary font-bold btn-press"
          >
            {t.done}
          </button>
        </div>
      </PageShell>
    );
  }

  if (depositStatus === 'pending') {
    return (
      <PageShell centered>
        <div className="glass-card rounded-3xl p-8 text-center max-w-sm w-full">
          <div className="w-16 h-16 rounded-2xl bg-amber-400/10 border border-amber-400/25 flex items-center justify-center mx-auto mb-4">
            <Clock size={32} className="text-amber-400 animate-pulse" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{t.deposit_pending}</h2>
          <p className="text-sm text-gray-400 mb-6">
            {t.deposit_pending_desc}
          </p>
          <button
            onClick={() => { setDepositStatus('idle'); onBack(); }}
            className="w-full py-3 rounded-xl border border-amber-400/35 text-amber-400 font-bold btn-press"
          >
            {t.ok_wait}
          </button>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="p-2 rounded-xl glass-card btn-press">
          <ArrowLeft size={20} className="text-aurevix-sky" />
        </button>
        <h1 className="text-2xl font-bold gradient-text">{t.deposit_title}</h1>
      </div>

      {/* Balance — live mining counter */}
      <div className="glass-card-cyan rounded-2xl p-4 mb-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-gray-500">{t.current_balance}</p>
            <p className="numeric-display balance-value text-xl sm:text-2xl font-bold text-white glow-aurevix break-words">{formatBalance(displayBalance)} <span className="text-sm text-aurevix-sky whitespace-nowrap">AVX</span></p>
            <div className="flex items-center gap-1.5 mt-1 min-w-0">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="text-[10px] text-gray-500 leading-snug">{t.mining_at} {formatMiningRate(miningRate)} {t.avx_per_hr}</span>
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[11px] text-gray-500">{t.status}</p>
            <p className={`text-sm font-bold ${profile.verified_deposit ? 'text-emerald-400' : 'text-amber-400'}`}>
              {profile.verified_deposit ? t.status_paid : t.status_free}
            </p>
          </div>
        </div>
      </div>

      {/* Wallet Connection */}
      {!connected ? (
        <button
          onClick={() => { haptic('medium'); connect(); }}
          className="w-full py-3 rounded-xl mb-4 btn-aurevix-primary font-semibold text-sm btn-press flex items-center justify-center gap-2"
        >
          <Wallet size={18} className="shrink-0" />
          {t.connect_wallet_deposit}
        </button>
      ) : (
        <div className="glass-card rounded-xl p-3 mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <p className="text-xs text-gray-300">{t.wallet_connected_label}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyWallet()}
              className="flex items-center gap-1.5 text-[10px] text-aurevix-sky font-mono btn-press shrink-0"
              title={walletCopied ? t.copied : t.copy}
            >
              <span>{walletAddress?.slice(0, 8)}...{walletAddress?.slice(-6)}</span>
              {walletCopied ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
          {needsReconnect ? (
            <div className="space-y-2">
              <p className="text-[11px] text-amber-300 leading-snug">{t.reconnect_wallet_desc}</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => { haptic('medium'); connect(); }}
                  className="py-2 rounded-lg btn-aurevix-primary font-semibold text-xs btn-press flex items-center justify-center gap-1.5"
                >
                  <Wallet size={14} /> {t.reconnect_wallet}
                </button>
                <button
                  onClick={() => { haptic('medium'); disconnect(); }}
                  className="py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 font-medium text-xs btn-press flex items-center justify-center gap-1.5"
                >
                  <Unlink size={14} /> {t.disconnect}
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => { haptic('medium'); disconnect(); }}
              className="w-full py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 font-medium text-xs btn-press flex items-center justify-center gap-2"
            >
              <Unlink size={14} /> {t.disconnect}
            </button>
          )}
        </div>
      )}

      {walletError && (
        <div className="flex items-center gap-2 mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
          <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
          <p className="text-xs text-red-400 min-w-0 break-words">{translateApiError(resolveWalletErrorMessage(walletError, t.wallet_in_use), t)}</p>
        </div>
      )}

      {/* Mode toggle */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => { haptic('light'); setMode('plans'); setSelectedPlan(null); setAmount(''); }}
          className={`flex-1 min-w-0 px-2.5 py-2.5 rounded-xl text-xs font-bold btn-press border text-center leading-tight break-words ${mode === 'plans' ? 'bg-aurevix-electric/20 text-aurevix-sky border-aurevix-electric/45' : 'bg-navy-100/70 text-gray-400 border-aurevix-silver/10'}`}
        >
          {t.mining_plans_tab}
        </button>
        <button
          onClick={() => { haptic('light'); setMode('custom'); setSelectedPlan(null); setAmount(''); }}
          className={`flex-1 min-w-0 px-2.5 py-2.5 rounded-xl text-xs font-bold btn-press border text-center leading-tight break-words ${mode === 'custom' ? 'bg-aurevix-electric/20 text-aurevix-sky border-aurevix-electric/45' : 'bg-navy-100/70 text-gray-400 border-aurevix-silver/10'}`}
        >
          {t.custom_amount_tab}
        </button>
      </div>

      {/* Mining Plans */}
      {mode === 'plans' && (
        <div className="space-y-2.5 mb-4">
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

          {plans.map((plan) => {
            const Icon = resolvePlanIcon(plan.icon, plan.name, plan.sort_order);
            const colors = getPlanCardColors(plan.name);
            const isCurrent = profile.plan_id === plan.id;
            const isSelected = selectedPlan?.id === plan.id;
            const currentPlan = plans.find((p) => p.id === profile.plan_id)
              ?? (fallbackCurrentPlan && fallbackCurrentPlan.id === profile.plan_id ? fallbackCurrentPlan : undefined);
            const currentPlanPrice = currentPlan ? currentPlan.price : 0;
            const isLowerOrEqualTier = plan.price > 0 && plan.price <= currentPlanPrice && !isCurrent;
            return (
              <button
                key={plan.id}
                onClick={() => handleSelectPlan(plan)}
                disabled={isCurrent || isLowerOrEqualTier}
                className={`w-full rounded-2xl p-3.5 flex items-center justify-between gap-2 btn-press border text-left transition-all ${
                  isSelected ? 'glass-card-cyan border-aurevix-electric/60 shadow-aurevix'
                  : isCurrent ? 'glass-card border-emerald-500/25 opacity-85'
                  : isLowerOrEqualTier ? 'glass-card border-gray-700/30 opacity-80'
                  : `glass-card ${colors.border}`
                }`}
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className={`w-10 h-10 rounded-xl ${colors.bg} flex items-center justify-center flex-shrink-0`}>
                    <Icon size={18} className={colors.text} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-semibold text-white truncate">{getPlanName(plan.name, lang)}</p>
                      {isCurrent && <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-bold flex items-center gap-0.5 shrink-0"><Check size={10} /> {t.active}</span>}
                      {isLowerOrEqualTier && <span className="text-[9px] px-1.5 py-0.5 rounded bg-gray-600/20 text-gray-500 font-bold shrink-0">{t.locked}</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                      <span className="numeric-display text-[10px] text-aurevix-sky">{formatMiningRate(plan.mining_rate)} {t.avx_per_hr}</span>
                      <span className="text-[10px] text-amber-400">{plan.daily_roi}% {t.daily_roi}</span>
                    </div>
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="numeric-display text-sm font-bold text-aurevix-sky whitespace-nowrap">{plan.price} TON</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Custom amount */}
      {mode === 'custom' && (
        <div className="mb-4">
          <div className="glass-card rounded-2xl p-4 mb-2">
            <div className="flex min-w-0 items-center gap-2">
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="min-w-0 flex-1 bg-transparent pr-2 text-2xl font-bold text-white outline-none placeholder:text-gray-600"
              />
              <span className="shrink-0 pl-1 pr-1 text-sm font-bold text-aurevix-sky">TON</span>
            </div>
          </div>
          <p className="text-[11px] text-gray-500 mb-3">{t.minimum_deposit.replace('{amount}', String(MIN_CUSTOM_DEPOSIT))}</p>
          <div className="grid grid-cols-4 gap-2">
            {[5, 10, 50, 100].map((amt) => (
              <button key={amt} onClick={() => { haptic('light'); setAmount(String(amt)); }}
                className="py-2 rounded-xl bg-navy-100/80 border border-aurevix-silver/15 text-xs font-semibold text-gray-300 hover:border-aurevix-electric/35 btn-press">{amt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Summary */}
      {amountNum > 0 && (
        <div className="glass-card rounded-xl p-3 mb-4 space-y-1.5">
          {selectedPlan && <div className="flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.plan}</span><span className="text-white text-right break-words">{getPlanName(selectedPlan.name, lang)}</span></div>}
          <div className="flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.amount}</span><span className="text-white text-right tabular-nums">{formatBalance(amountNum)} TON</span></div>
          <div className="flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.network}</span><span className="text-white text-right">{t.ton_blockchain}</span></div>
          <div className="flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.verification}</span><span className="text-emerald-400 text-right">{t.on_chain_auto}</span></div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 mb-3 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
          <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
          <p className="text-sm text-red-400">{error}</p>
        </div>
      )}

      <button
        onClick={handleDeposit}
        disabled={submitting || !connected || amountNum <= 0 || (mode === 'plans' && !selectedPlan) || (mode === 'custom' && amountNum < MIN_CUSTOM_DEPOSIT)}
        className="w-full py-4 rounded-2xl font-bold text-base btn-press btn-aurevix-primary disabled:opacity-50 mb-4"
      >
        {submitting ? (
          <span className="flex items-center justify-center gap-2"><Loader2 size={18} className="animate-spin" /> {t.sending_transaction}</span>
        ) : !connected ? (
          t.connect_wallet_first
        ) : amountNum > 0 ? (
          `${t.deposit} ${formatBalance(amountNum)} TON`
        ) : (
          t.select_amount
        )}
      </button>

      <p className="text-[11px] text-gray-600 text-center mb-6">
        {t.deposits_verified_auto}
      </p>

      {/* Deposit History */}
      <div className="mb-4">
        <p className="text-sm font-semibold text-gray-300 mb-2">{t.deposit_history}</p>
        {historyLoading && history.length === 0 ? (
          <div className="glass-card rounded-xl p-4 text-center">
            <Loader2 size={18} className="text-aurevix-sky animate-spin mx-auto mb-1.5" />
            <p className="text-xs text-gray-500">{t.loading}</p>
          </div>
        ) : historyError && history.length === 0 ? (
          <div className="glass-card rounded-xl p-4 text-center border border-red-500/20">
            <AlertCircle size={20} className="text-red-400 mx-auto mb-1.5" />
            <p className="text-xs text-red-300 mb-3">{historyError}</p>
            <button
              type="button"
              onClick={() => void loadHistory(false, true)}
              className="btn-aurevix-primary px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 btn-press"
            >
              <RefreshCw size={12} /> {t.retry}
            </button>
          </div>
        ) : history.length === 0 ? (
          <div className="glass-card rounded-xl p-4 text-center">
            <p className="text-xs text-gray-500">{t.no_transactions}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {history.map((dv) => (
              <div key={dv.id} className="glass-card rounded-xl p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white tabular-nums">{formatBalance(dv.amount)} {dv.token}</p>
                  <p className="text-[10px] text-gray-500">{formatDateTime(dv.verified_at ?? dv.created_at, lang)}</p>
                </div>
                <div className="shrink-0">{statusBadge(dv.status, t)}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PageShell>
  );
}
