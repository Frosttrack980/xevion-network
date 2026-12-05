import { useState, useEffect } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { useLanguage } from '@/hooks/useLanguage';
import { fetchSwapHistory, fetchTransactions, fetchWithdrawalRequests } from '@/lib/api';
import { formatBalance, formatDateTime } from '@/lib/format';
import { translateTransactionDescription, translateTransactionStatus, translateTransactionType } from '@/lib/localizeDynamic';
import { haptic } from '@/lib/telegram';
import { useSound } from '@/hooks/useSound';
import type { SwapTransaction, Transaction, WithdrawalRequest } from '@/lib/supabase';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Gift, Users, Target, Trophy, Pickaxe, Wallet } from 'lucide-react';
import type { Screen } from '@/components/BottomNav';
import { PageShell } from '@/components/PageShell';
import { useLiveCounter } from '@/hooks/useLiveCounter';

const typeIcons: Record<string, typeof Gift> = {
  deposit: ArrowDownToLine,
  withdraw: ArrowUpFromLine,
  mining: Pickaxe,
  referral: Users,
  daily: Gift,
  spin: Trophy,
  task: Target,
  plan: Wallet,
  swap: ArrowLeftRight,
};

const typeColors: Record<string, string> = {
  deposit: 'text-emerald-400',
  withdraw: 'text-red-400',
  mining: 'text-aurevix-sky',
  referral: 'text-aurevix-electric',
  daily: 'text-amber-400',
  spin: 'text-violet-400',
  task: 'text-sky-400',
  plan: 'text-aurevix-silver',
  swap: 'text-aurevix-sky',
};

