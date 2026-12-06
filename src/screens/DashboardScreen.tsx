import { useState, useEffect, useCallback } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { usePlanRefreshSignal } from '@/hooks/usePlanRefreshSignal';
import { useLanguage } from '@/hooks/useLanguage';
import { getPlanName } from '@/lib/planNames';
import { formatBalance, formatMiningRate } from '@/lib/format';
import { translateApiError, translateTransactionDescription, translateTransactionType } from '@/lib/localizeDynamic';
import { haptic } from '@/lib/telegram';
import { fetchNotifications, fetchTransactions, fetchInvestmentPlanById } from '@/lib/api';
import { useSound } from '@/hooks/useSound';
import { AurevixLogo } from '@/components/Logo';
import { resolveWalletErrorMessage } from '@/lib/walletHelpers';
import {
  Pickaxe,
  Gift,
  Users,
  Trophy,
  TrendingUp,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowDownUp,
  Settings,
  Bell,
  ChevronRight,
  Target,
  HelpCircle,
  HeadphonesIcon,
  Flame,
  Crown,
  Wallet,
  AlertCircle,
} from 'lucide-react';
import type { Screen } from '@/components/BottomNav';
import { supabase } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import type { Transaction } from '@/lib/supabase';


const transactionIcons: Record<string, typeof Gift> = {
  deposit: ArrowDownToLine,
  withdraw: ArrowUpFromLine,
  mining: Pickaxe,
  referral: Users,
  daily: Gift,
  spin: Trophy,
  task: Target,
  plan: Wallet,
};

const transactionColors: Record<string, string> = {
  deposit: 'text-emerald-400',
  withdraw: 'text-red-400',
  mining: 'text-aurevix-sky',
  referral: 'text-aurevix-electric',
  daily: 'text-amber-400',
  spin: 'text-violet-400',
  task: 'text-sky-400',
  plan: 'text-aurevix-silver',
};

