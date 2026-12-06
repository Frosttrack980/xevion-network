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
import { XevionLogo } from '@/components/Logo';
import { resolveWalletErrorMessage } from '@/lib/walletHelpers';
import { getXevionCopy } from '@/lib/xevionCopy';
import { computeXevionProgression } from '@/lib/xevionProgression';
import {
  Cpu,
  Gift,
  Network,
  Trophy,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRightLeft,
  Settings,
  Bell,
  ChevronRight,
  Target,
  HelpCircle,
  HeadphonesIcon,
  Flame,
  Wallet,
  AlertCircle,
  Activity,
  Disc3,
  Gamepad2,
  Shield,
} from 'lucide-react';
import type { Screen } from '@/components/BottomNav';
import { supabase } from '@/lib/supabase';
import { PageShell } from '@/components/PageShell';
import { useLiveCounter } from '@/hooks/useLiveCounter';
import type { Transaction } from '@/lib/supabase';

const transactionIcons: Record<string, typeof Gift> = {
  deposit: ArrowDownLeft,
  withdraw: ArrowUpRight,
  mining: Cpu,
  referral: Network,
  daily: Flame,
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

function isSameUtcDay(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  return (
    date.getUTCFullYear() === now.getUTCFullYear() &&
    date.getUTCMonth() === now.getUTCMonth() &&
    date.getUTCDate() === now.getUTCDate()
  );
}

export function DashboardScreen({ onNavigate, isActive = true }: { onNavigate: (s: Screen) => void; isActive?: boolean }) {
  const { profile, miningRate, syncMiningRate } = useProfile();
  const { connected, connect, walletError } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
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

  const operatorName = profile.first_name || (profile.username ? `@${profile.username}` : 'Operator');
  const progression = computeXevionProgression(profile, { walletConnected: connected });
  const dailyPulseClaimed = isSameUtcDay(profile.last_daily_claim);
  const wheelSpunToday = isSameUtcDay(profile.last_spin_at);

  return (
    <PageShell>
      {/* Bare Operator Header */}
      <header className="flex items-center justify-between gap-3 pb-5 border-b xvn-hairline-border">
        <div className="flex items-center gap-3 min-w-0">
          <XevionLogo size={38} className="shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-aurevix-sky truncate">
              {copy.cmd_kicker}
            </p>
            <h1 className="font-display text-lg sm:text-xl font-bold text-white leading-tight truncate">
              {copy.cmd_welcome.replace('{name}', operatorName)}
            </h1>
            <p className="text-[11px] text-gray-400 truncate">
              {profile.username ? `@${profile.username}` : `ID ${profile.tg_id}`}
              {' · '}
              {profile.total_deposited > 0 ? t.paid_member : t.free_member}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => { haptic('light'); play('tap'); onNavigate('notifications'); }}
            className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-aurevix-electric/10 transition-colors btn-press"
            aria-label={t.notifications}
          >
            <Bell size={19} className="text-aurevix-sky" />
            {unreadNotifications > 0 && (
              <span className="text-on-accent absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-red-500 text-[9px] font-bold flex items-center justify-center tabular-nums">
                {unreadNotifications > 99 ? '99+' : unreadNotifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => { haptic('light'); play('tap'); onNavigate('settings'); }}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-aurevix-electric/10 transition-colors btn-press"
            aria-label={t.settings}
          >
            <Settings size={19} className="text-aurevix-silver" />
          </button>
        </div>
      </header>

      {/* Open-Canvas Balance Stage (No Outer Card Box) */}
      <section className="xvn-stage-spotlight py-7 border-b xvn-hairline-border">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400">
            {copy.cmd_treasury_label}
          </span>
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Activity size={13} className={connected ? 'text-emerald-400 shrink-0' : 'text-gray-500 shrink-0'} />
            <span className={connected ? 'text-emerald-400' : 'text-gray-400'}>
              {connected ? copy.cmd_node_live : copy.cmd_node_standby}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 mb-6">
          <span className="numeric-display font-display text-[clamp(2.25rem,9.5vw,3.45rem)] leading-none font-extrabold text-white glow-aurevix tabular-nums break-all">
            {formatBalance(displayBalance)}
          </span>
          <span className="text-base font-bold tracking-[0.16em] text-aurevix-sky shrink-0">AVX</span>
        </div>

        {/* Hairline 3-Stat Telemetry Ribbon */}
        <div className="grid grid-cols-3 divide-x xvn-hairline-border py-3.5 border-y xvn-hairline-border mb-5">
          <div className="pr-2 sm:pr-3 min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-gray-500 truncate">{t.ton_balance}</p>
            <p className="mt-0.5 text-[13px] sm:text-base font-bold text-aurevix-sky tabular-nums leading-snug">
              {formatBalance(profile.ton_balance)}
              <span className="block sm:inline sm:ml-1 text-[10px] font-semibold text-gray-500">TON</span>
            </p>
          </div>
          <div className="px-2 sm:px-3 min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-gray-500 truncate">{t.mined}</p>
            <p className="mt-0.5 text-[13px] sm:text-base font-bold text-white tabular-nums leading-snug">
              {formatBalance(displayMined)}
              <span className="block sm:inline sm:ml-1 text-[10px] font-semibold text-gray-500">AVX</span>
            </p>
          </div>
          <div className="pl-2 sm:pl-3 min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-gray-500 truncate">{t.plan}</p>
            <p className="mt-0.5 text-[13px] sm:text-base font-bold text-white truncate leading-snug">
              {getPlanName(planName, lang)}
            </p>
          </div>
        </div>

        {/* Stream Status or Direct Connect Trigger */}
        {connected ? (
          <div className="flex items-center justify-between gap-3 mb-5 text-xs text-gray-300">
            <span className="truncate tabular-nums">
              {t.auto_mining_at} <strong className="text-aurevix-sky font-mono">{formatMiningRate(miningRate)} {t.avx_per_hr}</strong>
            </span>
            <button
              type="button"
              onClick={() => { haptic('light'); play('tap'); onNavigate('mining'); }}
              className="text-xs font-semibold text-aurevix-sky hover:text-aurevix-electric inline-flex items-center gap-0.5 shrink-0"
            >
              <span>{copy.node_title}</span>
              <ChevronRight size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => { haptic('medium'); play('tap'); connect(); }}
            className="w-full min-h-[46px] mb-5 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl btn-aurevix-primary font-semibold text-xs text-center btn-press"
          >
            <Wallet size={15} className="shrink-0" />
            <span>{t.connect_wallet_to_mine}</span>
          </button>
        )}

        {walletError && (
          <div className="flex items-center gap-2 mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-xl">
            <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
            <p className="text-xs text-red-400 min-w-0 break-words">
              {translateApiError(resolveWalletErrorMessage(walletError, t.wallet_in_use), t)}
            </p>
          </div>
        )}

        {/* Primary Action Strip */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => { haptic('medium'); play('tap'); onNavigate('deposit'); }}
            className="min-w-0 min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl btn-aurevix-primary px-2 py-2.5 text-xs font-semibold btn-press"
          >
            <ArrowDownLeft size={15} className="shrink-0" />
            <span className="truncate">{copy.vault_fund}</span>
          </button>
          <button
            type="button"
            onClick={() => { haptic('medium'); play('tap'); onNavigate('swap'); }}
            className="min-w-0 min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-aurevix-silver/20 hover:border-aurevix-electric/50 px-2 py-2.5 text-xs font-semibold text-gray-200 btn-press"
          >
            <ArrowRightLeft size={15} className="text-aurevix-sky shrink-0" />
            <span className="truncate">{copy.vault_convert}</span>
          </button>
          <button
            type="button"
            onClick={() => { haptic('medium'); play('tap'); onNavigate('withdraw'); }}
            className="min-w-0 min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-aurevix-silver/20 hover:border-aurevix-electric/50 px-2 py-2.5 text-xs font-semibold text-gray-200 btn-press"
          >
            <ArrowUpRight size={15} className="text-aurevix-sky shrink-0" />
            <span className="truncate">{copy.vault_transfer}</span>
          </button>
        </div>
      </section>

      {/* Inline Evolution Progress Ribbon */}
      <button
        type="button"
        onClick={() => { haptic('light'); play('tap'); onNavigate('tasks'); }}
        className="w-full py-4 border-b xvn-hairline-border text-left group transition-colors hover:bg-aurevix-electric/[0.03]"
      >
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <Shield size={15} className="text-aurevix-electric shrink-0" />
            <span className="font-display text-sm font-bold text-white truncate">
              {copy.ranks[progression.rank.id]}
            </span>
            <span className="text-[11px] font-mono text-aurevix-sky shrink-0 tabular-nums">
              · {copy.cmd_evolution_level.replace('{level}', String(progression.rank.level))}
            </span>
          </div>
          <span className="text-xs font-mono font-semibold text-gray-300 tabular-nums shrink-0">
            {progression.xp.toLocaleString()} XP
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-navy-100 overflow-hidden mb-1.5">
          <div
            className="h-full rounded-full bg-gradient-to-r from-aurevix-electric to-aurevix-sky transition-all duration-500"
            style={{ width: `${progression.progressPercent}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400">
          <span className="truncate tabular-nums">
            {progression.nextRank
              ? copy.cmd_xp_to_next
                  .replace('{xp}', String(progression.xpToNext))
                  .replace('{next}', copy.ranks[progression.nextRank.id])
              : copy.cmd_max_rank}
          </span>
          <span className="font-mono text-aurevix-sky shrink-0 tabular-nums">
            {progression.unlockedCount}/{progression.milestones.length}
          </span>
        </div>
      </button>

      {/* Asymmetric Command Workspace Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 items-start">
        {/* Left: Activity Telemetry Stream */}
        <section className="lg:col-span-7 min-w-0">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400 min-w-0 truncate">
              {t.recent_activity}
            </h2>
            <button
              type="button"
              onClick={() => { haptic('light'); play('tap'); onNavigate('earnings'); }}
              className="min-h-[36px] px-1 text-xs font-semibold text-aurevix-sky hover:text-aurevix-electric shrink-0"
            >
              {t.view_all}
            </button>
          </div>

          {recentTx.length === 0 ? (
            <div className="py-10 text-center border-y xvn-hairline-border">
              <p className="text-sm text-gray-400">{t.no_transactions}</p>
              <p className="text-xs text-gray-500 mt-1">{t.start_mining}</p>
            </div>
          ) : (
            <div className="xvn-divide-hairline border-y xvn-hairline-border">
              {recentTx.map((tx) => {
                const Icon = transactionIcons[tx.type] || Gift;
                const iconColor = transactionColors[tx.type] || 'text-gray-400';
                const txCurrency = tx.token
                  ? (tx.token.toUpperCase() === 'MNX' ? 'AVX' : tx.token.toUpperCase())
                  : tx.type === 'task' || tx.type === 'daily' || tx.type === 'spin' || tx.type === 'mining'
                  ? 'AVX'
                  : null;
                return (
                  <div key={tx.id} className="py-3.5 flex items-center justify-between gap-3 min-w-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon size={16} className={`${iconColor} shrink-0`} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{translateTransactionType(tx.type, t)}</p>
                        <p className="text-[11px] text-gray-500 truncate">
                          {translateTransactionDescription(
                            tx.description ? tx.description.replace(/\bMNX\b/g, 'AVX').replace(/\bMintrix\b/gi, 'XEVION') : '',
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
          )}
        </section>

        {/* Right: Daily Arena Launchers + Core Module Rail + Dispatches */}
        <div className="lg:col-span-5 space-y-6">
          {/* Interactive Daily Portals */}
          <div className="grid grid-cols-2 divide-x xvn-hairline-border border-y xvn-hairline-border">
            <button
              type="button"
              onClick={() => { haptic('light'); play('tap'); onNavigate('rewards'); }}
              className="py-4 pr-3 text-left flex flex-col justify-between gap-2 hover:bg-aurevix-electric/[0.04] transition-colors btn-press min-h-[88px]"
            >
              <div className="flex items-center justify-between gap-2">
                <Flame size={17} className={dailyPulseClaimed ? 'text-gray-400' : 'text-amber-400'} />
                <span className="text-xs font-mono font-bold text-white tabular-nums">{profile.daily_streak}d</span>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{copy.arena_daily_checkin}</p>
                <p className={`text-[11px] truncate ${dailyPulseClaimed ? 'text-gray-400' : 'text-emerald-400 font-medium'}`}>
                  {dailyPulseClaimed ? copy.cmd_pulse_done : copy.cmd_pulse_ready}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => { haptic('light'); play('tap'); onNavigate('spin'); }}
              className="py-4 pl-3 text-left flex flex-col justify-between gap-2 hover:bg-aurevix-electric/[0.04] transition-colors btn-press min-h-[88px]"
            >
              <div className="flex items-center justify-between gap-2">
                <Disc3 size={17} className={wheelSpunToday ? 'text-gray-400' : 'text-aurevix-sky'} />
                <ChevronRight size={14} className="text-gray-500" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{copy.arena_pulse_wheel}</p>
                <p className={`text-[11px] truncate ${wheelSpunToday ? 'text-gray-400' : 'text-aurevix-sky font-medium'}`}>
                  {wheelSpunToday ? copy.cmd_wheel_done : copy.cmd_wheel_ready}
                </p>
              </div>
            </button>
          </div>

          {/* Core Modules Directory */}
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400 mb-2">
              {copy.cmd_quick_hub}
            </h2>
            <div className="xvn-divide-hairline border-y xvn-hairline-border">
              <ModuleRow
                icon={Cpu}
                title={copy.cmd_open_node}
                meta={connected ? `${formatMiningRate(miningRate)} ${t.avx_per_hr}` : copy.cmd_node_standby}
                onClick={() => { haptic('light'); play('tap'); onNavigate('mining'); }}
              />
              <ModuleRow
                icon={Wallet}
                title={copy.cmd_open_vault}
                meta={copy.vault_sub}
                onClick={() => { haptic('light'); play('tap'); onNavigate('earnings'); }}
              />
              <ModuleRow
                icon={Gamepad2}
                title={copy.cmd_open_arena}
                meta={`${copy.arena_tab_quests} · ${copy.arena_tab_dice}`}
                onClick={() => { haptic('light'); play('tap'); onNavigate('tasks'); }}
              />
              <ModuleRow
                icon={Network}
                title={copy.cmd_open_network}
                meta={copy.network_title}
                onClick={() => { haptic('light'); play('tap'); onNavigate('referrals'); }}
              />
            </div>
          </div>

          {/* Dispatches & Utilities */}
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400 mb-2">
              {copy.cmd_announcements_title}
            </h2>
            <div className="xvn-divide-hairline border-y xvn-hairline-border">
              <UtilityRow
                icon={Bell}
                label={t.notifications}
                badge={unreadNotifications > 0 ? String(unreadNotifications) : undefined}
                onClick={() => onNavigate('notifications')}
              />
              <UtilityRow icon={HelpCircle} label={t.faq} onClick={() => onNavigate('faq')} />
              <UtilityRow icon={HeadphonesIcon} label={t.support} onClick={() => onNavigate('support')} />
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

function ModuleRow({
  icon: Icon,
  title,
  meta,
  onClick,
}: {
  icon: typeof Cpu;
  title: string;
  meta: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full min-h-[52px] py-3 flex items-center justify-between gap-3 text-left hover:bg-aurevix-electric/[0.04] transition-colors btn-press"
    >
      <div className="flex items-center gap-3 min-w-0">
        <Icon size={17} className="text-aurevix-sky shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate">{title}</p>
          <p className="text-[11px] text-gray-500 truncate tabular-nums">{meta}</p>
        </div>
      </div>
      <ChevronRight size={15} className="text-gray-500 shrink-0" />
    </button>
  );
}

function UtilityRow({
  icon: Icon,
  label,
  badge,
  onClick,
}: {
  icon: typeof Settings;
  label: string;
  badge?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={() => { haptic('light'); onClick(); }}
      className="w-full min-h-[46px] py-2.5 flex items-center justify-between gap-3 hover:bg-aurevix-electric/[0.04] transition-colors btn-press"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1 text-left">
        <Icon size={16} className="text-aurevix-sky shrink-0" />
        <span className="text-sm font-medium text-gray-200 truncate">{label}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {badge && (
          <span className="text-xs font-mono font-bold text-red-400 tabular-nums">{badge}</span>
        )}
        <ChevronRight size={15} className="text-gray-500" />
      </div>
    </button>
  );
}
