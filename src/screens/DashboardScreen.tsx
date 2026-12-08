import { useState, useEffect, useCallback, useRef } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useWallet } from '@/hooks/useWallet';
import { usePlanRefreshSignal } from '@/hooks/usePlanRefreshSignal';
import { useLanguage } from '@/hooks/useLanguage';
import { getNodeTierName } from '@/lib/planNames';
import { formatBalance, formatMiningRate, isSameUtcDay } from '@/lib/format';
import { translateApiError, translateTransactionDescription, translateTransactionType } from '@/lib/localizeDynamic';
import { haptic } from '@/lib/telegram';
import { fetchNotifications, fetchTransactionsResult, fetchInvestmentPlanById } from '@/lib/api';
import { useSound } from '@/hooks/useSound';
import { XevionLogo } from '@/components/Logo';
import { AvxMark } from '@/components/xevion/AssetMark';
import { XevionLoader } from '@/components/xevion/XevionLoader';
import { resolveWalletErrorMessage } from '@/lib/walletHelpers';
import { getXevionCopy } from '@/lib/xevionCopy';
import { computeXevionProgression } from '@/lib/xevionProgression';
import {
  Cpu,
  Gift,
  Users,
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
  Sparkles,
  Shield,
  RefreshCw,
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
  referral: Users,
  daily: Flame,
  spin: Trophy,
  task: Target,
  plan: Wallet,
};

const transactionColors: Record<string, string> = {
  deposit: 'text-emerald-400',
  withdraw: 'text-red-400',
  mining: 'text-xvn-volt',
  referral: 'text-xvn-teal',
  daily: 'text-amber-400',
  spin: 'text-violet-400',
  task: 'text-sky-400',
  plan: 'text-xvn-silver',
};