export function DashboardScreen({ onNavigate, isActive = true }: { onNavigate: (s: Screen) => void; isActive?: boolean }) {
  const { profile, miningRate, syncMiningRate } = useProfile();
  const { connected, connect, walletError } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const [recentTx, setRecentTx] = useState<Transaction[]>([]);
  const [planName, setPlanName] = useState(t.free);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshCurrentPlan = useCallback(() => {
    if (!profile?.plan_id) {
      setPlanName(t.free);
      return;
    }
    void fetchInvestmentPlanById(profile.plan_id, true).then(({ data }) => {
      if (!data) return;
      if (data.name) setPlanName(data.name);
      if (typeof data.mining_rate === 'number') syncMiningRate(data.mining_rate);
    });
  }, [profile?.plan_id, syncMiningRate, t.free]);

  useEffect(() => {
    if (!profile?.plan_id) {
      setPlanName(t.free);
      return;
    }
    if (!isActive) return;
    refreshCurrentPlan();
  }, [profile?.plan_id, isActive, refreshCurrentPlan, t.free]);

  usePlanRefreshSignal(Boolean(profile?.plan_id && isActive), refreshCurrentPlan);

  useEffect(() => {
    if (!profile) return;
    let active = true;

    const refreshUnread = () => {
      void fetchNotifications(profile.id).then(({ data }) => {
        if (active) {
          setUnreadNotifications(data?.filter((notification) => !notification.read_at).length ?? 0);
        }
      });
    };
    const handleLocalNotificationChange = (event: Event) => {
      const unreadCount = (event as CustomEvent<{ unreadCount?: number }>).detail?.unreadCount;
      if (typeof unreadCount === 'number') setUnreadNotifications(unreadCount);
      if (isActive) refreshUnread();
    };

    window.addEventListener('aurevix:notifications-changed', handleLocalNotificationChange);

    // Realtime broadcast from admin actions (e.g. support reply/delete) for
    // instant badge refresh without waiting for the next poll.
    const channel = supabase
      .channel(`dashboard-user-events:${profile.id}`)
      .on('broadcast', { event: 'notifications:changed' }, () => refreshUnread())
      .on('broadcast', { event: 'support:deleted' }, () => refreshUnread())
      .on('broadcast', { event: 'support:replied' }, () => refreshUnread())
      .subscribe();

    let interval: number | undefined;
    if (isActive) {
      refreshUnread();
      interval = window.setInterval(() => {
        if (document.visibilityState === 'visible') refreshUnread();
      }, 10000);
    }

    return () => {
      active = false;
      window.removeEventListener('aurevix:notifications-changed', handleLocalNotificationChange);
      if (interval !== undefined) window.clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [profile?.id, isActive]);

  useEffect(() => {
    if (!profile || !isActive) return;
    let active = true;

    const refreshRecentActivity = () => {
      void fetchTransactions(profile.id, profile.tg_id, undefined, 0, 5).then((rows) => {
        if (active) setRecentTx(rows);
      });
    };

    // Poll recent activity only while Dashboard is active and tab is visible.
    refreshRecentActivity();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshRecentActivity();
    }, 8000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [profile?.id, profile?.tg_id, isActive]);

  const miningActive = Boolean(profile && connected);
  const displayBalance = useLiveCounter(profile?.balance ?? 0, miningRate, miningActive, profile?.last_mine_at, true);
  const displayMined = useLiveCounter(profile?.total_mined ?? 0, miningRate, miningActive, profile?.last_mine_at);

  if (!profile) return null;

  const quickActions: { label: string; icon: typeof Pickaxe; screen: Screen; color: string }[] = [
    { label: t.nav_mine, icon: Pickaxe, screen: 'mining', color: 'text-aurevix-electric' },
    { label: t.daily_reward, icon: Gift, screen: 'rewards', color: 'text-aurevix-sky' },
    { label: t.spin_title, icon: Trophy, screen: 'spin', color: 'text-amber-400' },
    { label: t.nav_tasks, icon: Target, screen: 'tasks', color: 'text-emerald-400' },
    { label: t.nav_friends, icon: Users, screen: 'referrals', color: 'text-indigo-400' },
    { label: t.earnings_title, icon: TrendingUp, screen: 'earnings', color: 'text-aurevix-electric' },
  ];

  return (
    <PageShell>
      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3 min-w-0">
          <AurevixLogo size={44} className="shrink-0" />
          <div className="min-w-0">
            <h1 className="text-xl font-bold gradient-text leading-tight">AUREVIX</h1>
            <p className="text-[11px] text-gray-400 truncate">{profile.username ? `@${profile.username}` : profile.first_name}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => { haptic('light'); play('tap'); onNavigate('notifications'); }}
            className="relative p-2.5 rounded-xl glass-card btn-press"
            aria-label={t.notifications}
          >
            <Bell size={20} className="text-aurevix-sky" />
            {unreadNotifications > 0 && (
              <span className="text-on-accent absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-red-500 text-[9px] font-bold flex items-center justify-center">
                {unreadNotifications > 99 ? '99+' : unreadNotifications}
              </span>
            )}
          </button>
          <button
            onClick={() => { haptic('light'); play('tap'); onNavigate('settings'); }}
            className="p-2.5 rounded-xl glass-card btn-press"
            aria-label={t.settings}
          >
            <Settings size={20} className="text-aurevix-silver" />
          </button>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-5 lg:gap-5">
      {/* Balance Card */}
      <div className="glass-card-cyan rounded-3xl p-5 mb-5 lg:col-span-3 relative overflow-hidden">
        <div className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-aurevix-electric/15 blur-3xl pointer-events-none" />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-2">
            <p className="text-xs font-medium text-gray-400 min-w-0">{t.total_balance}</p>
            <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-aurevix-silver/70 shrink-0">{t.brand_tagline}</span>
          </div>
          <div className="mb-3.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 max-w-full">
            <span className="numeric-display font-display text-[clamp(1.75rem,8vw,2.25rem)] leading-tight font-bold text-white glow-aurevix tabular-nums break-all">{formatBalance(displayBalance)}</span>
            <span className="text-sm font-bold tracking-wider text-aurevix-sky flex-shrink-0">AVX</span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            {connected ? (
              <>
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span className="text-xs text-gray-400 tabular-nums leading-snug">{t.auto_mining_at} {formatMiningRate(miningRate)} {t.avx_per_hr}</span>
                </div>
                <span className="text-[10px] px-2.5 py-0.5 rounded-md bg-aurevix-electric/15 border border-aurevix-electric/30 text-aurevix-sky font-semibold shrink-0">{getPlanName(planName, lang)}</span>
              </>
            ) : (
              <button
                onClick={() => { haptic('medium'); play('tap'); connect(); }}
                className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl btn-aurevix-primary font-semibold text-xs text-center leading-snug btn-press"
              >
                <Wallet size={14} className="shrink-0" />
                <span className="min-w-0">{t.connect_wallet_to_mine}</span>
              </button>
            )}
          </div>
          {walletError && (
            <div className="flex items-center gap-2 mb-3 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
              <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
              <p className="text-xs text-red-400 min-w-0 break-words">{translateApiError(resolveWalletErrorMessage(walletError, t.wallet_in_use), t)}</p>
            </div>
          )}

          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-aurevix-silver/20 bg-navy-200/70 px-3.5 py-2.5">
            <span className="text-xs text-gray-400">{t.ton_balance}</span>
            <span className="text-sm font-bold text-aurevix-sky tabular-nums">{formatBalance(profile.ton_balance)} TON</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => { haptic('medium'); play('tap'); onNavigate('deposit'); }}
              className="min-w-0 flex items-center justify-center gap-1.5 rounded-xl btn-aurevix-primary px-2 py-2.5 text-xs font-semibold btn-press"
            >
              <ArrowDownToLine size={15} className="shrink-0" />
              <span className="truncate">{t.deposit}</span>
            </button>
            <button
              onClick={() => { haptic('medium'); play('tap'); onNavigate('swap'); }}
              className="min-w-0 flex items-center justify-center gap-1.5 rounded-xl btn-aurevix-primary px-2 py-2.5 text-xs font-semibold btn-press"
            >
              <ArrowDownUp size={15} className="shrink-0" />
              <span className="truncate">{t.swap_mnx_ton}</span>
            </button>
            <button
              onClick={() => { haptic('medium'); play('tap'); onNavigate('withdraw'); }}
              className="min-w-0 flex items-center justify-center gap-1.5 rounded-xl btn-aurevix-primary px-2 py-2.5 text-xs font-semibold btn-press"
            >
              <ArrowUpFromLine size={15} className="shrink-0" />
              <span className="truncate">{t.withdraw}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3 mb-5 lg:col-span-2 lg:self-start">
        <div className="glass-card rounded-2xl px-2.5 py-3.5 sm:p-3.5 text-center min-w-0 overflow-hidden">
          <Pickaxe size={18} className="text-aurevix-electric mx-auto mb-1.5" />
          <p className="numeric-display text-xs sm:text-sm font-bold text-white tabular-nums truncate">{formatBalance(displayMined)}</p>
          <p className="text-[10px] text-gray-500 mt-0.5 truncate">{t.mined}</p>
        </div>
        <div className="glass-card-cyan rounded-2xl px-2.5 py-3.5 sm:p-3.5 text-center min-w-0 overflow-hidden">
          <Flame size={18} className="text-amber-400 mx-auto mb-1.5" />
          <p className="numeric-display text-xs sm:text-sm font-bold text-white tabular-nums truncate">{profile.daily_streak}</p>
          <p className="text-[10px] text-gray-500 mt-0.5 truncate">{t.streak}</p>
        </div>
        <div className="glass-card rounded-2xl px-2.5 py-3.5 sm:p-3.5 text-center min-w-0 overflow-hidden">
          <Crown size={18} className="text-aurevix-electric mx-auto mb-1.5" />
          <p className="text-xs sm:text-sm font-bold text-white leading-tight break-words">{profile.total_deposited > 0 ? t.paid_member : t.free_member}</p>
          <p className="text-[10px] text-gray-500 mt-0.5 truncate">{t.membership}</p>
        </div>
      </div>
      </div>

      {/* Quick Actions */}
      <h2 className="text-sm font-semibold text-gray-300 mb-3">{t.quick_actions}</h2>
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3 mb-6 lg:grid-cols-6">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.label}
              onClick={() => { haptic('light'); play('tap'); onNavigate(action.screen); }}
              className="min-w-0 glass-card rounded-2xl p-3 sm:p-4 flex flex-col items-center justify-center gap-2 btn-press hover:border-aurevix-electric/40 transition-all"
            >
              <Icon size={22} className={`${action.color} shrink-0`} />
              <span className="text-xs font-medium text-gray-300 text-center leading-tight break-words w-full">{action.label}</span>
            </button>
          );
        })}
      </div>

      <div className="lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
      <div className="min-w-0">
      {/* Recent Activity */}
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="text-sm font-semibold text-gray-300 min-w-0 truncate">{t.recent_activity}</h2>
        <button onClick={() => { haptic('light'); play('tap'); onNavigate('earnings'); }} className="text-xs font-semibold text-aurevix-sky hover:text-aurevix-electric shrink-0">
          {t.view_all}
        </button>
      </div>
      <div className="space-y-2">
        {recentTx.length === 0 && (
          <div className="glass-card rounded-2xl p-6 text-center">
            <p className="text-sm text-gray-500">{t.no_transactions}</p>
            <p className="text-xs text-gray-600 mt-1">{t.start_mining}</p>
          </div>
        )}
        {recentTx.map((tx) => {
          const Icon = transactionIcons[tx.type] || Gift;
          const iconColor = transactionColors[tx.type] || 'text-gray-400';
          const txCurrency = tx.token
            ? (tx.token.toUpperCase() === 'MNX' ? 'AVX' : tx.token.toUpperCase())
            : tx.type === 'task' || tx.type === 'daily' || tx.type === 'spin' || tx.type === 'mining'
            ? 'AVX'
            : null;
          return (
          <div key={tx.id} className="glass-card rounded-xl p-3 flex items-center justify-between gap-3 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-navy-100/80 border border-aurevix-silver/15 flex items-center justify-center shrink-0">
                <Icon size={16} className={iconColor} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">{translateTransactionType(tx.type, t)}</p>
                <p className="text-[10px] text-gray-500 break-words">
                  {translateTransactionDescription(
                    tx.description ? tx.description.replace(/\bMNX\b/g, 'AVX').replace(/\bMintrix\b/gi, 'AUREVIX') : '',
                    t,
                    lang,
                    tx.type,
                  )}
                </p>
              </div>
            </div>
            <span className={`text-sm font-bold flex-shrink-0 whitespace-nowrap tabular-nums ${tx.amount > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {tx.amount > 0 ? '+' : ''}{formatBalance(tx.amount)}{txCurrency ? ` ${txCurrency}` : ''}
            </span>
          </div>
          );
        })}
      </div>

      </div>

      {/* Menu Links */}
      <div className="mt-5 space-y-2 lg:mt-0">
        <MenuLink icon={HelpCircle} label={t.faq} onClick={() => onNavigate('faq')} />
        <MenuLink icon={HeadphonesIcon} label={t.support} onClick={() => onNavigate('support')} />
      </div>
      </div>
    </PageShell>
  );
}

function MenuLink({ icon: Icon, label, onClick }: { icon: typeof Settings; label: string; onClick: () => void }) {
  return (
    <button
      onClick={() => { haptic('light'); onClick(); }}
      className="w-full glass-card rounded-xl p-3 flex items-center justify-between gap-3 btn-press"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1 text-left">
        <Icon size={18} className="text-gray-400 shrink-0" />
        <span className="text-sm font-medium text-gray-200 break-words">{label}</span>
      </div>
      <ChevronRight size={18} className="text-gray-600 shrink-0" />
    </button>
  );
}
