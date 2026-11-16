import { useState, useEffect } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { useLanguage } from '@/hooks/useLanguage';
import { getPlanName } from '@/lib/planNames';
import { useSound } from '@/hooks/useSound';
import { fetchInvestmentPlans, fetchDepositVerifications, submitDeposit, retryPendingDeposits } from '@/lib/api';
import { haptic } from '@/lib/telegram';
import { formatBalance, formatDateTime, formatMiningRate } from '@/lib/format';
import { copyText } from '@/lib/clipboard';
import type { InvestmentPlan, DepositVerification } from '@/lib/supabase';
import { supabase } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import {
  ArrowLeft, Wallet, Check, Copy, Crown, Gem,
  Diamond, Award, Star, Sparkles, Rocket, Pickaxe, Loader2, AlertCircle,
  Clock, XCircle, Unlink,
} from 'lucide-react';

const FALLBACK_TON_ADDRESS = 'UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E';
const MIN_CUSTOM_DEPOSIT = 5;

const planIcons: Record<string, typeof Pickaxe> = {
  'Free Plan': Pickaxe, Starter: Rocket, Bronze: Award, Silver: Star,
  Gold: Crown, Platinum: Sparkles, Diamond, Emerald: Gem, Ruby: Gem, Whale: Crown,
};
const planColors: Record<string, { text: string; bg: string; border: string }> = {
  'Free Plan': { text: 'text-gray-400', bg: 'bg-gray-400/10', border: 'border-gray-400/20' },
  Starter: { text: 'text-blue-400', bg: 'bg-blue-400/10', border: 'border-blue-400/30' },
  Bronze: { text: 'text-orange-400', bg: 'bg-orange-400/10', border: 'border-orange-400/30' },
  Silver: { text: 'text-slate-300', bg: 'bg-slate-300/10', border: 'border-slate-300/30' },
  Gold: { text: 'text-yellow-400', bg: 'bg-yellow-400/10', border: 'border-yellow-400/30' },
  Platinum: { text: 'text-neon-cyan', bg: 'bg-neon-cyan/10', border: 'border-neon-cyan/30' },
  Diamond: { text: 'text-neon-green', bg: 'bg-neon-green/10', border: 'border-neon-green/30' },
  Emerald: { text: 'text-emerald-400', bg: 'bg-emerald-400/10', border: 'border-emerald-400/30' },
  Ruby: { text: 'text-red-400', bg: 'bg-red-400/10', border: 'border-red-400/30' },
  Whale: { text: 'text-pink-400', bg: 'bg-pink-400/10', border: 'border-pink-400/30' },
};