export function DashboardScreen({ onNavigate, isActive = true }: { onNavigate: (s: Screen) => void; isActive?: boolean }) {
  const { profile, miningRate, syncMiningRate } = useProfile();
  const { connected, connect, walletError } = useWallet();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
  const [recentTx, setRecentTx] = useState<Transaction[]>([]);
  const [txLoading, setTxLoading] = useState(true);
  const [txError, setTxError] = useState<string | null>(null);
  const [planName, setPlanName] = useState(t.free);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const hasLoadedTxRef = useRef(false);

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

    window.addEventListener('xevion:notifications-changed', handleLocalNotificationChange);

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
      window.removeEventListener('xevion:notifications-changed', handleLocalNotificationChange);
      if (interval !== undefined) window.clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [profile?.id, isActive]);

  const profileId = profile?.id;
  const profileTgId = profile?.tg_id;

  const refreshRecentActivity = useCallback(async (options: { showSpinner?: boolean; bypassCache?: boolean } = {}) => {
    if (!profileId || profileTgId === undefined) return;
    if (options.showSpinner || !hasLoadedTxRef.current) {
      setTxLoading(true);
    }
    if (options.showSpinner) {
      setTxError(null);
    }
    try {
      const result = await fetchTransactionsResult(profileId, profileTgId, undefined, 0, 5, {
        bypassCache: options.bypassCache,
      });
      if (result.error) {
        if (!hasLoadedTxRef.current || options.showSpinner) {
          setTxError(t.failed_load);
        }
      } else {
        hasLoadedTxRef.current = true;
        setRecentTx(result.data);
        setTxError(null);
      }
    } catch {
      if (!hasLoadedTxRef.current || options.showSpinner) {
        setTxError(t.failed_load);
      }
    } finally {
      setTxLoading(false);
    }
  }, [profileId, profileTgId, t.failed_load]);

  useEffect(() => {
    hasLoadedTxRef.current = false;
    setRecentTx([]);
    setTxError(null);
    setTxLoading(true);
  }, [profileId]);

  useEffect(() => {
    if (!profileId || profileTgId === undefined || !isActive) return;
    let active = true;

    const loadIfActive = (showSpinner = false) => {
      if (!active) return;
      void refreshRecentActivity({ showSpinner });
    };

    loadIfActive(!hasLoadedTxRef.current);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadIfActive(false);
    }, 8000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [profileId, profileTgId, isActive, refreshRecentActivity]);

  const miningActive = Boolean(profile && connected);
  const displayBalance = useLiveCounter(profile?.balance ?? 0, miningRate, miningActive, profile?.last_mine_at, true);
  const displayMined = useLiveCounter(profile?.total_mined ?? 0, miningRate, miningActive, profile?.last_mine_at);

  if (!profile) return null;

  const displayName = profile.first_name || (profile.username ? `@${profile.username}` : copy.role_member);
  const progression = computeXevionProgression(profile, { walletConnected: connected });
  const dailyPulseClaimed = isSameUtcDay(profile.last_daily_claim);
  const wheelSpunToday = isSameUtcDay(profile.last_spin_at);

  return (
    <PageShell>
      {/* Calm Header Masthead */}
      <header className="flex items-center justify-between gap-3 pb-5 mb-6 border-b xvn-hairline-border xvn-reveal">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative w-11 h-11 rounded-xl xvn-desk-panel flex items-center justify-center shrink-0">
            {miningActive && isActive && (
              <span className="absolute -inset-1 rounded-xl border border-xvn-volt/35 xvn-energy-ring pointer-events-none" />
            )}
            <XevionLogo size={30} animated={isActive} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wide text-xvn-volt truncate">{copy.cmd_kicker}</p>
            <h1 className="font-display text-lg sm:text-xl font-bold text-white leading-tight truncate">
              {copy.cmd_welcome.replace('{name}', displayName)}
            </h1>
            <p className="text-xs text-gray-400 truncate mt-0.5">
              {profile.username ? `@${profile.username}` : `ID ${profile.tg_id}`}
              {' · '}
              {profile.total_deposited > 0 ? t.paid_member : t.free_member}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => { haptic('light'); play('tap'); onNavigate('notifications'); }}
            className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border xvn-hairline-border bg-[var(--xvn-surface)] hover:border-xvn-teal/45 transition-colors btn-press"
            aria-label={t.notifications}
          >
            <Bell size={18} className="text-xvn-volt" />
            {unreadNotifications > 0 && (
              <span className="text-on-accent absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-red-500 font-mono text-[10px] font-bold flex items-center justify-center tabular-nums xvn-pop-in">
                {unreadNotifications > 99 ? '99+' : unreadNotifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => { haptic('light'); play('tap'); onNavigate('settings'); }}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border xvn-hairline-border bg-[var(--xvn-surface)] hover:border-xvn-teal/45 transition-colors btn-press"
            aria-label={t.settings}
          >
            <Settings size={18} className="text-xvn-silver" />
          </button>
        </div>
      </header>

      {/* Primary Hero & Progression Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch mb-6">
        {/* Left 7 Cols: Balance & Primary Actions */}
        <section className="relative overflow-hidden lg:col-span-7 xvn-desk-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5 xvn-stagger-1">
          {miningActive && isActive && (
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-xvn-volt/75 to-transparent xvn-sweep-bar" />
          )}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <AvxMark size={18} />
                <span className="xvn-kicker-label">{copy.cmd_treasury_label}</span>
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold">
                {connected ? (
                  <>
                    {isActive && (
                      <span className="flex items-end gap-0.5 h-3" aria-hidden="true">
                        <span className="w-[2.5px] h-2 rounded-full bg-emerald-400 xvn-eq-bar" style={{ ['--delay' as string]: '0ms' }} />
                        <span className="w-[2.5px] h-3 rounded-full bg-emerald-400 xvn-eq-bar" style={{ ['--delay' as string]: '180ms' }} />
                        <span className="w-[2.5px] h-2.5 rounded-full bg-emerald-400 xvn-eq-bar" style={{ ['--delay' as string]: '360ms' }} />
                      </span>
                    )}
                    <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                      {isActive && <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 xvn-energy-ring" />}
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                    </span>
                  </>
                ) : (
                  <Activity size={13} className="text-gray-500 shrink-0" />
                )}
                <span className={connected ? 'text-emerald-400' : 'text-gray-400'}>
                  {connected ? copy.cmd_node_live : copy.cmd_node_standby}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 mb-5">
              <span className="numeric-display font-display text-[clamp(2.2rem,8.5vw,3.35rem)] leading-none font-extrabold text-white glow-xvn tabular-nums break-all">
                {formatBalance(displayBalance)}
              </span>
              <span className="font-mono text-sm font-bold tracking-[0.14em] text-xvn-volt shrink-0">AVX</span>
            </div>

            {/* Clean Hairline-Separated Metrics Strip */}
            <div className="grid grid-cols-3 divide-x xvn-divide-hairline border-y xvn-hairline-border py-3.5">
              <div className="pr-2.5 min-w-0">
                <p className="text-[11px] text-gray-400 truncate">{t.ton_balance}</p>
                <p className="mt-1 font-mono text-xs sm:text-sm font-bold text-xvn-volt tabular-nums truncate">
                  {formatBalance(profile.ton_balance)} TON
                </p>
              </div>
              <div className="px-2.5 sm:px-3.5 min-w-0">
                <p className="text-[11px] text-gray-400 truncate">{t.mined}</p>
                <p className="mt-1 font-mono text-xs sm:text-sm font-bold text-white tabular-nums truncate">
                  {formatBalance(displayMined)} AVX
                </p>
              </div>
              <div className="pl-2.5 sm:pl-3.5 min-w-0">
                <p className="text-[11px] text-gray-400 truncate">{t.plan}</p>
                <p className="mt-1 text-xs sm:text-sm font-bold text-white truncate">
                  {getNodeTierName(planName, lang)}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3.5">
            {connected ? (
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-gray-300 truncate tabular-nums">
                  {t.auto_mining_at}{' '}
                  <strong className="text-xvn-volt font-mono">{formatMiningRate(miningRate)} {t.avx_per_hr}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => { haptic('light'); play('tap'); onNavigate('mining'); }}
                  className="text-xs font-semibold text-xvn-volt hover:text-xvn-teal inline-flex items-center gap-0.5 shrink-0 min-h-[36px]"
                >
                  <span>{copy.node_title}</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => { haptic('medium'); play('tap'); connect(); }}
                className="w-full min-h-[46px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl btn-xvn-primary font-semibold text-xs text-center btn-press"
              >
                <Wallet size={15} className="shrink-0" />
                <span>{t.connect_wallet_to_mine}</span>
              </button>
            )}

            {walletError && (
              <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl xvn-shake">
                <AlertCircle size={15} className="text-red-400 flex-shrink-0" />
                <p className="text-xs text-red-400 min-w-0 break-words">
                  {translateApiError(resolveWalletErrorMessage(walletError, t.wallet_in_use), t)}
                </p>
              </div>
            )}

            {/* Vault Action Strip */}
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => { haptic('medium'); play('tap'); onNavigate('deposit'); }}
                className="min-w-0 min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl btn-xvn-primary px-2 py-2.5 text-xs font-semibold btn-press"
              >
                <ArrowDownLeft size={15} className="shrink-0" />
                <span className="truncate">{copy.vault_fund}</span>
              </button>
              <button
                type="button"
                onClick={() => { haptic('medium'); play('tap'); onNavigate('swap'); }}
                className="min-w-0 min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl btn-xvn-secondary px-2 py-2.5 text-xs font-semibold btn-press"
              >
                <ArrowRightLeft size={15} className="text-xvn-volt shrink-0" />
                <span className="truncate">{copy.vault_convert}</span>
              </button>
              <button
                type="button"
                onClick={() => { haptic('medium'); play('tap'); onNavigate('withdraw'); }}
                className="min-w-0 min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl btn-xvn-secondary px-2 py-2.5 text-xs font-semibold btn-press"
              >
                <ArrowUpRight size={15} className="text-xvn-volt shrink-0" />
                <span className="truncate">{copy.vault_transfer}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right 5 Cols: Progression & Daily Rewards */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <button
            type="button"
            onClick={() => { haptic('light'); play('tap'); onNavigate('tasks'); }}
            className="group xvn-desk-panel xvn-card-interactive rounded-2xl p-5 text-left flex-1 flex flex-col justify-between gap-4 xvn-stagger-2"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-xvn-teal/12 border border-xvn-teal/25 flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105">
                  <Shield size={17} className="text-xvn-volt" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-xvn-volt">
                    {copy.cmd_evolution_level.replace('{level}', String(progression.rank.level))}
                  </p>
                  <p className="font-display text-lg font-bold text-white truncate">
                    {copy.ranks[progression.rank.id]}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-xvn-volt tabular-nums shrink-0">
                {progression.xp.toLocaleString()} {copy.xp_unit}
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-gray-400 tabular-nums">
                <span>{copy.arena_milestones_title}</span>
                <span className="font-mono font-semibold text-white">
                  {progression.unlockedCount}/{progression.milestones.length}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-[var(--xvn-surface-inset)] overflow-hidden">
                <div
                  className={`h-full rounded-full bg-xvn-teal transition-all duration-500 ${isActive && progression.progressPercent > 0 ? 'xvn-sweep-bar' : ''}`}
                  style={{ width: `${Math.max(4, progression.progressPercent)}%` }}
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
                <ChevronRight size={14} className="text-xvn-volt shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
              </div>
            </div>
          </button>

          {/* Daily Rewards & Pulse Wheel */}
          <div className="grid grid-cols-2 gap-3 xvn-stagger-3">
            <button
              type="button"
              onClick={() => { haptic('light'); play('tap'); onNavigate('rewards'); }}
              className={`relative overflow-hidden group xvn-desk-panel xvn-card-interactive rounded-2xl p-4 text-left flex flex-col justify-between gap-3 min-h-[108px] ${
                !dailyPulseClaimed ? 'border-amber-400/35' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="relative flex items-center justify-center">
                  {!dailyPulseClaimed && isActive && (
                    <span className="absolute -inset-1.5 rounded-full border border-amber-400/50 xvn-energy-ring pointer-events-none" />
                  )}
                  <Flame size={19} className={`transition-transform duration-150 group-hover:scale-110 ${dailyPulseClaimed ? 'text-gray-400' : `text-amber-400 ${isActive ? 'xvn-nexus-pulse' : ''}`}`} />
                </div>
                <span className="font-mono text-xs font-bold text-white tabular-nums">
                  {profile.daily_streak}{t.day_short}
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{copy.arena_daily_checkin}</p>
                <p className={`text-[11px] truncate mt-0.5 ${dailyPulseClaimed ? 'text-gray-400' : 'text-emerald-400 font-semibold'}`}>
                  {dailyPulseClaimed ? copy.cmd_pulse_done : copy.cmd_pulse_ready}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => { haptic('light'); play('tap'); onNavigate('spin'); }}
              className={`relative overflow-hidden group xvn-desk-panel xvn-card-interactive rounded-2xl p-4 text-left flex flex-col justify-between gap-3 min-h-[108px] ${
                !wheelSpunToday ? 'border-xvn-teal/45' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="relative flex items-center justify-center">
                  {!wheelSpunToday && isActive && (
                    <span className="absolute -inset-1.5 rounded-full border border-xvn-volt/50 xvn-energy-ring pointer-events-none" />
                  )}
                  <Disc3
                    size={19}
                    className={`transition-transform duration-200 group-hover:rotate-45 ${
                      wheelSpunToday ? 'text-gray-400' : `text-xvn-volt ${isActive ? 'xvn-spin-slow' : ''}`
                    }`}
                  />
                </div>
                <ChevronRight size={14} className="text-gray-500 transition-transform duration-150 group-hover:translate-x-0.5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{copy.arena_pulse_wheel}</p>
                <p className={`text-[11px] truncate mt-0.5 ${wheelSpunToday ? 'text-gray-400' : 'text-xvn-volt font-semibold'}`}>
                  {wheelSpunToday ? copy.cmd_wheel_done : copy.cmd_wheel_ready}
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Lower Workspace Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 7 Cols: Recent Activity */}
        <section className="lg:col-span-7 min-w-0 xvn-desk-panel rounded-2xl overflow-hidden xvn-stagger-4">
          <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b xvn-hairline-border">
            <h2 className="xvn-kicker-label truncate">{t.recent_activity}</h2>
            <button
              type="button"
              onClick={() => { haptic('light'); play('tap'); onNavigate('earnings'); }}
              className="min-h-[44px] min-w-[44px] px-2 -my-2 -mr-2 inline-flex items-center justify-end rounded-lg text-xs font-semibold text-xvn-volt hover:bg-xvn-teal/10 hover:text-xvn-teal shrink-0"
            >
              {t.view_all}
            </button>
          </div>

          {txLoading && recentTx.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2.5 text-xs text-gray-400">
              <XevionLoader size="sm" />
              <span>{t.loading_transactions}</span>
            </div>
          ) : txError && recentTx.length === 0 ? (
            <div className="py-10 px-4 text-center">
              <AlertCircle size={22} className="text-red-400 mx-auto mb-2" />
              <p className="text-sm text-red-300 mb-3">{txError}</p>
              <button
                type="button"
                onClick={() => void refreshRecentActivity({ showSpinner: true, bypassCache: true })}
                className="btn-xvn-primary min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 btn-press"
              >
                <RefreshCw size={13} /> {t.retry}
              </button>
            </div>
          ) : recentTx.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <p className="text-sm text-gray-400">{t.no_transactions}</p>
              <p className="text-xs text-gray-500 mt-1">{t.start_mining}</p>
            </div>
          ) : (
            <div className="xvn-divide-hairline">
              {recentTx.map((tx) => {
                const Icon = transactionIcons[tx.type] || Gift;
                const iconColor = transactionColors[tx.type] || 'text-gray-400';
                const txCurrency = tx.token
                  ? (tx.token.toUpperCase() === 'MNX' ? 'AVX' : tx.token.toUpperCase())
                  : tx.type === 'task' || tx.type === 'daily' || tx.type === 'spin' || tx.type === 'mining'
                  ? 'AVX'
                  : null;
                return (
                  <div key={tx.id} className="px-5 py-3.5 flex items-center justify-between gap-3 min-w-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[var(--xvn-surface-inset)] flex items-center justify-center shrink-0">
                        <Icon size={15} className={iconColor} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{translateTransactionType(tx.type, t)}</p>
                        <p className="text-[11px] text-gray-400 truncate">
                          {translateTransactionDescription(
                            tx.description ? tx.description.replace(/\bMNX\b/g, 'AVX').replace(/\bMintrix\b/gi, 'XEVION') : '',
                            t,
                            lang,
                            tx.type,
                          )}
                        </p>
                      </div>
                    </div>
                    <span className={`font-mono text-xs sm:text-sm font-bold flex-shrink-0 whitespace-nowrap tabular-nums ${tx.amount > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {tx.amount > 0 ? '+' : ''}{formatBalance(tx.amount)}{txCurrency ? ` ${txCurrency}` : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right 5 Cols: Quick Shortcuts & Support */}
        <div className="lg:col-span-5 space-y-4 xvn-stagger-5">
          <div>
            <h2 className="xvn-kicker-label mb-2.5">{copy.cmd_quick_hub}</h2>
            <div className="grid grid-cols-2 gap-2.5">
              <ModuleTile
                icon={Cpu}
                title={copy.cmd_open_node}
                meta={connected ? `${formatMiningRate(miningRate)} ${t.avx_per_hr}` : copy.cmd_node_standby}
                onClick={() => { haptic('light'); play('tap'); onNavigate('mining'); }}
              />
              <ModuleTile
                icon={Wallet}
                title={copy.cmd_open_vault}
                meta={copy.vault_title}
                onClick={() => { haptic('light'); play('tap'); onNavigate('earnings'); }}
              />
              <ModuleTile
                icon={Sparkles}
                title={copy.cmd_open_arena}
                meta={copy.arena_tab_quests}
                onClick={() => { haptic('light'); play('tap'); onNavigate('tasks'); }}
              />
              <ModuleTile
                icon={Users}
                title={copy.cmd_open_network}
                meta={copy.network_title}
                onClick={() => { haptic('light'); play('tap'); onNavigate('referrals'); }}
              />
            </div>
          </div>

          <div className="xvn-desk-panel rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b xvn-hairline-border">
              <h2 className="xvn-kicker-label">{copy.cmd_announcements_title}</h2>
            </div>
            <div className="xvn-divide-hairline">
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

function ModuleTile({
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
      className="group xvn-desk-panel xvn-card-interactive rounded-2xl p-4 text-left min-h-[86px] flex flex-col justify-between gap-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <Icon size={17} className="text-xvn-volt shrink-0 transition-transform duration-150 group-hover:scale-110" />
        <ChevronRight size={14} className="text-gray-500 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-bold text-white truncate">{title}</p>
        <p className="text-[11px] text-gray-400 truncate tabular-nums mt-0.5">{meta}</p>
      </div>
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
      className="group w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-xvn-teal/[0.04] transition-colors btn-press"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1 text-left">
        <Icon size={16} className="text-xvn-volt shrink-0 transition-transform duration-150 group-hover:scale-105" />
        <span className="text-sm font-medium text-gray-200 truncate">{label}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {badge && (
          <span className="text-xs font-mono font-bold text-red-400 tabular-nums">{badge}</span>
        )}
        <ChevronRight size={14} className="text-gray-500 transition-transform duration-150 group-hover:translate-x-0.5" />
      </div>
    </button>
  );
}
