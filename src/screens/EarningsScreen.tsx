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
import { AvxMark, TonMark } from '@/components/xevion/AssetMark';
import { XevionLoader } from '@/components/xevion/XevionLoader';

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
  mining: 'text-xvn-volt',
  referral: 'text-xvn-teal',
  daily: 'text-amber-400',
  spin: 'text-violet-400',
  task: 'text-sky-400',
  plan: 'text-xvn-silver',
  swap: 'text-xvn-volt',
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

  const renderStatusClass = (status: string) => (
    status === 'pending' ? 'text-amber-400'
      : status === 'approved' ? 'text-xvn-volt'
      : status === 'paid' || status === 'completed' ? 'text-emerald-400'
      : status === 'rejected' || status === 'failed' ? 'text-red-400'
      : 'text-gray-400'
  );

  const renderLedgerList = (rows: Transaction[]) => {
    if (loading) {
      return (
        <div className="xvn-desk-panel rounded-xl py-12 flex flex-col items-center justify-center">
          <XevionLoader size="md" label={t.loading_transactions} />
        </div>
      );
    }
    if (error) {
      return (
        <div className="xvn-desk-panel rounded-xl py-12 text-center border-red-500/25">
          <p className="text-sm text-red-400">{t.failed_load}</p>
        </div>
      );
    }
    if (rows.length === 0) {
      return (
        <div className="xvn-desk-panel rounded-xl py-12 text-center">
          <p className="text-sm text-gray-500">{t.no_transactions_found}</p>
        </div>
      );
    }

    return (
      <div className="xvn-desk-panel rounded-xl overflow-hidden">
        {/* Desktop Tabular Ledger */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b xvn-hairline-border text-[11px] font-semibold text-gray-400">
                <th className="py-3 px-4 font-semibold">{t.recent_activity}</th>
                <th className="py-3 px-4 font-semibold">{copy.table_details}</th>
                <th className="py-3 px-4 font-semibold">{copy.table_time}</th>
                <th className="py-3 px-4 font-semibold">{copy.table_status}</th>
                <th className="py-3 px-4 font-semibold text-right">{copy.table_amount}</th>
              </tr>
            </thead>
            <tbody className="xvn-divide-hairline">
              {rows.map((tx) => {
                const Icon = typeIcons[tx.type] || Gift;
                const color = typeColors[tx.type] || 'text-gray-400';
                const swap = tx.type === 'swap'
                  ? swapHistory.find((item) => `swap-${item.id}` === tx.id)
                  : null;
                const txCurrency = tx.token
                  ? (tx.token.toUpperCase() === 'MNX' ? 'AVX' : tx.token.toUpperCase())
                  : tx.type === 'task' || tx.type === 'daily' || tx.type === 'spin' || tx.type === 'mining'
                  ? 'AVX'
                  : null;
                const detailsText = swap
                  ? `${formatBalance(Number(swap.amount_in))} ${swap.direction === 'mnx_to_ton' ? 'AVX' : 'TON'} → ${formatBalance(Number(swap.amount_out))} ${swap.direction === 'mnx_to_ton' ? 'TON' : 'AVX'}`
                  : translateTransactionDescription(
                      tx.description ? tx.description.replace(/\bMNX\b/g, 'AVX').replace(/\bMintrix\b/gi, 'XEVION') : '',
                      t,
                      lang,
                      tx.type,
                    );

                return (
                  <tr key={tx.id} className="hover:bg-xvn-teal/[0.03] transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-md bg-[var(--xvn-surface-inset)] flex items-center justify-center shrink-0">
                          <Icon size={14} className={color} />
                        </div>
                        <span className="text-sm font-medium text-white">
                          {swap ? t.tx_type_swap : translateTransactionType(tx.type, t)}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-gray-400 max-w-xs truncate">
                      {detailsText}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-gray-500 whitespace-nowrap tabular-nums">
                      {formatDateTime(tx.created_at, lang)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`font-mono text-[11px] font-semibold uppercase ${renderStatusClass(tx.status)}`}>
                        {translateTransactionStatus(tx.status, t)}
                      </span>
                    </td>
                    <td className={`py-3.5 px-4 text-right font-mono text-sm font-bold whitespace-nowrap tabular-nums ${tx.amount > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {swap
                        ? `${tx.amount > 0 ? '+' : tx.amount < 0 ? '−' : ''}${formatBalance(Math.abs(tx.amount))} AVX`
                        : `${tx.amount > 0 ? '+' : ''}${formatBalance(tx.amount)}${txCurrency ? ` ${txCurrency}` : ''}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Structured Ledger List */}
        <div className="lg:hidden xvn-divide-hairline">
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
                <div key={tx.id} className="flex min-w-0 items-start gap-3 px-4 py-3.5">
                  <div className="w-8 h-8 rounded-lg bg-[var(--xvn-surface-inset)] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon size={15} className={color} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-white">{t.tx_type_swap}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 text-[11px] font-mono font-semibold tabular-nums">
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
                  <span className={`font-mono shrink-0 self-center whitespace-nowrap text-xs font-bold tabular-nums ${tx.amount > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {tx.amount > 0 ? '+' : tx.amount < 0 ? '−' : ''}{formatBalance(Math.abs(tx.amount))} AVX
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
              <div key={tx.id} className="px-4 py-3.5 flex items-center justify-between gap-3 min-w-0">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-lg bg-[var(--xvn-surface-inset)] flex items-center justify-center shrink-0">
                    <Icon size={15} className={color} />
                  </div>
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
                      <span className={`font-mono text-[10px] font-semibold mt-0.5 inline-block ${renderStatusClass(tx.status)}`}>
                        {translateTransactionStatus(tx.status, t)}
                      </span>
                    )}
                  </div>
                </div>
                <span className={`font-mono text-xs sm:text-sm font-bold flex-shrink-0 whitespace-nowrap tabular-nums ${tx.amount > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {tx.amount > 0 ? '+' : ''}{formatBalance(tx.amount)}{txCurrency ? ` ${txCurrency}` : ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <PageShell>
      <ScreenHeader kicker={copy.cmd_treasury_label} title={copy.vault_title} subtitle={copy.vault_sub} />

      {/* Dual Asset Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        <div className="xvn-desk-panel rounded-2xl p-5 min-w-0 xvn-reveal xvn-stagger-1">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="xvn-kicker-label">{t.swap_mnx_balance}</span>
            <AvxMark size={20} />
          </div>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-white tabular-nums break-all leading-tight">
            {formatBalance(liveBalance)} <span className="font-mono text-sm font-bold text-xvn-volt">AVX</span>
          </p>
        </div>
        <div className="xvn-desk-panel rounded-2xl p-5 min-w-0 xvn-reveal xvn-stagger-2">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="xvn-kicker-label">{t.ton_balance}</span>
            <TonMark size={20} />
          </div>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-xvn-volt tabular-nums break-all leading-tight">
            {formatBalance(profile.ton_balance)} <span className="font-mono text-sm font-bold text-gray-400">TON</span>
          </p>
        </div>
      </section>

      <div className="mb-4">
        <VaultAllocationBar
          avxBalance={liveBalance}
          tonBalance={profile.ton_balance}
          totalEarned={totalEarnings}
          totalWithdrawn={totalWithdrawals}
          earnedLabel={t.total_earned}
          withdrawnLabel={t.withdrawn}
        />
      </div>

      {/* Quick Vault Actions */}
      <div className="grid grid-cols-3 gap-2.5 mb-6 xvn-reveal xvn-stagger-3">
        <button
          type="button"
          onClick={() => { haptic('medium'); play('tap'); onNavigate('deposit'); }}
          className="min-w-0 min-h-[44px] px-3 py-2.5 rounded-xl btn-xvn-primary font-semibold text-xs btn-press flex items-center justify-center gap-1.5"
        >
          <ArrowDownLeft size={15} className="shrink-0" />
          <span className="truncate">{copy.vault_fund}</span>
        </button>
        <button
          type="button"
          onClick={() => { haptic('medium'); play('tap'); onNavigate('swap'); }}
          className="min-w-0 min-h-[44px] px-3 py-2.5 rounded-xl btn-xvn-secondary font-semibold text-xs btn-press flex items-center justify-center gap-1.5"
        >
          <ArrowLeftRight size={15} className="text-xvn-volt shrink-0" />
          <span className="truncate">{copy.vault_convert}</span>
        </button>
        <button
          type="button"
          onClick={() => { haptic('medium'); play('tap'); onNavigate('withdraw'); }}
          className="min-w-0 min-h-[44px] px-3 py-2.5 rounded-xl btn-xvn-secondary font-semibold text-xs btn-press flex items-center justify-center gap-1.5"
        >
          <ArrowUpFromLine size={15} className="text-xvn-volt shrink-0" />
          <span className="truncate">{copy.vault_transfer}</span>
        </button>
      </div>

      {/* Segmented Workspace Mode Selector */}
      <div className="mb-5">
        <nav
          className="inline-flex w-full sm:w-auto xvn-desk-inset p-1 rounded-xl overflow-x-auto no-scrollbar"
          role="tablist"
          aria-label={copy.vault_title}
        >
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
                className={`flex-1 sm:flex-initial min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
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

      {activeTab === 'balances' && (
        <div className="xvn-reveal">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="xvn-kicker-label">{t.recent_activity}</h2>
            <button
              type="button"
              onClick={() => { haptic('light'); play('tap'); setActiveTab('ledger'); }}
              className="min-h-[44px] min-w-[44px] px-2 -my-2 -mr-2 inline-flex items-center justify-end rounded-md text-xs font-semibold text-xvn-volt hover:bg-xvn-teal/10 hover:text-xvn-teal shrink-0"
            >
              {t.view_all}
            </button>
          </div>
          {renderLedgerList(displayTransactions.slice(0, 6))}
        </div>
      )}

      {activeTab === 'operations' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 xvn-reveal">
          <VaultActionCard
            icon={ArrowDownLeft}
            title={copy.vault_fund}
            description={t.deposit_title}
            accent
            onClick={() => { haptic('medium'); play('tap'); onNavigate('deposit'); }}
          />
          <VaultActionCard
            icon={ArrowLeftRight}
            title={copy.vault_convert}
            description={t.swap_title}
            onClick={() => { haptic('medium'); play('tap'); onNavigate('swap'); }}
          />
          <VaultActionCard
            icon={ArrowUpRight}
            title={copy.vault_transfer}
            description={t.withdraw_title}
            onClick={() => { haptic('medium'); play('tap'); onNavigate('withdraw'); }}
          />
        </div>
      )}

      {activeTab === 'ledger' && (
        <div className="xvn-reveal">
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar mb-4 pb-1">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => { haptic('light'); play('tap'); setFilter(f); }}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors ${
                  filter === f
                    ? 'bg-xvn-teal/20 text-xvn-volt border-xvn-teal/45'
                    : 'xvn-desk-inset text-gray-400 hover:text-white'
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

function VaultActionCard({
  icon: Icon,
  title,
  description,
  accent = false,
  onClick,
}: {
  icon: typeof ArrowDownLeft;
  title: string;
  description: string;
  accent?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group xvn-desk-panel rounded-xl p-5 text-left flex flex-col justify-between gap-4 hover:border-xvn-teal/45 transition-colors xvn-card-interactive min-h-[124px]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center transition-transform duration-150 group-hover:scale-105 ${
          accent ? 'bg-xvn-teal/15 border border-xvn-teal/35 text-xvn-volt' : 'xvn-desk-inset text-xvn-volt'
        }`}>
          <Icon size={18} />
        </div>
        <ChevronRight size={16} className="text-gray-500 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-xvn-volt" />
      </div>
      <div className="min-w-0">
        <p className="font-display text-base font-bold text-white truncate">{title}</p>
        <p className="text-xs text-gray-400 truncate mt-0.5">{description}</p>
      </div>
    </button>
  );
}
