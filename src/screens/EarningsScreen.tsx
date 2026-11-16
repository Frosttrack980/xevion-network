import { useState, useEffect } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { useLanguage } from '@/hooks/useLanguage';
import { fetchSwapHistory, fetchTransactions, fetchWithdrawalRequests } from '@/lib/api';
import { formatBalance, formatDateTime } from '@/lib/format';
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
  deposit: 'text-neon-green',
  withdraw: 'text-red-400',
  mining: 'text-neon-cyan',
  referral: 'text-blue-400',
  daily: 'text-yellow-400',
  spin: 'text-pink-400',
  task: 'text-orange-400',
  plan: 'text-orange-400',
  swap: 'text-neon-cyan',
};

export function EarningsScreen({ onNavigate }: { onNavigate: (s: Screen) => void }) {
  const { profile, miningRate } = useProfile();
  const { connected } = useWallet();
  const { t } = useLanguage();
  const { play } = useSound();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [swapHistory, setSwapHistory] = useState<SwapTransaction[]>([]);
  const [withdrawalRequests, setWithdrawalRequests] = useState<WithdrawalRequest[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!profile) return;
    let active = true;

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
      if (document.visibilityState === 'visible') void loadHistory();
    };
    document.addEventListener('visibilitychange', refreshOnResume);
    window.addEventListener('focus', refreshOnResume);

    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshOnResume);
      window.removeEventListener('focus', refreshOnResume);
    };
  }, [profile?.id, profile?.tg_id]);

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
    const fromToken = swap.direction === 'mnx_to_ton' ? 'MNX' : 'TON';
    const toToken = swap.direction === 'mnx_to_ton' ? 'TON' : 'MNX';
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
      token: swap.direction === 'ton_to_mnx' ? 'MNX' : 'TON',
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
      && (transaction.token === null || transaction.token === 'MNX')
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
        <div className="glass-card rounded-2xl p-4">
          <ArrowDownToLine size={20} className="text-neon-green mb-2" />
          <p className="text-lg font-bold text-white tabular-nums">{totalEarnings === null ? '…' : `${formatBalance(totalEarnings)} MNX`}</p>
          <p className="text-[11px] text-gray-500">{t.total_earned}</p>
        </div>
        <div className="glass-card-cyan rounded-2xl p-4">
          <ArrowUpFromLine size={20} className="text-neon-cyan mb-2" />
          <p className="text-lg font-bold text-white tabular-nums">{totalWithdrawals === null ? '…' : `${formatBalance(totalWithdrawals)} TON`}</p>
          <p className="text-[11px] text-gray-500">{t.withdrawn}</p>
        </div>
      </div>

      {/* Action buttons */}
      <div className="grid grid-cols-2 gap-3 mb-6">
        <button
          onClick={() => { haptic('medium'); play('tap'); onNavigate('deposit'); }}
          className="py-3 rounded-xl bg-neon-green/10 border border-neon-green/30 text-neon-green font-medium text-sm btn-press flex items-center justify-center gap-2"
        >
          <ArrowDownToLine size={16} /> {t.deposit}
        </button>
        <button
          onClick={() => { haptic('medium'); play('tap'); onNavigate('withdraw'); }}
          className="py-3 rounded-xl bg-neon-cyan/10 border border-neon-cyan/30 text-neon-cyan font-medium text-sm btn-press flex items-center justify-center gap-2"
        >
          <ArrowUpFromLine size={16} /> {t.withdraw}
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar mb-4">
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => { haptic('light'); play('tap'); setFilter(f); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              filter === f
                ? 'bg-neon-green/20 text-neon-green border border-neon-green/30'
                : 'bg-navy-100 text-gray-400 border border-transparent'
            }`}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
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
            const fromToken = swap.direction === 'mnx_to_ton' ? 'MNX' : 'TON';
            const toToken = swap.direction === 'mnx_to_ton' ? 'TON' : 'MNX';
            const fromColor = 'text-white';
            const toColor = 'text-white';

            return (
              <div key={tx.id} className="glass-card flex min-w-0 items-start gap-3 rounded-xl p-3 sm:gap-4 sm:p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-50">
                  <Icon size={18} className={color} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white">Swap</p>
                  <div className="mt-1 inline-grid w-fit max-w-full min-w-0 grid-cols-[max-content_14px_max-content] items-center text-[11px] font-semibold tabular-nums sm:grid-cols-[max-content_18px_max-content] sm:text-[12px]">
                    <span className={`min-w-0 overflow-hidden text-ellipsis whitespace-nowrap ${fromColor}`}>
                      {formatBalance(Number(swap.amount_in))} {fromToken}
                    </span>
                    <span className="flex items-center justify-center text-white" aria-hidden="true">→</span>
                    <span className={`min-w-0 overflow-hidden text-ellipsis whitespace-nowrap ${toColor}`}>
                      {formatBalance(Number(swap.amount_out))} {toToken}
                    </span>
                  </div>
                  <div className="mt-1 flex min-w-0 items-center gap-2 text-[10px] text-gray-600">
                    <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{formatDateTime(tx.created_at)}</span>
                    {tx.status !== 'completed' && <span className="shrink-0 text-red-400">{tx.status}</span>}
                  </div>
                </div>
                <span className={`shrink-0 self-center whitespace-nowrap text-xs font-bold tabular-nums sm:text-sm ${tx.amount > 0 ? 'text-neon-green' : 'text-red-400'}`}>
                  {tx.amount > 0 ? '+' : tx.amount < 0 ? '−' : ''}{formatBalance(Math.abs(tx.amount))}
                </span>
              </div>
            );
          }

          return (
            <div key={tx.id} className="glass-card rounded-xl p-3 flex items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-navy-50 flex items-center justify-center">
                  <Icon size={18} className={color} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white capitalize">{tx.type === 'plan' ? 'Plan purchase' : tx.type}</p>
                  <p className="text-[10px] text-gray-500 break-all">
                    {tx.description} - {formatDateTime(tx.created_at)}
                  </p>
                  {tx.status !== 'completed' && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded mt-0.5 inline-block ${
                      tx.status === 'pending' ? 'bg-yellow-500/20 text-yellow-400'
                      : tx.status === 'approved' ? 'bg-blue-500/20 text-blue-400'
                      : tx.status === 'paid' ? 'bg-neon-green/20 text-neon-green'
                      : tx.status === 'rejected' || tx.status === 'failed' ? 'bg-red-500/20 text-red-400'
                      : 'bg-gray-500/20 text-gray-400'
                    }`}>
                      {tx.status}
                    </span>
                  )}
                </div>
              </div>
              <span className={`text-sm font-bold flex-shrink-0 tabular-nums ${tx.amount > 0 ? 'text-neon-green' : 'text-red-400'}`}>
                {tx.amount > 0 ? '+' : ''}{formatBalance(tx.amount)}
              </span>
            </div>
          );
        })}
      </div>
    </PageShell>
  );
}
