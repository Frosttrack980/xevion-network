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
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpFromLine,
  ArrowUpRight,
  Gift,
  Network,
  Target,
  Trophy,
  Cpu,
  Wallet,
  Flame,
  ChevronRight,
} from 'lucide-react';
import type { Screen } from '@/components/BottomNav';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import { getXevionCopy } from '@/lib/xevionCopy';
import { VaultAllocationBar } from '@/components/xevion/VaultAllocationBar';

type VaultTab = 'balances' | 'operations' | 'ledger';

const typeIcons: Record<string, typeof Gift> = {
  deposit: ArrowDownLeft,
  withdraw: ArrowUpRight,
  mining: Cpu,
  referral: Network,
  daily: Flame,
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
  const copy = getXevionCopy(lang);
  const [activeTab, setActiveTab] = useState<VaultTab>('balances');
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

  const liveBalance = useLiveCounter(
    profile?.balance ?? 0,
    miningRate,
    Boolean(profile && connected),
    profile?.last_mine_at,
    true,
  );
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
  const filtered = filter === 'all' ? displayTransactions : displayTransactions.filter((item) => item.type === filter);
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

  const renderLedgerList = (rows: Transaction[]) => {
    if (loading) {
      return (
        <div className="py-10 text-center border-y xvn-hairline-border">
          <p className="text-sm text-gray-500">{t.loading_transactions}</p>
        </div>
      );
    }
    if (error) {
      return (
        <div className="py-10 text-center border-y xvn-hairline-border">
          <p className="text-sm text-red-400">{t.failed_load}</p>
        </div>
      );
    }
    if (rows.length === 0) {
      return (
        <div className="py-10 text-center border-y xvn-hairline-border">
          <p className="text-sm text-gray-500">{t.no_transactions_found}</p>
        </div>
      );
    }
    return (
      <div className="xvn-divide-hairline border-y xvn-hairline-border">
        {rows.map((tx) => {
          const Icon = typeIcons[tx.type] || Gift;
          const color = typeColors[tx.type] || 'text-gray-400';
          const swap = tx.type === 'swap'
            ? swapHistory.find((item) => `swap-${item.id}` === tx.id)
            : null;

          if (swap) {
            const fromToken = swap.direction === 'mnx_to_ton' ? 'AVX' : 'TON';
            const toToken = swap.direction === 'mnx_to_ton' ? 'TON' : 'AVX';
            return (
              <div key={tx.id} className="flex min-w-0 items-start gap-3 py-3.5 sm:gap-4">
                <Icon size={17} className={`${color} mt-0.5 shrink-0`} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-white">{t.tx_type_swap}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 text-[11px] font-semibold tabular-nums sm:text-[12px]">
                    <span className="min-w-0 truncate text-white">
                      {formatBalance(Number(swap.amount_in))} {fromToken}
                    </span>
                    <span className="shrink-0 text-white" aria-hidden="true">→</span>
                    <span className="min-w-0 truncate text-white">
                      {formatBalance(Number(swap.amount_out))} {toToken}
                    </span>
                  </div>
                  <div className="mt-1 flex min-w-0 items-center gap-2 text-[10px] text-gray-500">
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
            <div key={tx.id} className="py-3.5 flex items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <Icon size={17} className={`${color} shrink-0`} />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{translateTransactionType(tx.type, t)}</p>
                  <p className="text-[11px] text-gray-500 break-words">
                    {translateTransactionDescription(
                      tx.description ? tx.description.replace(/\bMNX\b/g, 'AVX').replace(/\bMintrix\b/gi, 'XEVION') : '',
                      t,
                      lang,
                      tx.type,
                    )} · {formatDateTime(tx.created_at, lang)}
                  </p>
                  {tx.status !== 'completed' && (
                    <span className={`text-[10px] font-semibold mt-0.5 inline-block ${
                      tx.status === 'pending' ? 'text-amber-400'
                      : tx.status === 'approved' ? 'text-aurevix-sky'
                      : tx.status === 'paid' ? 'text-emerald-400'
                      : tx.status === 'rejected' || tx.status === 'failed' ? 'text-red-400'
                      : 'text-gray-400'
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
    );
  };

  return (
    <PageShell>
      <ScreenHeader kicker={copy.cmd_treasury_label} title={copy.vault_title} subtitle={copy.vault_sub} />

      {/* Open Atelier Split Dual-Asset Balance Header */}
      <section className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x xvn-hairline-border pb-5">
        <div className="pb-4 sm:pb-0 sm:pr-6 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400 mb-1.5">
            AVX {t.total_balance}
          </p>
          <p className="font-display text-3xl sm:text-[2.15rem] font-extrabold text-white tabular-nums break-all leading-tight">
            {formatBalance(liveBalance)} <span className="text-sm font-bold text-aurevix-sky">AVX</span>
          </p>
        </div>
        <div className="pt-4 sm:pt-0 sm:pl-6 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400 mb-1.5">
            {t.ton_balance}
          </p>
          <p className="font-display text-3xl sm:text-[2.15rem] font-extrabold text-aurevix-sky tabular-nums break-all leading-tight">
            {formatBalance(profile.ton_balance)} <span className="text-sm font-bold text-gray-400">TON</span>
          </p>
        </div>
      </section>

      <VaultAllocationBar
        avxBalance={liveBalance}
        tonBalance={profile.ton_balance}
        totalEarned={totalEarnings}
        totalWithdrawn={totalWithdrawals}
        earnedLabel={t.total_earned}
        withdrawnLabel={t.withdrawn}
      />

      {/* Treasury Rail Actions */}
      <div className="grid grid-cols-3 gap-2.5 py-5">
        <button
          type="button"
          onClick={() => { haptic('medium'); play('tap'); onNavigate('deposit'); }}
          className="min-w-0 min-h-[46px] px-3 py-2.5 rounded-xl btn-aurevix-primary font-semibold text-xs btn-press flex items-center justify-center gap-1.5"
        >
          <ArrowDownLeft size={15} className="shrink-0" />
          <span className="truncate">{copy.vault_fund}</span>
        </button>
        <button
          type="button"
          onClick={() => { haptic('medium'); play('tap'); onNavigate('swap'); }}
          className="min-w-0 min-h-[46px] px-3 py-2.5 rounded-xl border border-aurevix-silver/20 hover:border-aurevix-electric/45 font-semibold text-xs text-gray-200 btn-press flex items-center justify-center gap-1.5"
        >
          <ArrowLeftRight size={15} className="text-aurevix-sky shrink-0" />
          <span className="truncate">{copy.vault_convert}</span>
        </button>
        <button
          type="button"
          onClick={() => { haptic('medium'); play('tap'); onNavigate('withdraw'); }}
          className="min-w-0 min-h-[46px] px-3 py-2.5 rounded-xl border border-aurevix-silver/20 hover:border-aurevix-electric/45 font-semibold text-xs text-gray-200 btn-press flex items-center justify-center gap-1.5"
        >
          <ArrowUpFromLine size={15} className="text-aurevix-sky shrink-0" />
          <span className="truncate">{copy.vault_transfer}</span>
        </button>
      </div>

      {/* Underline Workspace View Selector */}
      <nav className="flex items-center gap-6 border-b xvn-hairline-border mb-5" role="tablist" aria-label={copy.vault_title}>
        {([
          { id: 'balances' as const, label: t.recent_activity },
          { id: 'ledger' as const, label: copy.vault_tab_ledger },
          { id: 'operations' as const, label: copy.vault_tab_actions },
        ]).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => { haptic('light'); play('tap'); setActiveTab(tab.id); }}
              className={`relative min-h-[44px] py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                selected ? 'text-aurevix-sky' : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              {tab.label}
              {selected && (
                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-aurevix-electric" />
              )}
            </button>
          );
        })}
      </nav>

      {activeTab === 'balances' && (
        <div>
          <div className="flex items-center justify-between gap-3 mb-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400">{t.recent_activity}</h2>
            <button
              type="button"
              onClick={() => { haptic('light'); play('tap'); setActiveTab('ledger'); }}
              className="text-xs font-semibold text-aurevix-sky hover:text-aurevix-electric"
            >
              {t.view_all}
            </button>
          </div>
          {renderLedgerList(displayTransactions.slice(0, 6))}
        </div>
      )}

      {activeTab === 'operations' && (
        <div className="xvn-divide-hairline border-y xvn-hairline-border">
          <VaultActionRow
            icon={ArrowDownLeft}
            title={copy.vault_fund}
            description={t.deposit_title}
            onClick={() => { haptic('medium'); play('tap'); onNavigate('deposit'); }}
          />
          <VaultActionRow
            icon={ArrowLeftRight}
            title={copy.vault_convert}
            description={t.swap_title}
            onClick={() => { haptic('medium'); play('tap'); onNavigate('swap'); }}
          />
          <VaultActionRow
            icon={ArrowUpRight}
            title={copy.vault_transfer}
            description={t.withdraw_title}
            onClick={() => { haptic('medium'); play('tap'); onNavigate('withdraw'); }}
          />
        </div>
      )}

      {activeTab === 'ledger' && (
        <div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar mb-4 pb-1">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => { haptic('light'); play('tap'); setFilter(f); }}
                className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
                  filter === f
                    ? 'bg-aurevix-electric/20 text-aurevix-sky border-aurevix-electric/45'
                    : 'border-aurevix-silver/15 text-gray-400 hover:text-aurevix-silver'
                }`}
              >
                {translateTransactionType(f, t)}
              </button>
            ))}
          </div>
          {renderLedgerList(filtered)}
        </div>
      )}
    </PageShell>
  );
}

function VaultActionRow({
  icon: Icon,
  title,
  description,
  onClick,
}: {
  icon: typeof ArrowDownLeft;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full py-4 text-left flex items-center justify-between gap-4 hover:bg-aurevix-electric/[0.04] transition-colors btn-press"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <Icon size={20} className="text-aurevix-sky shrink-0" />
        <div className="min-w-0">
          <p className="font-display text-base font-bold text-white truncate">{title}</p>
          <p className="text-xs text-gray-400 truncate mt-0.5">{description}</p>
        </div>
      </div>
      <ChevronRight size={17} className="text-gray-500 shrink-0" />
    </button>
  );
}