export function EarningsScreen({ onNavigate, isActive = true }: { onNavigate: (s: Screen) => void; isActive?: boolean }) {
  const { profile, miningRate } = useProfile();
  const { connected } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [swapHistory, setSwapHistory] = useState<SwapTransaction[]>([]);
  const [withdrawalRequests, setWithdrawalRequests] = useState<WithdrawalRequest[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!profile || !isActive) return;
    let active = true;
    let lastResumeAt = 0;

    const loadHistory = async () => {
      try {
        const [transactionData, swapData, requestData] = await Promise.all([
          fetchTransactions(profile.id, profile.tg_id),
          fetchSwapHistory(profile.id, profile.tg_id),
          fetchWithdrawalRequests(profile.id, profile.tg_id),
        ]);
        if (!active) return;
        setTransactions(transactionData);
        setSwapHistory(swapData);
        setWithdrawalRequests(requestData ?? []);
        setLoading(false);
        setError(false);
      } catch {
        if (!active) return;
        setLoading(false);
        setError(true);
      }
    };

    void loadHistory();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadHistory();
    }, 8000);
    const refreshOnResume = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastResumeAt < 1500) return;
      lastResumeAt = now;
      void loadHistory();
    };
    document.addEventListener('visibilitychange', refreshOnResume);
    window.addEventListener('focus', refreshOnResume);

    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshOnResume);
      window.removeEventListener('focus', refreshOnResume);
    };
  }, [profile?.id, profile?.tg_id, isActive]);

  const liveTotalMined = useLiveCounter(
    profile?.total_mined ?? 0,
    miningRate,
    Boolean(profile && connected),
    profile?.last_mine_at,
  );

  if (!profile) return null;

  const uniqueTransactions = transactions.filter((transaction, index, allTransactions) => {
    const transactionKey = [
      transaction.type,
      transaction.amount,
      transaction.status,
      transaction.description ?? '',
      transaction.tx_hash ?? '',
      transaction.created_at,
    ].join('|');
    return index === allTransactions.findIndex((candidate) => [
      candidate.type,
      candidate.amount,
      candidate.status,
      candidate.description ?? '',
      candidate.tx_hash ?? '',
      candidate.created_at,
    ].join('|') === transactionKey);
  });
  const withdrawalTransactions: Transaction[] = withdrawalRequests.map((request) => ({
    id: `withdrawal-${request.id}`,
    profile_id: request.profile_id,
    type: 'withdraw',
    amount: -Math.abs(Number(request.amount)),
    status: request.status,
    description: 'Withdrawal request',
    created_at: request.created_at,
    tx_hash: request.tx_hash,
    token: request.token,
    admin_note: request.admin_note,
  }));
  const swapTransactions: Transaction[] = swapHistory.map((swap) => {
    const fromToken = swap.direction === 'mnx_to_ton' ? 'AVX' : 'TON';
    const toToken = swap.direction === 'mnx_to_ton' ? 'TON' : 'AVX';
    const amountIn = Number(swap.amount_in);
    const amountOut = Number(swap.amount_out);
    return {
      id: `swap-${swap.id}`,
      profile_id: swap.profile_id,
      type: 'swap',
      amount: swap.direction === 'ton_to_mnx' ? amountOut : -amountIn,
      status: swap.status,
      description: `Swap ${fromToken} → ${toToken} · ${formatBalance(amountIn)} ${fromToken} → ${formatBalance(amountOut)} ${toToken}`,
      created_at: swap.created_at,
      tx_hash: null,
      token: swap.direction === 'ton_to_mnx' ? 'AVX' : 'TON',
      admin_note: null,
    };
  });
  const nonWithdrawalTransactions = uniqueTransactions.filter((transaction) => transaction.type !== 'withdraw' && transaction.type !== 'swap');
  const displayTransactions = [...nonWithdrawalTransactions, ...swapTransactions, ...withdrawalTransactions].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  const filtered = filter === 'all' ? displayTransactions : displayTransactions.filter((t) => t.type === filter);
  const liveMiningAccrual = Math.max(liveTotalMined - profile.total_mined, 0);
  const nonMiningEarnings = loading ? null : nonWithdrawalTransactions
    .filter((transaction) => (
      transaction.amount > 0
      && transaction.type !== 'deposit'
      && transaction.type !== 'swap'
      && transaction.type !== 'mining'
      && (transaction.token === null || transaction.token === 'MNX' || transaction.token === 'AVX')
    ))
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const totalEarnings = nonMiningEarnings === null
    ? null
    : nonMiningEarnings + profile.total_mined + liveMiningAccrual;
  const totalWithdrawals = loading ? null : withdrawalRequests
    .filter((request) => request.token === 'TON' && request.status === 'paid' && Number(request.amount) > 0)
    .reduce((sum, request) => sum + Number(request.amount), 0);

  const filters = ['all', 'mining', 'deposit', 'plan', 'swap', 'withdraw', 'referral', 'daily', 'spin', 'task'];

  return (
    <PageShell>
      <h1 className="text-2xl font-bold gradient-text mb-6">{t.earnings_title}</h1>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <div className="glass-card rounded-2xl p-4 min-w-0 overflow-hidden">
          <ArrowDownToLine size={20} className="text-emerald-400 mb-2" />
          <p className="text-base sm:text-lg font-bold text-white tabular-nums break-words">{totalEarnings === null ? '…' : `${formatBalance(totalEarnings)} AVX`}</p>
          <p className="text-[11px] text-gray-500 truncate">{t.total_earned}</p>
        </div>
        <div className="glass-card-cyan rounded-2xl p-4 min-w-0 overflow-hidden">
          <ArrowUpFromLine size={20} className="text-aurevix-sky mb-2" />
          <p className="text-base sm:text-lg font-bold text-white tabular-nums break-words">{totalWithdrawals === null ? '…' : `${formatBalance(totalWithdrawals)} TON`}</p>
          <p className="text-[11px] text-gray-500 truncate">{t.withdrawn}</p>
        </div>
      </div>

      {/* Action buttons */}
      <div className="grid grid-cols-2 gap-3 mb-6">
        <button
          onClick={() => { haptic('medium'); play('tap'); onNavigate('deposit'); }}
          className="min-w-0 px-3 py-3 rounded-xl btn-aurevix-primary font-semibold text-sm btn-press flex items-center justify-center gap-2"
        >
          <ArrowDownToLine size={16} className="shrink-0" /> <span className="truncate">{t.deposit}</span>
        </button>
        <button
          onClick={() => { haptic('medium'); play('tap'); onNavigate('withdraw'); }}
          className="min-w-0 px-3 py-3 rounded-xl btn-aurevix-primary font-semibold text-sm btn-press flex items-center justify-center gap-2"
        >
          <ArrowUpFromLine size={16} className="shrink-0" /> <span className="truncate">{t.withdraw}</span>
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar mb-4">
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => { haptic('light'); play('tap'); setFilter(f); }}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
              filter === f
                ? 'bg-aurevix-electric/20 text-aurevix-sky border border-aurevix-electric/40'
                : 'bg-navy-100/70 text-gray-400 border border-aurevix-silver/10 hover:text-aurevix-silver'
            }`}
          >
            {translateTransactionType(f, t)}
          </button>
        ))}
      </div>

      {/* Transaction List */}
      <div className="space-y-2">
        {loading && (
          <div className="glass-card rounded-xl p-6 text-center">
            <p className="text-sm text-gray-500">{t.loading_transactions}</p>
          </div>
        )}
        {error && (
          <div className="glass-card rounded-xl p-6 text-center">
            <p className="text-sm text-red-400">{t.failed_load}</p>
          </div>
        )}
        {!loading && !error && filtered.length === 0 && (
          <div className="glass-card rounded-xl p-6 text-center">
            <p className="text-sm text-gray-500">{t.no_transactions_found}</p>
          </div>
        )}
        {filtered.map((tx) => {
          const Icon = typeIcons[tx.type] || Gift;
          const color = typeColors[tx.type] || 'text-gray-400';
          const swap = tx.type === 'swap'
            ? swapHistory.find((item) => `swap-${item.id}` === tx.id)
            : null;

          if (swap) {
            const fromToken = swap.direction === 'mnx_to_ton' ? 'AVX' : 'TON';
            const toToken = swap.direction === 'mnx_to_ton' ? 'TON' : 'AVX';
            const fromColor = 'text-white';
            const toColor = 'text-white';

            return (
              <div key={tx.id} className="glass-card flex min-w-0 items-start gap-3 rounded-xl p-3 sm:gap-4 sm:p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-100/80 border border-aurevix-silver/15">
                  <Icon size={18} className={color} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white">{t.tx_type_swap}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 text-[11px] font-semibold tabular-nums sm:text-[12px]">
                    <span className={`min-w-0 truncate ${fromColor}`}>
                      {formatBalance(Number(swap.amount_in))} {fromToken}
                    </span>
                    <span className="shrink-0 text-white" aria-hidden="true">→</span>
                    <span className={`min-w-0 truncate ${toColor}`}>
                      {formatBalance(Number(swap.amount_out))} {toToken}
                    </span>
                  </div>
                  <div className="mt-1 flex min-w-0 items-center gap-2 text-[10px] text-gray-600">
                    <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{formatDateTime(tx.created_at, lang)}</span>
                    {tx.status !== 'completed' && <span className="shrink-0 text-red-400">{translateTransactionStatus(tx.status, t)}</span>}
                  </div>
                </div>
                <span className={`shrink-0 self-center whitespace-nowrap text-xs font-bold tabular-nums sm:text-sm ${tx.amount > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {tx.amount > 0 ? '+' : tx.amount < 0 ? '−' : ''}{formatBalance(Math.abs(tx.amount))}
                </span>
              </div>
            );
          }

          const txCurrency = tx.token
            ? (tx.token.toUpperCase() === 'MNX' ? 'AVX' : tx.token.toUpperCase())
            : tx.type === 'task' || tx.type === 'daily' || tx.type === 'spin' || tx.type === 'mining'
            ? 'AVX'
            : null;

          return (
            <div key={tx.id} className="glass-card rounded-xl p-3 flex items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-navy-100/80 border border-aurevix-silver/15 flex items-center justify-center shrink-0">
                  <Icon size={18} className={color} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white">{translateTransactionType(tx.type, t)}</p>
                  <p className="text-[10px] text-gray-500 break-words">
                    {translateTransactionDescription(
                      tx.description ? tx.description.replace(/\bMNX\b/g, 'AVX').replace(/\bMintrix\b/gi, 'AUREVIX') : '',
                      t,
                      lang,
                      tx.type,
                    )} - {formatDateTime(tx.created_at, lang)}
                  </p>
                  {tx.status !== 'completed' && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded mt-0.5 inline-block ${
                      tx.status === 'pending' ? 'bg-amber-500/15 text-amber-400'
                      : tx.status === 'approved' ? 'bg-aurevix-electric/15 text-aurevix-sky'
                      : tx.status === 'paid' ? 'bg-emerald-500/15 text-emerald-400'
                      : tx.status === 'rejected' || tx.status === 'failed' ? 'bg-red-500/15 text-red-400'
                      : 'bg-gray-500/20 text-gray-400'
                    }`}>
                      {translateTransactionStatus(tx.status, t)}
                    </span>
                  )}
                </div>
              </div>
              <span className={`text-sm font-bold flex-shrink-0 whitespace-nowrap tabular-nums ${tx.amount > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {tx.amount > 0 ? '+' : ''}{formatBalance(tx.amount)}{txCurrency ? ` ${txCurrency}` : ''}
              </span>
            </div>
          );
        })}
      </div>
    </PageShell>
  );
}
