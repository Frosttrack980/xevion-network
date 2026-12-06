import { useState, useEffect, useCallback, useRef } from 'react';
import QRCode from 'qrcode';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { usePlanRefreshSignal } from '@/hooks/usePlanRefreshSignal';
import { useLanguage } from '@/hooks/useLanguage';
import { getNodeTierCode, getNodeTierName } from '@/lib/planNames';
import { getPlanCardColors, resolveComputeNodeIcon, resolvePlanIcon } from '@/lib/planIcons';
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
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import {
  Wallet, Check, Copy, Pickaxe, Loader2, AlertCircle,
  Clock, XCircle, Unlink, RefreshCw, Activity, QrCode,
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
  const copy = getXevionCopy(lang);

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
  const [receivingAddress, setReceivingAddress] = useState<string | null>(null);
  const [receivingAddressCopied, setReceivingAddressCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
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

  useEffect(() => {
    if (!isActive) return;
    let active = true;
    void fetchDepositSettingsResult().then((res) => {
      if (!active || res.error) return;
      const addr = res.data?.ton_receiving_address ?? null;
      if (addr && !isPlaceholderTonAddress(addr)) {
        setReceivingAddress(addr);
      } else {
        setReceivingAddress(null);
      }
    });
    return () => { active = false; };
  }, [isActive]);

  useEffect(() => {
    if (!receivingAddress) {
      setQrDataUrl(null);
      return;
    }
    let active = true;
    const transferUri = `ton://transfer/${receivingAddress}`;
    void QRCode.toDataURL(transferUri, {
      width: 164,
      margin: 1,
      color: { dark: '#080B10', light: '#FFFFFF' },
    }).then((url) => {
      if (active) setQrDataUrl(url);
    }).catch(() => {
      if (active) setQrDataUrl(null);
    });
    return () => { active = false; };
  }, [receivingAddress]);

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

  const displayBalance = useLiveCounter(profile?.balance ?? 0, miningRate, Boolean(profile && connected), profile?.last_mine_at, true);

  if (!profile) return null;

  const amountNum = amount === '' ? (selectedPlan ? selectedPlan.price : 0) : (parseFloat(amount) || 0);
  const amountReady = amountNum > 0 && (mode === 'plans' ? Boolean(selectedPlan) : amountNum >= MIN_CUSTOM_DEPOSIT);
  const stepDone1 = connected && !needsReconnect;
  const stepDone2 = stepDone1 && amountReady;
  const stepDone3 = depositStatus === 'confirmed';

  const handleCopyWallet = async () => {
    if (!walletAddress) return;
    const copied = await copyText(walletAddress);
    if (!copied) return;
    haptic('success');
    play('tap');
    setWalletCopied(true);
    setTimeout(() => setWalletCopied(false), 2000);
  };

  const handleCopyReceiving = async () => {
    if (!receivingAddress) return;
    const copied = await copyText(receivingAddress);
    if (!copied) return;
    haptic('success');
    play('tap');
    setReceivingAddressCopied(true);
    setTimeout(() => setReceivingAddressCopied(false), 2000);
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
        <div className="xvn-stage-spotlight rounded-3xl border xvn-hairline-border p-8 text-center max-w-sm w-full animate-bounce-in">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mx-auto mb-4">
            <Check size={32} className="text-emerald-400" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{t.deposit_confirmed}</h2>
          <p className="text-sm text-gray-400 mb-2">
            {t.deposit_confirmed_desc.replace('{amount}', formatBalance(amountNum))}
          </p>
          {selectedPlan && (
            <p className="text-xs text-xvn-volt mb-4">{t.plan_now_active.replace('{plan}', getNodeTierName(selectedPlan.name, lang))}</p>
          )}
          <button
            type="button"
            onClick={() => { setDepositStatus('idle'); setAmount(''); setSelectedPlan(null); onBack(); }}
            className="w-full min-h-[44px] py-3 rounded-xl btn-xvn-primary font-bold btn-press"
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
        <div className="xvn-stage-spotlight rounded-3xl border xvn-hairline-border p-8 text-center max-w-sm w-full">
          <div className="w-16 h-16 rounded-2xl bg-amber-400/10 border border-amber-400/25 flex items-center justify-center mx-auto mb-4">
            <Clock size={32} className="text-amber-400" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{t.deposit_pending}</h2>
          <p className="text-sm text-gray-400 mb-6">
            {t.deposit_pending_desc}
          </p>
          <button
            type="button"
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
      <ScreenHeader
        kicker={copy.vault_title}
        title={copy.vault_fund}
        subtitle={t.deposit_title}
        onBack={onBack}
      />

      {/* Guided 3-Step Funding Stepper */}
      <div className="grid grid-cols-3 gap-2 pb-5 mb-6 border-b xvn-hairline-border">
        {[
          { step: 1, label: copy.dep_step_wallet, done: stepDone1, active: !stepDone1 },
          { step: 2, label: copy.dep_step_amount, done: stepDone2, active: stepDone1 && !stepDone2 },
          { step: 3, label: copy.dep_step_transfer, done: stepDone3, active: stepDone2 && !stepDone3 },
        ].map((item) => (
          <div
            key={item.step}
            className={`rounded-2xl border p-2.5 sm:p-3 transition-colors ${
              item.done
                ? 'border-emerald-500/35 bg-emerald-500/10'
                : item.active
                ? 'border-xvn-teal/50 bg-xvn-teal/10'
                : 'xvn-hairline-border opacity-75'
            }`}
          >
            <div className="flex items-center gap-1.5 mb-1">
              <span className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                item.done
                  ? 'bg-emerald-500 text-white'
                  : item.active
                  ? 'bg-xvn-teal text-white'
                  : 'border xvn-hairline-border text-gray-400'
              }`}>
                {item.done ? <Check size={11} /> : item.step}
              </span>
              <span className="text-[11px] font-semibold text-white truncate">{item.label}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Asymmetric Desktop Funding Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Wallet, Plan/Amount Configurator & Submit */}
        <div className="lg:col-span-7 min-w-0">
          <div className="xvn-stage-spotlight pb-4 mb-5 border-b xvn-hairline-border flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-wider text-gray-500">{t.current_balance}</p>
              <p className="font-display numeric-display balance-value text-2xl sm:text-3xl font-extrabold text-white break-words mt-0.5">
                {formatBalance(displayBalance)} <span className="text-sm text-xvn-volt whitespace-nowrap">AVX</span>
              </p>
              <div className="flex items-center gap-1.5 mt-1 min-w-0">
                <Activity size={12} className="text-emerald-400 shrink-0" />
                <span className="text-[11px] text-gray-400 leading-snug tabular-nums">{t.mining_at} {formatMiningRate(miningRate)} {t.avx_per_hr}</span>
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[11px] text-gray-500">{t.status}</p>
              <p className={`text-sm font-bold ${profile.verified_deposit ? 'text-emerald-400' : 'text-amber-400'}`}>
                {profile.verified_deposit ? t.status_paid : t.status_free}
              </p>
            </div>
          </div>

          {!connected ? (
            <button
              type="button"
              onClick={() => { haptic('medium'); connect(); }}
              className="w-full min-h-[48px] py-3 rounded-xl mb-5 btn-xvn-primary font-semibold text-sm btn-press flex items-center justify-center gap-2"
            >
              <Wallet size={18} className="shrink-0" />
              {t.connect_wallet_deposit}
            </button>
          ) : (
            <div className="pb-4 mb-5 border-b xvn-hairline-border space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Wallet size={14} className="text-emerald-400 shrink-0" />
                  <p className="text-xs text-gray-300">{t.wallet_connected_label}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyWallet()}
                  className="flex items-center gap-1.5 min-h-[36px] text-[11px] text-xvn-volt font-mono btn-press shrink-0"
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
                      type="button"
                      onClick={() => { haptic('medium'); connect(); }}
                      className="min-h-[44px] py-2 rounded-lg btn-xvn-primary font-semibold text-xs btn-press flex items-center justify-center gap-1.5"
                    >
                      <Wallet size={14} /> {t.reconnect_wallet}
                    </button>
                    <button
                      type="button"
                      onClick={() => { haptic('medium'); disconnect(); }}
                      className="py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 font-medium text-xs btn-press flex items-center justify-center gap-1.5"
                    >
                      <Unlink size={14} /> {t.disconnect}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => { haptic('medium'); disconnect(); }}
                  className="text-xs text-red-400 hover:underline font-medium inline-flex items-center gap-1.5 btn-press"
                >
                  <Unlink size={13} /> {t.disconnect}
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

          <nav className="flex items-center gap-6 border-b xvn-hairline-border mb-5">
            <button
              type="button"
              onClick={() => { haptic('light'); setMode('plans'); setSelectedPlan(null); setAmount(''); }}
              className={`relative min-h-[44px] py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap ${mode === 'plans' ? 'text-xvn-volt' : 'text-gray-400 hover:text-gray-200'}`}
            >
              {t.mining_plans_tab}
              {mode === 'plans' && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-xvn-teal" />}
            </button>
            <button
              type="button"
              onClick={() => { haptic('light'); setMode('custom'); setSelectedPlan(null); setAmount(''); }}
              className={`relative min-h-[44px] py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap ${mode === 'custom' ? 'text-xvn-volt' : 'text-gray-400 hover:text-gray-200'}`}
            >
              {t.custom_amount_tab}
              {mode === 'custom' && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-xvn-teal" />}
            </button>
          </nav>

          {mode === 'plans' && (
            <div className="mb-5">
              {plansLoading && (
                <div className="py-10 text-center border-y xvn-hairline-border">
                  <Loader2 size={22} className="text-xvn-volt animate-spin mx-auto mb-2" />
                  <p className="text-sm text-gray-400">{t.loading_plans}</p>
                </div>
              )}

              {!plansLoading && plansError && (
                <div className="py-8 text-center border-y border-red-500/20">
                  <AlertCircle size={26} className="text-red-400 mx-auto mb-2" />
                  <p className="text-sm text-red-300 mb-4">{plansError}</p>
                  <button
                    type="button"
                    onClick={() => void loadPlans()}
                    className="btn-xvn-primary min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 btn-press"
                  >
                    <RefreshCw size={14} /> {t.retry}
                  </button>
                </div>
              )}

              {!plansLoading && !plansError && plans.length === 0 && (
                <div className="py-10 text-center border-y xvn-hairline-border">
                  <Pickaxe size={24} className="text-xvn-volt mx-auto mb-3" />
                  <p className="text-sm font-semibold text-white mb-1">{t.no_plans_title}</p>
                  <p className="text-xs text-gray-400 mb-4">{t.no_plans_desc}</p>
                  <button
                    type="button"
                    onClick={() => void loadPlans()}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-xvn-silver/20 text-xs font-semibold text-xvn-volt hover:border-xvn-teal/40 inline-flex items-center gap-1.5 btn-press"
                  >
                    <RefreshCw size={14} /> {t.retry}
                  </button>
                </div>
              )}

              {plans.length > 0 && (
                <div className="xvn-divide-hairline border-y xvn-hairline-border">
                  {plans.map((plan) => {
                    const baseIcon = resolvePlanIcon(plan.icon, plan.name, plan.sort_order);
                    const Icon = resolveComputeNodeIcon(plan.icon, plan.name, plan.sort_order, baseIcon);
                    const colors = getPlanCardColors(plan.name);
                    const tierCode = getNodeTierCode(plan.name, plan.sort_order);
                    const isCurrent = profile.plan_id === plan.id;
                    const isSelected = selectedPlan?.id === plan.id;
                    const currentPlan = plans.find((p) => p.id === profile.plan_id)
                      ?? (fallbackCurrentPlan && fallbackCurrentPlan.id === profile.plan_id ? fallbackCurrentPlan : undefined);
                    const currentPlanPrice = currentPlan ? currentPlan.price : 0;
                    const isLowerOrEqualTier = plan.price > 0 && plan.price <= currentPlanPrice && !isCurrent;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => handleSelectPlan(plan)}
                        disabled={isCurrent || isLowerOrEqualTier}
                        className={`w-full min-h-[60px] py-3.5 px-2.5 flex items-center justify-between gap-2 btn-press text-left transition-colors ${
                          isSelected ? 'bg-xvn-teal/15 rounded-2xl'
                          : isCurrent ? 'opacity-85'
                          : isLowerOrEqualTier ? 'opacity-70'
                          : 'hover:bg-xvn-teal/[0.04]'
                        }`}
                      >
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <div className={`w-10 h-10 rounded-xl border ${colors.border} ${colors.bg} flex items-center justify-center flex-shrink-0`}>
                            <Icon size={18} className={colors.text} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {tierCode && (
                                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--xvn-surface-inset)] border xvn-hairline-border text-xvn-volt shrink-0">
                                  {tierCode}
                                </span>
                              )}
                              <p className="text-sm font-semibold text-white truncate">{getNodeTierName(plan.name, lang)}</p>
                              {isCurrent && <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-0.5 shrink-0"><Check size={10} /> {t.active}</span>}
                              {isLowerOrEqualTier && <span className="text-[10px] text-gray-500 font-bold shrink-0">{t.locked}</span>}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                              <span className="numeric-display text-[10px] text-xvn-volt">{formatMiningRate(plan.mining_rate)} {t.avx_per_hr}</span>
                              <span className="text-[10px] text-amber-400">{plan.daily_roi}% {t.daily_roi}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="numeric-display text-sm font-bold text-xvn-volt whitespace-nowrap">{plan.price} TON</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {mode === 'custom' && (
            <div className="mb-5 rounded-3xl border xvn-hairline-border p-4 sm:p-5 xvn-stage-spotlight">
              <div className="py-2 border-b xvn-hairline-border mb-2">
                <div className="flex min-w-0 items-center gap-2">
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="min-w-0 flex-1 bg-transparent pr-2 font-display text-3xl font-extrabold text-white outline-none placeholder:text-gray-600 tabular-nums"
                  />
                  <span className="shrink-0 pl-1 pr-1 text-sm font-bold text-xvn-volt">TON</span>
                </div>
              </div>
              <p className="text-[11px] text-gray-500 mb-3">{t.minimum_deposit.replace('{amount}', String(MIN_CUSTOM_DEPOSIT))}</p>
              <div className="grid grid-cols-4 gap-2">
                {[5, 10, 50, 100].map((amt) => (
                  <button key={amt} type="button" onClick={() => { haptic('light'); setAmount(String(amt)); }}
                    className="min-h-[44px] py-2 rounded-xl border border-xvn-silver/20 text-xs font-semibold text-gray-300 hover:border-xvn-teal/45 btn-press">{amt} TON
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 mb-3 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
              <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
              <p className="text-sm text-red-400">{error}</p>
            </div>
          )}

          <button
            type="button"
            onClick={handleDeposit}
            disabled={submitting || !connected || amountNum <= 0 || (mode === 'plans' && !selectedPlan) || (mode === 'custom' && amountNum < MIN_CUSTOM_DEPOSIT)}
            className="w-full min-h-[50px] py-4 rounded-2xl font-bold text-base btn-press btn-xvn-primary disabled:opacity-50 mb-3"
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

          <p className="text-[11px] text-gray-500 text-center">
            {t.deposits_verified_auto}
          </p>
        </div>

        {/* Right: Receiving TON Endpoint / QR + Manifest + Deposit History */}
        <aside className="lg:col-span-5 space-y-6 min-w-0">
          {/* Receiving TON Endpoint & QR Presenter */}
          <div className="rounded-3xl border xvn-hairline-border p-5 xvn-stage-spotlight">
            <div className="flex items-center gap-2 mb-3">
              <QrCode size={16} className="text-xvn-volt shrink-0" />
              <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-xvn-volt">
                {copy.dep_address_title}
              </h2>
            </div>

            {receivingAddress ? (
              <div className="space-y-3">
                {qrDataUrl && (
                  <div className="bg-white p-2.5 rounded-2xl w-fit mx-auto shadow-sm">
                    <img src={qrDataUrl} alt={copy.dep_address_title} className="w-36 h-36 block" />
                  </div>
                )}
                <div className="border-y xvn-hairline-border py-2.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-white break-all">{receivingAddress}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyReceiving()}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-xvn-volt hover:bg-xvn-teal/10 shrink-0 btn-press"
                    aria-label={t.copy}
                  >
                    {receivingAddressCopied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                  </button>
                </div>
                <p className="text-[11px] text-gray-400 text-center">{copy.dep_qr_caption}</p>
              </div>
            ) : (
              <p className="text-xs text-gray-400 leading-relaxed">{copy.dep_address_demo}</p>
            )}
          </div>

          {/* Transaction Manifest */}
          {amountNum > 0 && (
            <div className="rounded-3xl border xvn-hairline-border p-5">
              <div className="xvn-divide-hairline">
                {selectedPlan && <div className="py-2 flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.plan}</span><span className="text-white text-right break-words font-semibold">{getNodeTierName(selectedPlan.name, lang)}</span></div>}
                <div className="py-2 flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.amount}</span><span className="text-white text-right tabular-nums font-semibold">{formatBalance(amountNum)} TON</span></div>
                <div className="py-2 flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.network}</span><span className="text-white text-right">{t.ton_blockchain}</span></div>
                <div className="py-2 flex justify-between gap-3 text-xs"><span className="text-gray-500 shrink-0">{t.verification}</span><span className="text-emerald-400 text-right">{t.on_chain_auto}</span></div>
              </div>
            </div>
          )}

          {/* Deposit History Ledger */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400 mb-2">{t.deposit_history}</p>
            {historyLoading && history.length === 0 ? (
              <div className="py-6 text-center border-y xvn-hairline-border">
                <Loader2 size={18} className="text-xvn-volt animate-spin mx-auto mb-1.5" />
                <p className="text-xs text-gray-500">{t.loading}</p>
              </div>
            ) : historyError && history.length === 0 ? (
              <div className="py-6 text-center border-y border-red-500/20">
                <AlertCircle size={20} className="text-red-400 mx-auto mb-1.5" />
                <p className="text-xs text-red-300 mb-3">{historyError}</p>
                <button
                  type="button"
                  onClick={() => void loadHistory(false, true)}
                  className="btn-xvn-primary min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 btn-press"
                >
                  <RefreshCw size={12} /> {t.retry}
                </button>
              </div>
            ) : history.length === 0 ? (
              <div className="py-6 text-center border-y xvn-hairline-border">
                <p className="text-xs text-gray-500">{t.no_transactions}</p>
              </div>
            ) : (
              <div className="xvn-divide-hairline border-y xvn-hairline-border">
                {history.map((dv) => (
                  <div key={dv.id} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white tabular-nums">{formatBalance(dv.amount)} {dv.token}</p>
                      <p className="text-[10px] text-gray-500">{formatDateTime(dv.verified_at ?? dv.created_at, lang)}</p>
                    </div>
                    <div className="shrink-0">{statusBadge(dv.status, t)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </PageShell>
  );
}