function statusBadge(status: DepositVerification['status'], t: ReturnType<typeof useLanguage>['t']) {
  if (status === 'confirmed') return <span className="flex items-center gap-1 text-[10px] text-neon-green font-bold"><Check size={10} /> {t.confirmed}</span>;
  if (status === 'failed') return <span className="flex items-center gap-1 text-[10px] text-red-400 font-bold"><XCircle size={10} /> {t.failed}</span>;
  return <span className="flex items-center gap-1 text-[10px] text-yellow-400 font-bold"><Clock size={10} /> {t.pending}</span>;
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

export function DepositScreen({ onBack }: { onBack: () => void }) {
  const { profile, refresh, miningRate } = useProfile();
  const { connected, walletAddress, connect, disconnect, sendTransaction, walletError } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();

  const [plans, setPlans] = useState<InvestmentPlan[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<InvestmentPlan | null>(null);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<'plans' | 'custom'>('plans');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [depositStatus, setDepositStatus] = useState<'idle' | 'pending' | 'confirmed' | 'failed'>('idle');
  const [history, setHistory] = useState<DepositVerification[]>([]);
  const [walletCopied, setWalletCopied] = useState(false);
  const [tonReceivingAddress, setTonReceivingAddress] = useState(FALLBACK_TON_ADDRESS);

  useEffect(() => {
    supabase
      .from('deposit_settings')
      .select('ton_receiving_address')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.ton_receiving_address) setTonReceivingAddress(data.ton_receiving_address);
      });
    fetchInvestmentPlans().then((p) => setPlans(p.filter((pl) => pl.price > 0)));
    if (profile) {
      const loadHistory = async (retryPending = false) => {
        const confirmed = retryPending ? await retryPendingDeposits(profile.id, profile.tg_id) : false;
        const deposits = await fetchDepositVerifications(profile.id, profile.tg_id);
        setHistory(uniqueDeposits(deposits));
        if (confirmed) await refresh();
      };
      void loadHistory(true);
      const retryInterval = window.setInterval(() => {
        if (document.visibilityState === 'visible') void loadHistory(true);
      }, 15000);
      const refreshOnResume = () => {
        if (document.visibilityState === 'visible') void loadHistory();
      };
      document.addEventListener('visibilitychange', refreshOnResume);
      window.addEventListener('focus', refreshOnResume);
      return () => {
        window.clearInterval(retryInterval);
        document.removeEventListener('visibilitychange', refreshOnResume);
        window.removeEventListener('focus', refreshOnResume);
      };
    }
  }, [profile?.id]);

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
      const { data: latestSettings, error: settingsError } = await supabase
        .from('deposit_settings')
        .select('ton_receiving_address')
        .eq('id', 1)
        .maybeSingle();

      const currentReceivingAddress = latestSettings?.ton_receiving_address;
      if (settingsError || !currentReceivingAddress) {
        setError('Deposit address is temporarily unavailable. Please try again.');
        setDepositStatus('failed');
        play('error');
        setSubmitting(false);
        return;
      }

      setTonReceivingAddress(currentReceivingAddress);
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
        setError(depositResult.error);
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

      const deposits = await fetchDepositVerifications(profile.id, profile.tg_id);
      setHistory(uniqueDeposits(deposits));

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
        <div className="glass-card rounded-3xl p-8 text-center max-w-sm w-full animate-bounce-in">
          <div className="w-16 h-16 rounded-full bg-neon-green/10 flex items-center justify-center mx-auto mb-4">
            <Check size={32} className="text-neon-green" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{t.deposit_confirmed}</h2>
          <p className="text-sm text-gray-400 mb-2">
            {t.deposit_confirmed_desc.replace('{amount}', formatBalance(amountNum))}
          </p>
          {selectedPlan && (
            <p className="text-xs text-neon-cyan mb-4">{t.plan_now_active.replace('{plan}', getPlanName(selectedPlan.name, lang))}</p>
          )}
          <button
            onClick={() => { setDepositStatus('idle'); setAmount(''); setSelectedPlan(null); onBack(); }}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-neon-green to-neon-cyan text-navy-300 font-bold btn-press"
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
          <div className="w-16 h-16 rounded-full bg-yellow-400/10 flex items-center justify-center mx-auto mb-4">
            <Clock size={32} className="text-yellow-400 animate-pulse" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{t.deposit_pending}</h2>
          <p className="text-sm text-gray-400 mb-6">
            {t.deposit_pending_desc}
          </p>
          <button
            onClick={() => { setDepositStatus('idle'); onBack(); }}
            className="w-full py-3 rounded-xl border border-yellow-400/30 text-yellow-400 font-bold btn-press"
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
          <ArrowLeft size={20} className="text-neon-green" />
        </button>
        <h1 className="text-2xl font-bold gradient-text">{t.deposit_title}</h1>
      </div>

      {/* Balance — live mining counter */}
      <div className="glass-card rounded-2xl p-4 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] text-gray-500">{t.current_balance}</p>
            <p className="numeric-display balance-value text-2xl font-bold text-neon-green glow-green">{formatBalance(displayBalance)} MNX</p>
            <div className="flex items-center gap-1.5 mt-1">
              <div className="w-1.5 h-1.5 rounded-full bg-neon-green animate-pulse" />
              <span className="text-[10px] text-gray-500">{t.mining_at} {formatMiningRate(miningRate)} MNX/hr</span>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-gray-500">{t.status}</p>
            <p className={`text-sm font-bold ${profile.verified_deposit ? 'text-neon-green' : 'text-yellow-400'}`}>
              {profile.verified_deposit ? t.status_paid : t.status_free}
            </p>
          </div>
        </div>
      </div>

      {/* Wallet Connection */}
      {!connected ? (
        <button
          onClick={() => { haptic('medium'); connect(); }}
          className="w-full py-3 rounded-xl mb-4 bg-gradient-to-r from-neon-green/20 to-neon-cyan/20 border border-neon-green/30 text-neon-green font-semibold text-sm btn-press flex items-center justify-center gap-2"
        >
          <Wallet size={18} />
          {t.connect_wallet_deposit}
        </button>
      ) : (
        <div className="glass-card rounded-xl p-3 mb-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-neon-green animate-pulse" />
              <p className="text-xs text-gray-300">{t.wallet_connected_label}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyWallet()}
              className="flex items-center gap-1.5 text-[10px] text-neon-cyan font-mono btn-press"
              title={walletCopied ? t.copied : t.copy}
            >
              <span>{walletAddress?.slice(0, 8)}...{walletAddress?.slice(-6)}</span>
              {walletCopied ? <Check size={13} /> : <Copy size={13} />}
            </button>
          </div>
          <button
            onClick={() => { haptic('medium'); disconnect(); }}
            className="w-full py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 font-medium text-xs btn-press flex items-center justify-center gap-2"
          >
            <Unlink size={14} /> {t.disconnect}
          </button>
        </div>
      )}

      {walletError && (!profile.wallet_address || connected) && (
        <div className="flex items-center gap-2 mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
          <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
          <p className="text-xs text-red-400">{t.wallet_in_use}</p>
        </div>
      )}

      {/* Mode toggle */}
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => { haptic('light'); setMode('plans'); setSelectedPlan(null); setAmount(''); }}
          className={`flex-1 py-2 rounded-xl text-xs font-bold btn-press ${mode === 'plans' ? 'bg-neon-green/20 text-neon-green border border-neon-green/30' : 'bg-navy-100 text-gray-400'}`}
        >
          {t.mining_plans_tab}
        </button>
        <button
          onClick={() => { haptic('light'); setMode('custom'); setSelectedPlan(null); setAmount(''); }}
          className={`flex-1 py-2 rounded-xl text-xs font-bold btn-press ${mode === 'custom' ? 'bg-neon-green/20 text-neon-green border border-neon-green/30' : 'bg-navy-100 text-gray-400'}`}
        >
          {t.custom_amount_tab}
        </button>
      </div>

      {/* Mining Plans */}
      {mode === 'plans' && (
        <div className="space-y-2 mb-4">
          {plans.map((plan) => {
            const Icon = planIcons[plan.name] || Pickaxe;
            const colors = planColors[plan.name] || planColors['Free Plan'];
            const isCurrent = profile.plan_id === plan.id;
            const isSelected = selectedPlan?.id === plan.id;
            const currentPlan = plans.find((p) => p.id === profile.plan_id);
            const currentPlanPrice = currentPlan ? currentPlan.price : 0;
            const isLowerOrEqualTier = plan.price > 0 && plan.price <= currentPlanPrice && !isCurrent;
            return (
              <button
                key={plan.id}
                onClick={() => handleSelectPlan(plan)}
                disabled={isCurrent || isLowerOrEqualTier}
                className={`w-full rounded-2xl p-3 flex items-center justify-between btn-press border text-left ${
                  isSelected ? 'glass-card border-neon-green/40 shadow-neon-green'
                  : isCurrent ? 'bg-navy-100 border-neon-green/20 opacity-60'
                  : isLowerOrEqualTier ? 'bg-navy-100/40 border-gray-700/30 opacity-50'
                  : `bg-navy-100/60 ${colors.border}`
                }`}
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className={`w-10 h-10 rounded-xl ${colors.bg} flex items-center justify-center flex-shrink-0`}>
                    <Icon size={18} className={colors.text} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-white">{getPlanName(plan.name, lang)}</p>
                      {isCurrent && <span className="text-[9px] px-1.5 py-0.5 rounded bg-neon-green/20 text-neon-green font-bold flex items-center gap-0.5"><Check size={10} /> {t.active}</span>}
                      {isLowerOrEqualTier && <span className="text-[9px] px-1.5 py-0.5 rounded bg-gray-600/20 text-gray-500 font-bold">{t.locked}</span>}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5">
                      <span className="numeric-display text-[10px] text-neon-cyan">{formatMiningRate(plan.mining_rate)} MNX/hr</span>
                      <span className="text-[10px] text-yellow-400">{plan.daily_roi}% {t.daily_roi}</span>
                    </div>
                  </div>
                </div>
                <div className="text-right flex-shrink-0 ml-2">
                  <p className="numeric-display text-sm font-bold text-neon-green">{plan.price} TON</p>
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
              <span className="shrink-0 pl-1 pr-1 text-sm font-medium text-neon-green">TON</span>
            </div>
          </div>
          <p className="text-[11px] text-gray-500 mb-3">{t.minimum_deposit.replace('{amount}', String(MIN_CUSTOM_DEPOSIT))}</p>
          <div className="grid grid-cols-4 gap-2">
            {[5, 10, 50, 100].map((amt) => (
              <button key={amt} onClick={() => { haptic('light'); setAmount(String(amt)); }}
                className="py-2 rounded-lg bg-navy-100 text-xs font-medium text-gray-300 btn-press">{amt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Summary */}
      {amountNum > 0 && (
        <div className="glass-card rounded-xl p-3 mb-4 space-y-1">
          {selectedPlan && <div className="flex justify-between text-xs"><span className="text-gray-500">{t.plan}</span><span className="text-white">{getPlanName(selectedPlan.name, lang)}</span></div>}
          <div className="flex justify-between text-xs"><span className="text-gray-500">{t.amount}</span><span className="text-white">{formatBalance(amountNum)} TON</span></div>
          <div className="flex justify-between text-xs"><span className="text-gray-500">{t.network}</span><span className="text-white">{t.ton_blockchain}</span></div>
          <div className="flex justify-between text-xs"><span className="text-gray-500">{t.verification}</span><span className="text-neon-green">{t.on_chain_auto}</span></div>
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
        className="w-full py-4 rounded-2xl font-bold text-base btn-press bg-gradient-to-r from-neon-green to-neon-cyan text-navy-300 shadow-neon-green-lg disabled:opacity-50 mb-4"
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
        {history.length === 0 ? (
          <div className="glass-card rounded-xl p-4 text-center">
            <p className="text-xs text-gray-500">{t.no_transactions}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {history.map((dv) => (
              <div key={dv.id} className="glass-card rounded-xl p-3 flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-white">{formatBalance(dv.amount)} {dv.token}</p>
                  <p className="text-[10px] text-gray-500">{formatDateTime(dv.verified_at ?? dv.created_at)}</p>
                </div>
                {statusBadge(dv.status, t)}
              </div>
            ))}
          </div>
        )}
      </div>
    </PageShell>
  );
}
