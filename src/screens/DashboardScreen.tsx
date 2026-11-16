import { useState, useEffect } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { useLanguage } from '@/hooks/useLanguage';
import { getPlanName } from '@/lib/planNames';
import { formatBalance, formatMiningRate } from '@/lib/format';
import { haptic } from '@/lib/telegram';
import { fetchNotifications, fetchTransactions } from '@/lib/api';
import { useSound } from '@/hooks/useSound';
import { MintrixLogo } from '@/components/Logo';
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
  deposit: 'text-neon-green',
  withdraw: 'text-red-400',
  mining: 'text-neon-cyan',
  referral: 'text-blue-400',
  daily: 'text-yellow-400',
  spin: 'text-pink-400',
  task: 'text-orange-400',
  plan: 'text-orange-400',
};

export function DashboardScreen({ onNavigate }: { onNavigate: (s: Screen) => void }) {
  const { profile, miningRate } = useProfile();
  const { connected, connect, walletError } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const [recentTx, setRecentTx] = useState<Transaction[]>([]);
  const [planName, setPlanName] = useState(t.free);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    if (!profile) return;
    void fetchTransactions(profile.id, profile.tg_id, undefined, 0, 5).then((rows) => {
      setRecentTx(rows);
    });
    fetchNotifications(profile.id).then(({ data }) => {
      setUnreadNotifications(data?.filter((notification) => !notification.read_at).length ?? 0);
    });
    if (profile.plan_id) {
      supabase
        .from('investment_plans')
        .select('name')
        .eq('id', profile.plan_id)
        .maybeSingle()
        .then(({ data }) => {
          if (data) setPlanName(data.name);
        });
    }
  }, [profile?.id, profile?.plan_id]);

  useEffect(() => {
    if (!profile) return;

    const refreshUnread = () => {
      void fetchNotifications(profile.id).then(({ data }) => {
        setUnreadNotifications(data?.filter((notification) => !notification.read_at).length ?? 0);
      });
    };
    const handleLocalNotificationChange = (event: Event) => {
      const unreadCount = (event as CustomEvent<{ unreadCount?: number }>).detail?.unreadCount;
      if (typeof unreadCount === 'number') setUnreadNotifications(unreadCount);
      refreshUnread();
    };

    window.addEventListener('mintrix:notifications-changed', handleLocalNotificationChange);
    // Poll unread notifications instead of realtime. The app uses Telegram auth
    // (not Supabase auth), so auth.uid() is null and no RLS policy can filter
    // the notifications table for realtime. A short poll keeps the badge fresh.
    refreshUnread();
    const interval = window.setInterval(refreshUnread, 10000);

    // Realtime broadcast from admin actions (e.g. support reply/delete) for
    // instant badge refresh without waiting for the next poll.
    const channel = supabase
      .channel(`dashboard-user-events:${profile.id}`)
      .on('broadcast', { event: 'notifications:changed' }, () => refreshUnread())
      .on('broadcast', { event: 'support:deleted' }, () => refreshUnread())
      .on('broadcast', { event: 'support:replied' }, () => refreshUnread())
      .subscribe();

    return () => {
      window.removeEventListener('mintrix:notifications-changed', handleLocalNotificationChange);
      window.clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [profile?.id]);

  useEffect(() => {
    if (!profile) return;

    const refreshRecentActivity = () => {
      void fetchTransactions(profile.id, profile.tg_id, undefined, 0, 5).then((rows) => {
        setRecentTx(rows);
      });
    };

    // Poll recent activity instead of realtime. Direct anon SELECT on
    // transactions is now denied by RLS, so the realtime channel would
    // receive no rows. A short poll keeps the dashboard feeling live.
    refreshRecentActivity();
    const interval = window.setInterval(refreshRecentActivity, 8000);

    return () => {
      window.clearInterval(interval);
    };
  }, [profile?.id, profile?.tg_id]);

  const miningActive = Boolean(profile && connected);
  const displayBalance = useLiveCounter(profile?.balance ?? 0, miningRate, miningActive, profile?.last_mine_at, true);
  const displayMined = useLiveCounter(profile?.total_mined ?? 0, miningRate, miningActive, profile?.last_mine_at);

  if (!profile) return null;

  const quickActions: { label: string; icon: typeof Pickaxe; screen: Screen; color: string }[] = [
    { label: t.nav_mine, icon: Pickaxe, screen: 'mining', color: 'text-neon-green' },
    { label: t.daily_reward, icon: Gift, screen: 'rewards', color: 'text-neon-cyan' },
    { label: t.spin_title, icon: Trophy, screen: 'spin', color: 'text-yellow-400' },
    { label: t.nav_tasks, icon: Target, screen: 'tasks', color: 'text-orange-400' },
    { label: t.nav_friends, icon: Users, screen: 'referrals', color: 'text-blue-400' },
    { label: t.earnings_title, icon: TrendingUp, screen: 'earnings', color: 'text-pink-400' },
  ];

  return (
    <PageShell>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <MintrixLogo size={44} />
          <div>
            <h1 className="text-xl font-bold gradient-text">Mintrix</h1>
            <p className="text-[11px] text-gray-400">{profile.username ? `@${profile.username}` : profile.first_name}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { haptic('light'); play('tap'); onNavigate('notifications'); }}
            className="relative p-2 rounded-xl glass-card btn-press"
            aria-label={t.notifications}
          >
            <Bell size={20} className="text-neon-green" />
            {unreadNotifications > 0 && (
              <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-red-400 text-[9px] font-bold text-white flex items-center justify-center">
                {unreadNotifications > 99 ? '99+' : unreadNotifications}
              </span>
            )}
          </button>
          <button
            onClick={() => { haptic('light'); play('tap'); onNavigate('settings'); }}
            className="p-2 rounded-xl glass-card btn-press"
            aria-label={t.settings}
          >
            <Settings size={20} className="text-gray-400" />
          </button>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-5 lg:gap-5">
      {/* Balance Card */}
      <div className="glass-card rounded-3xl p-5 mb-5 lg:col-span-3 relative overflow-hidden">
        <div className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-neon-green/10 blur-3xl animate-pulse-slow" />
        <div className="relative">
          <p className="text-xs text-gray-400 mb-1">{t.total_balance}</p>
          <div className="mb-3 inline-flex items-baseline gap-1.5">
            <span className="numeric-display text-4xl font-bold text-white glow-green tabular-nums">{formatBalance(displayBalance)}</span>
            <span className="text-sm font-medium text-neon-green flex-shrink-0">MNX</span>
          </div>
          <div className="flex items-center gap-2 mb-3">
            {connected ? (
              <>
                <div className="w-2 h-2 rounded-full bg-neon-green animate-pulse" />
                <span className="text-xs text-gray-400 tabular-nums">{t.auto_mining_at} {formatMiningRate(miningRate)} MNX/hr</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-neon-green/10 text-neon-green font-medium ml-auto">{getPlanName(planName, lang)}</span>
              </>
            ) : (
              <button
                onClick={() => { haptic('medium'); play('tap'); connect(); }}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-neon-green/10 border border-neon-green/30 text-neon-green font-medium text-xs btn-press"
              >
                <Wallet size={14} />
                {t.connect_wallet_to_mine}
              </button>
            )}
          </div>
          {walletError && (
            <div className="flex items-center gap-2 mb-3 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
              <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
              <p className="text-xs text-red-400">{walletError}</p>
            </div>
          )}

          <div className="mb-3 flex items-center justify-between rounded-xl border border-neon-cyan/20 bg-neon-cyan/5 px-3 py-2.5">
            <span className="text-xs text-gray-400">{t.ton_balance}</span>
            <span className="text-sm font-bold text-neon-cyan tabular-nums">{formatBalance(profile.ton_balance)} TON</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => { haptic('medium'); play('tap'); onNavigate('deposit'); }}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-neon-green/30 bg-neon-green/10 py-2.5 text-xs font-medium text-neon-green btn-press"
            >
              <ArrowDownToLine size={15} />
              {t.deposit}
            </button>
            <button
              onClick={() => { haptic('medium'); play('tap'); onNavigate('swap'); }}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-neon-green/25 bg-neon-green/5 py-2.5 text-xs font-medium text-neon-green btn-press"
            >
              <ArrowDownUp size={15} />
              {t.swap_mnx_ton}
            </button>
            <button
              onClick={() => { haptic('medium'); play('tap'); onNavigate('withdraw'); }}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-neon-cyan/30 bg-neon-cyan/10 py-2.5 text-xs font-medium text-neon-cyan btn-press"
            >
              <ArrowUpFromLine size={15} />
              {t.withdraw}
            </button>
          </div>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-3 gap-3 mb-5 lg:col-span-2 lg:self-start">
        <div className="glass-card rounded-2xl p-3 text-center">
          <Pickaxe size={18} className="text-neon-green mx-auto mb-1" />
          <p className="numeric-display text-sm font-bold text-white tabular-nums">{formatBalance(displayMined)}</p>
          <p className="text-[10px] text-gray-500">{t.mined}</p>
        </div>
        <div className="glass-card-cyan rounded-2xl p-3 text-center">
          <Flame size={18} className="text-orange-400 mx-auto mb-1" />
          <p className="numeric-display text-sm font-bold text-white tabular-nums">{profile.daily_streak}</p>
          <p className="text-[10px] text-gray-500">{t.streak}</p>
        </div>
        <div className="glass-card rounded-2xl p-3 text-center">
          <Crown size={18} className="text-yellow-400 mx-auto mb-1" />
          <p className="text-sm font-bold text-white">{profile.total_deposited > 0 ? t.paid_member : t.free_member}</p>
          <p className="text-[10px] text-gray-500">{t.membership}</p>
        </div>
      </div>
      </div>

      {/* Quick Actions */}
      <h2 className="text-sm font-semibold text-gray-300 mb-3">{t.quick_actions}</h2>
      <div className="grid grid-cols-3 gap-3 mb-5 lg:grid-cols-6">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.label}
              onClick={() => { haptic('light'); play('tap'); onNavigate(action.screen); }}
              className="glass-card rounded-2xl p-4 flex flex-col items-center gap-2 btn-press hover:border-neon-green/30 transition-all"
            >
              <Icon size={24} className={action.color} />
              <span className="text-xs font-medium text-gray-300">{action.label}</span>
            </button>
          );
        })}
      </div>

      <div className="lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start">
      <div className="min-w-0">
      {/* Recent Activity */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-gray-300">{t.recent_activity}</h2>
        <button onClick={() => { haptic('light'); play('tap'); onNavigate('earnings'); }} className="text-xs text-neon-cyan">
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
          return (
          <div key={tx.id} className="glass-card rounded-xl p-3 flex items-center justify-between gap-3 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-navy-50 flex items-center justify-center">
                <Icon size={16} className={iconColor} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-white capitalize">{tx.type === 'plan' ? 'Plan purchase' : tx.type}</p>
                <p className="text-[10px] text-gray-500 break-all">{tx.description}</p>
              </div>
            </div>
            <span className={`text-sm font-bold flex-shrink-0 tabular-nums ${tx.amount > 0 ? 'text-neon-green' : 'text-red-400'}`}>
              {tx.amount > 0 ? '+' : ''}{formatBalance(tx.amount)}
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
      className="w-full glass-card rounded-xl p-3 flex items-center justify-between btn-press"
    >
      <div className="flex items-center gap-3">
        <Icon size={18} className="text-gray-400" />
        <span className="text-sm font-medium text-gray-200">{label}</span>
      </div>
      <ChevronRight size={18} className="text-gray-600" />
    </button>
  );
}
