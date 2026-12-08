import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Copy,
  Gift,
  Inbox,
  MessageCircle,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';
import { XevionLoader } from '@/components/xevion/XevionLoader';
import {
  fetchNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  fetchWithdrawalRequests,
  claimBonusSpinGrant,
} from '@/lib/api';
import { promiseWithTimeout } from '@/lib/requestCache';
import { supabase, type Notification, type WithdrawalRequest } from '@/lib/supabase';
import { formatBalance, formatDateTime, getClientTimeZone, toUserFriendlyAddress } from '@/lib/format';
import { copyText } from '@/lib/clipboard';
import { haptic } from '@/lib/telegram';
import type { Translations } from '@/lib/i18n';
import {
  normalizeLegacyNotificationMessage,
  normalizeLegacyNotificationTitle,
  translateApiError,
  translateNotificationMessage,
  translateNotificationTitle,
} from '@/lib/localizeDynamic';

type InboxFilter = 'all' | 'unread' | 'tx' | 'updates';

function withdrawalStatusClass(status: WithdrawalRequest['status']): string {
  switch (status) {
    case 'pending': return 'text-amber-400';
    case 'approved': return 'text-xvn-volt';
    case 'paid': return 'text-emerald-400';
    case 'rejected': return 'text-red-400';
    default: return 'text-gray-400';
  }
}

function withdrawalStatusLabel(status: WithdrawalRequest['status'], t: Translations): string {
  switch (status) {
    case 'pending': return t.wd_status_pending;
    case 'approved': return t.wd_status_approved;
    case 'paid': return t.wd_status_paid;
    case 'rejected': return t.wd_status_declined;
    default: return status;
  }
}

function cleanNotificationTitle(title: string): string {
  return normalizeLegacyNotificationTitle(title);
}

function cleanNotificationMessage(title: string, message: string): string {
  const cleaned = normalizeLegacyNotificationMessage(title, message);
  if (cleanNotificationTitle(title) === 'Mining Plan Activated') {
    const match = cleaned.match(
      /^Your\s+(?:["'“”‘’]([^"'“”‘’]+)["'“”‘’]|(.+?))\s+mining plan is active(?:\.\s*Your TON payment was verified successfully)?\s+and mining has started\.?$/i,
    );
    if (match) {
      const planName = (match[1] ?? match[2] ?? '').trim();
      if (planName) {
        return `Your ${planName} mining plan is active and mining has started.`;
      }
    }
  }
  return cleaned;
}

function withdrawalChatTitle(status: WithdrawalRequest['status'] | undefined, t: Translations): string {
  switch (status) {
    case 'pending': return t.wd_chat_title_pending;
    case 'approved': return t.wd_chat_title_approved;
    case 'paid': return t.wd_chat_title_paid;
    case 'rejected': return t.wd_chat_title_declined;
    default: return t.wd_chat_title_default;
  }
}

function withdrawalIdFromNotification(notification: Notification): string | null {
  if (notification.withdrawal_request_id) return notification.withdrawal_request_id;
  if (!notification.event_key?.startsWith('withdrawal:')) return null;
  const requestId = notification.event_key.split(':')[1];
  return requestId || null;
}

function withdrawalStatusFromEventKey(eventKey: string | null | undefined, fallback?: WithdrawalRequest['status']): WithdrawalRequest['status'] | undefined {
  if (!eventKey?.startsWith('withdrawal:')) return fallback;
  const stage = eventKey.split(':')[2];
  switch (stage) {
    case 'received': return 'pending';
    case 'approved': return 'approved';
    case 'rejected': return 'rejected';
    case 'paid': return 'paid';
    default: return fallback;
  }
}

function withdrawalChatLines(withdrawal: WithdrawalRequest, status: WithdrawalRequest['status'], t: Translations): string[] {
  const amount = formatBalance(withdrawal.amount);
  const interpolateAmount = (template: string) => template.replace(/\{amount\}/g, amount);
  if (status === 'pending') {
    return [
      interpolateAmount(t.wd_chat_pending_1),
      t.wd_chat_pending_2,
      t.wd_chat_pending_3,
    ];
  }
  if (status === 'approved') {
    return [
      interpolateAmount(t.wd_chat_approved_1),
      t.wd_chat_approved_2,
      t.wd_chat_approved_3,
    ];
  }
  if (status === 'rejected') {
    return [
      interpolateAmount(t.wd_chat_declined_1),
      t.wd_chat_declined_2,
    ];
  }
  if (status === 'paid') {
    return [
      interpolateAmount(t.wd_chat_paid_1),
      t.wd_chat_paid_2.replace(/\{wallet\}/g, toUserFriendlyAddress(withdrawal.wallet_address, false)),
      t.wd_chat_paid_3.replace(/\{txHash\}|\{tx\}/g, withdrawal.tx_hash ?? t.not_set),
      t.wd_chat_paid_4,
    ];
  }
  return [
    interpolateAmount(t.wd_chat_default_1),
    t.wd_chat_default_2,
  ];
}

function getSupportChatLines(t: Translations): string[] {
  return [
    t.support_chat_1,
    t.support_chat_2,
    t.support_chat_3,
  ];
}

function bonusGrantIdFromNotification(notification: Notification): string | null {
  const eventKey = notification.event_key;
  if (!eventKey?.startsWith('bonus_grant:') && !eventKey?.startsWith('bonus_spin:')) return null;
  const id = eventKey.split(':')[1];
  return id || null;
}

function dispatchDomainTag(
  notification: Notification,
  isWithdrawal: boolean,
  isBonus: boolean,
  copy: ReturnType<typeof getXevionCopy>,
): { code: string; accent: string } {
  if (notification.type === 'deposit' || isWithdrawal) {
    return { code: copy.notif_badge_financial, accent: 'text-emerald-400' };
  }
  if (notification.type === 'support') {
    return { code: copy.notif_badge_support, accent: 'text-xvn-volt' };
  }
  if (isBonus || notification.type === 'referral') {
    return { code: copy.notif_badge_rewards, accent: 'text-amber-300' };
  }
  return { code: copy.notif_badge_update, accent: 'text-xvn-volt' };
}

function DispatchIcon({ type, withdrawalStatus }: { type: string; withdrawalStatus?: string }) {
  if (type === 'withdrawal') {
    switch (withdrawalStatus) {
      case 'paid': return <CheckCircle2 size={17} className="text-emerald-400" />;
      case 'rejected': return <ShieldAlert size={17} className="text-red-400" />;
      case 'approved': return <Check size={17} className="text-xvn-volt" />;
      case 'pending': return <ArrowUpRight size={17} className="text-amber-400" />;
      default: return <ArrowUpRight size={17} className="text-xvn-volt" />;
    }
  }
  if (type === 'support') return <MessageCircle size={17} className="text-xvn-volt" />;
  if (type === 'bonus_spin') return <Gift size={17} className="text-amber-300" />;
  if (type === 'deposit') return <TrendingUp size={17} className="text-emerald-400" />;
  if (type === 'referral') return <Users size={17} className="text-xvn-volt" />;
  return <Bell size={17} className="text-xvn-volt" />;
}

export function NotificationsScreen({
  onBack,
  onOpenSupport,
  onOpenWithdrawal,
  onOpenSpin,
  onOpenDeposit,
  onOpenReferrals,
  isActive = true,
}: {
  onBack: () => void;
  onOpenSupport: (messageId: string | null) => void;
  onOpenWithdrawal: (requestId: string) => void;
  onOpenSpin: () => void;
  onOpenDeposit: () => void;
  onOpenReferrals: () => void;
  isActive?: boolean;
}) {
  const { profile } = useProfile();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [markingAll, setMarkingAll] = useState(false);
  const [withdrawals, setWithdrawals] = useState<Record<string, WithdrawalRequest>>({});
  const [selectedDesktopNotification, setSelectedDesktopNotification] = useState<Notification | null>(null);
  const [detailNotification, setDetailNotification] = useState<Notification | null>(null);
  const [copiedField, setCopiedField] = useState<'wallet' | 'transaction' | null>(null);
  const [claimingBonus, setClaimingBonus] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimOutcome, setClaimOutcome] = useState<'already_claimed' | 'expired' | null>(null);

  const loadNotifications = async (showLoader = false) => {
    if (!profile) {
      setLoading(false);
      return;
    }
    if (showLoader) setLoading(true);
    setError(false);

    let result: { data: Notification[]; error: string | null };
    try {
      result = await promiseWithTimeout(
        fetchNotifications(profile.id),
        10000,
        'timeout',
      );
    } catch {
      result = { data: [], error: 'timeout' };
    }

    if (result.error) setError(true);
    setNotifications(result.data);
    setSelectedDesktopNotification((prev) => {
      if (prev && result.data.some((n) => n.id === prev.id)) {
        return result.data.find((n) => n.id === prev.id) ?? prev;
      }
      return result.data[0] ?? null;
    });
    setLoading(false);

    void fetchWithdrawalRequests(profile.id, profile.tg_id).then((withdrawalData) => {
      setWithdrawals(Object.fromEntries((withdrawalData ?? []).map((request) => [request.id, request])));
    });
  };

  useEffect(() => {
    if (!isActive) return;
    let lastResumeAt = 0;
    void loadNotifications(notifications.length === 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadNotifications();
    }, 8000);
    const refreshOnResume = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastResumeAt < 1500) return;
      lastResumeAt = now;
      void loadNotifications();
    };
    document.addEventListener('visibilitychange', refreshOnResume);
    window.addEventListener('focus', refreshOnResume);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshOnResume);
      window.removeEventListener('focus', refreshOnResume);
    };
  }, [profile?.id, isActive]);

  useEffect(() => {
    if (!profile) return;
    const channel = supabase
      .channel(`notifications-user-events:${profile.id}`)
      .on('broadcast', { event: 'notifications:changed' }, () => { if (isActive) void loadNotifications(); })
      .on('broadcast', { event: 'support:deleted' }, (payload) => {
        const deletedIds: string[] = payload?.payload?.support_messages_deleted ?? [];
        if (deletedIds.length > 0) {
          setNotifications((current) => current.filter(
            (notification) => !notification.support_message_id || !deletedIds.includes(notification.support_message_id),
          ));
        }
        setDetailNotification((current) => {
          if (!current || !current.support_message_id) return current;
          return deletedIds.includes(current.support_message_id) ? null : current;
        });
      })
      .on('broadcast', { event: 'support:replied' }, () => { if (isActive) void loadNotifications(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile?.id, isActive]);

  const unreadCount = notifications.filter((notification) => !notification.read_at).length;
  const txCount = useMemo(
    () => notifications.filter((n) => n.type === 'deposit' || Boolean(withdrawalIdFromNotification(n))).length,
    [notifications],
  );
  const updatesCount = notifications.length - txCount;

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'unread') return !n.read_at;
      if (filter === 'tx') return n.type === 'deposit' || Boolean(withdrawalIdFromNotification(n));
      if (filter === 'updates') return n.type !== 'deposit' && !withdrawalIdFromNotification(n);
      return true;
    });
  }, [notifications, filter]);

  const handleRead = async (notification: Notification) => {
    if (notification.read_at || !profile) return;
    haptic('light');
    const result = await markNotificationRead(notification.id);
    if (!result.error) {
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((item) => item.id === notification.id
        ? { ...item, read_at: readAt }
        : item));
      setSelectedDesktopNotification((prev) => prev?.id === notification.id ? { ...prev, read_at: readAt } : prev);
      window.dispatchEvent(new CustomEvent('xevion:notifications-changed', {
        detail: { unreadCount: Math.max(0, unreadCount - 1) },
      }));
    }
  };

  const handleNotificationClick = async (notification: Notification) => {
    if (!notification.read_at) await handleRead(notification);
    setCopiedField(null);
    setClaimError(null);
    setClaimOutcome(null);
    setSelectedDesktopNotification(notification);

    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
    if (isDesktop) {
      return;
    }

    setDetailNotification(notification);
  };

  const handleClaimBonusSpins = async (grantId: string) => {
    if (!profile || claimingBonus) return;
    setClaimingBonus(true);
    setClaimError(null);
    setClaimOutcome(null);
    haptic('light');
    const result = await claimBonusSpinGrant(profile.id, profile.tg_id, grantId);
    setClaimingBonus(false);
    if (result.error) {
      const normalizedError = result.error.toLowerCase();
      if (normalizedError.includes('already been claimed') || normalizedError.includes('already claimed')) {
        setClaimOutcome('already_claimed');
        setClaimError(null);
      } else if (normalizedError.includes('expired') || normalizedError.includes('deadline')) {
        setClaimOutcome('expired');
        setClaimError(null);
      } else {
        setClaimError(translateApiError(result.error, t));
      }
      haptic('error');
      return;
    }
    haptic('success');
    play('notification');
    setDetailNotification(null);
    onOpenSpin();
  };

  const handleMarkAllRead = async () => {
    if (!profile || unreadCount === 0) return;
    setMarkingAll(true);
    const result = await markAllNotificationsRead();
    setMarkingAll(false);
    if (!result.error) {
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((notification) => ({
        ...notification,
        read_at: notification.read_at ?? readAt,
      })));
      setSelectedDesktopNotification((prev) => prev ? { ...prev, read_at: prev.read_at ?? readAt } : prev);
      window.dispatchEvent(new CustomEvent('xevion:notifications-changed', {
        detail: { unreadCount: 0 },
      }));
      play('notification');
    }
  };

  const resolveDispatchPresentation = (target: Notification) => {
    const reqId = withdrawalIdFromNotification(target);
    const withdrawal = reqId ? withdrawals[reqId] : undefined;
    const status = withdrawalStatusFromEventKey(target.event_key, withdrawal?.status);
    const isWithdrawal = Boolean(reqId && status);
    const isSupport = target.type === 'support';
    const bonusGrantId = bonusGrantIdFromNotification(target);
    const isBonus = Boolean(bonusGrantId);
    const isDeposit = target.type === 'deposit';
    const isReferral = target.type === 'referral';
    const domain = dispatchDomainTag(target, Boolean(reqId), isBonus, copy);

    const titleText = isSupport
      ? t.new_support_reply_title
      : isBonus
        ? t.bonus_spins_available_title
        : withdrawal && status
          ? withdrawalChatTitle(status, t)
          : translateNotificationTitle(cleanNotificationTitle(target.title), t);

    const lines = isSupport
      ? getSupportChatLines(t)
      : withdrawal && status
        ? withdrawalChatLines(withdrawal, status, t)
        : isBonus
          ? [
              translateNotificationMessage(
                target.title,
                cleanNotificationMessage(target.title, target.message ?? ''),
                t,
                lang,
                getClientTimeZone() ?? profile?.timezone ?? null,
              ),
            ]
          : [
              translateNotificationMessage(
                target.title,
                cleanNotificationMessage(target.title, target.message),
                t,
                lang,
                getClientTimeZone() ?? profile?.timezone ?? null,
              ),
            ];

    return {
      reqId,
      withdrawal,
      status,
      isWithdrawal,
      isSupport,
      bonusGrantId,
      isBonus,
      isDeposit,
      isReferral,
      domain,
      titleText,
      lines,
    };
  };

  const renderDispatchActions = (target: Notification) => {
    const {
      reqId,
      status,
      isWithdrawal,
      isSupport,
      bonusGrantId,
      isBonus,
      isDeposit,
      isReferral,
    } = resolveDispatchPresentation(target);

    if (!isSupport && !(isBonus && bonusGrantId && !claimOutcome) && !isWithdrawal && !isDeposit && !isReferral) {
      return null;
    }

    return (
      <div className="flex flex-wrap gap-2.5">
        {isSupport ? (
          <button
            type="button"
            onClick={() => {
              const msgId = target.support_message_id;
              setDetailNotification(null);
              onOpenSupport(msgId);
            }}
            className="flex-1 min-h-[46px] py-2.5 px-4 rounded-lg btn-xvn-primary font-bold text-xs btn-press flex items-center justify-center gap-2"
          >
            <MessageCircle size={15} />
            <span>{t.open_conversation}</span>
          </button>
        ) : isBonus && bonusGrantId && !claimOutcome ? (
          <button
            type="button"
            onClick={() => void handleClaimBonusSpins(bonusGrantId)}
            disabled={claimingBonus}
            className="flex-1 min-h-[46px] py-2.5 px-4 rounded-lg btn-xvn-primary font-bold text-xs btn-press flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {claimingBonus ? <XevionLoader size="xs" tone="on-accent" /> : <Gift size={15} />}
            <span>{claimingBonus ? t.claiming_bonus : t.claim_bonus_spins}</span>
          </button>
        ) : isWithdrawal ? (
          <>
            <button
              type="button"
              onClick={() => {
                if (!reqId) return;
                setDetailNotification(null);
                onOpenWithdrawal(reqId);
              }}
              className="flex-1 min-h-[46px] py-2.5 px-4 rounded-lg btn-xvn-primary font-bold text-xs btn-press"
            >
              {t.view_withdrawal_details}
            </button>
            {status === 'rejected' && (
              <button
                type="button"
                onClick={() => {
                  setDetailNotification(null);
                  onOpenSupport(null);
                }}
                className="flex-1 min-h-[46px] py-2.5 px-4 rounded-lg btn-xvn-secondary font-semibold text-xs btn-press flex items-center justify-center gap-2"
              >
                <MessageCircle size={15} className="text-xvn-volt" />
                <span>{t.contact_support}</span>
              </button>
            )}
          </>
        ) : isDeposit ? (
          <button
            type="button"
            onClick={() => { setDetailNotification(null); onOpenDeposit(); }}
            className="flex-1 min-h-[46px] py-2.5 px-4 rounded-lg btn-xvn-primary font-bold text-xs btn-press"
          >
            {copy.vault_fund}
          </button>
        ) : isReferral ? (
          <button
            type="button"
            onClick={() => { setDetailNotification(null); onOpenReferrals(); }}
            className="flex-1 min-h-[46px] py-2.5 px-4 rounded-lg btn-xvn-primary font-bold text-xs btn-press"
          >
            {copy.network_title}
          </button>
        ) : null}
      </div>
    );
  };

  const renderDispatchDetailContent = (target: Notification, showDesktopHeaderMeta = true) => {
    const {
      withdrawal,
      status,
      domain,
      titleText,
      lines,
    } = resolveDispatchPresentation(target);

    return (
      <div className="space-y-5">
        {showDesktopHeaderMeta && (
          <div className="flex items-start justify-between gap-3 pb-4 border-b xvn-hairline-border">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center xvn-desk-inset shrink-0">
                <DispatchIcon type={target.type} withdrawalStatus={status} />
              </div>
              <div className="min-w-0">
                <p className={`text-[11px] font-semibold uppercase tracking-[0.08em] ${domain.accent}`}>
                  {domain.code}
                </p>
                <p className="font-mono text-[11px] text-gray-500 mt-0.5">{formatDateTime(target.created_at, lang)}</p>
              </div>
            </div>
            {withdrawal && status && (
              <span className={`font-mono text-xs font-bold shrink-0 ${withdrawalStatusClass(status)}`}>
                {withdrawalStatusLabel(status, t)}
              </span>
            )}
          </div>
        )}

        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-snug mb-3 break-words">
            {titleText}
          </h2>
          <div className="space-y-3">
            {lines.map((line, i) => {
              const copyField = status === 'paid' && i === 1
                ? 'wallet'
                : status === 'paid' && i === 2
                  ? 'transaction'
                  : null;
              const copyValue = copyField === 'wallet'
                ? (withdrawal?.wallet_address ? toUserFriendlyAddress(withdrawal.wallet_address, false) : null)
                : copyField === 'transaction'
                  ? withdrawal?.tx_hash ?? null
                  : null;
              if (line.trim() === '') return <div key={i} className="h-2" />;
              return (
                <div
                  key={i}
                  className={copyField && copyValue ? 'xvn-desk-inset rounded-xl p-3 flex min-w-0 items-center justify-between gap-2.5' : 'min-w-0'}
                >
                  <p className={`min-w-0 flex-1 break-words [overflow-wrap:anywhere] leading-relaxed ${
                    copyField && copyValue ? 'font-mono text-xs text-gray-200' : 'text-sm text-gray-300'
                  }`}>
                    {line}
                  </p>
                  {copyField && copyValue && (
                    <button
                      type="button"
                      onClick={async () => {
                        const copied = await copyText(copyValue);
                        if (!copied) return;
                        haptic('success');
                        setCopiedField(copyField);
                        window.setTimeout(() => setCopiedField(null), 2000);
                      }}
                      className="shrink-0 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg btn-xvn-secondary text-xvn-volt btn-press"
                      aria-label={t.copy}
                    >
                      {copiedField === copyField ? <CheckCircle2 size={14} className="text-emerald-400 xvn-pop-in" /> : <Copy size={14} />}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {claimOutcome === 'already_claimed' && (
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-400 font-semibold text-center xvn-pop-in">
            {t.already_claimed_bonus}
          </div>
        )}
        {claimOutcome === 'expired' && (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-300 font-semibold text-center xvn-pop-in">
            {t.bonus_period_expired}
          </div>
        )}
        {claimError && (
          <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-400 text-center xvn-shake">
            {claimError}
          </div>
        )}
      </div>
    );
  };

  return (
    <PageShell>
      <ScreenHeader
        kicker={copy.cmd_announcements_title}
        title={t.notifications}
        subtitle={t.notifications_desc}
        onBack={onBack}
        rightSlot={
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                disabled={markingAll}
                className="min-h-[44px] px-3 rounded-lg btn-xvn-secondary text-xs font-semibold text-xvn-volt flex items-center gap-1.5 shrink-0 disabled:opacity-50 btn-press"
              >
                {markingAll ? <XevionLoader size="xs" /> : <CheckCheck size={14} className="shrink-0" />}
                <span className="hidden sm:inline">{t.mark_all_read}</span>
                <span className="sm:hidden">{unreadCount}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Category Filter Console */}
      <nav className="flex items-center justify-between gap-3 border-b xvn-hairline-border mb-5" role="tablist">
        <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
          {([
            { id: 'all' as const, label: copy.notif_cat_all, count: notifications.length },
            { id: 'unread' as const, label: copy.notif_cat_unread, count: unreadCount },
            { id: 'tx' as const, label: copy.notif_cat_tx, count: txCount },
            { id: 'updates' as const, label: copy.notif_cat_updates, count: updatesCount },
          ]).map((tab) => {
            const selected = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => { haptic('light'); play('tap'); setFilter(tab.id); }}
                className={`relative min-h-[44px] py-2.5 flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                  selected ? 'text-xvn-volt' : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className={`font-mono text-[11px] tabular-nums ${selected ? 'text-xvn-volt' : 'text-gray-500'}`}>
                  {tab.count}
                </span>
                {selected && (
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-xvn-teal xvn-nav-bar-in" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {loading ? (
        <div className="xvn-desk-panel rounded-xl flex flex-col items-center justify-center gap-3 py-14 text-gray-400">
          <XevionLoader size="md" label={t.loading_dots} />
        </div>
      ) : error ? (
        <div className="xvn-desk-panel rounded-xl py-12 px-4 text-center space-y-3">
          <p className="text-sm text-red-400">{t.notifications_load_error}</p>
          <button
            type="button"
            onClick={() => void loadNotifications(true)}
            className="min-h-[44px] px-4 rounded-lg btn-xvn-secondary text-xs font-semibold text-xvn-volt inline-flex items-center gap-2 btn-press"
          >
            <RefreshCw size={14} />
            <span>{t.try_again}</span>
          </button>
        </div>
      ) : notifications.length === 0 ? (
        <div className="xvn-desk-panel rounded-xl py-14 px-4 text-center">
          <Bell size={26} className="text-gray-500 mx-auto mb-3" />
          <p className="text-sm font-medium text-gray-300">{t.no_notifications}</p>
        </div>
      ) : filteredNotifications.length === 0 ? (
        <div className="xvn-desk-panel rounded-xl py-14 px-4 text-center space-y-3">
          <Inbox size={26} className="text-gray-500 mx-auto" />
          <p className="text-sm text-gray-400">{copy.notif_empty_filtered}</p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="min-h-[40px] px-3.5 rounded-lg btn-xvn-secondary text-xs font-semibold text-xvn-volt"
          >
            {copy.notif_cat_all}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Structured Dispatch Feed */}
          <div className="lg:col-span-5 space-y-2 min-w-0">
            {filteredNotifications.map((notification, idx) => {
              const withdrawalId = withdrawalIdFromNotification(notification);
              const withdrawal = withdrawalId ? withdrawals[withdrawalId] : undefined;
              const isWithdrawal = Boolean(withdrawalId);
              const isSupport = notification.type === 'support';
              const isBonus = Boolean(bonusGrantIdFromNotification(notification));
              const isDeposit = notification.type === 'deposit';
              const isReferral = notification.type === 'referral';
              const isActionable = isWithdrawal || isSupport || isBonus || isDeposit || isReferral;
              const isSelected = selectedDesktopNotification?.id === notification.id;
              const status = isWithdrawal ? withdrawalStatusFromEventKey(notification.event_key, withdrawal?.status) : undefined;
              const statusLabel = status ? withdrawalStatusLabel(status, t) : null;
              const domain = dispatchDomainTag(notification, isWithdrawal, isBonus, copy);
              const staggerClass = `xvn-stagger-${Math.min(8, idx + 1)}`;

              const displayTitle = isWithdrawal && status === 'pending'
                ? t.wd_notif_pending
                : isWithdrawal && status === 'approved'
                ? t.wd_notif_approved
                : isWithdrawal && status === 'paid'
                ? t.wd_notif_paid
                : isWithdrawal && status === 'rejected'
                ? t.wd_notif_declined
                : translateNotificationTitle(cleanNotificationTitle(notification.title), t);

              const displayMessage = isWithdrawal && withdrawal && status
                ? withdrawalChatLines(withdrawal, status, t)[0]
                : translateNotificationMessage(
                    notification.title,
                    cleanNotificationMessage(notification.title, notification.message),
                    t,
                    lang,
                    getClientTimeZone() ?? profile?.timezone ?? null,
                  );

              return (
                <button
                  key={notification.id}
                  type="button"
                  onClick={() => void handleNotificationClick(notification)}
                  className={`notification-item w-full text-left rounded-2xl p-4 border transition-colors xvn-card-interactive xvn-reveal ${staggerClass} ${
                    notification.read_at
                      ? 'notification-item-read bg-[var(--xvn-surface)] border-[var(--xvn-border)]'
                      : 'xvn-desk-panel border-xvn-teal/40'
                  } ${isSelected ? 'lg:border-xvn-teal/70' : ''}`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`notification-icon w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 border ${
                      notification.read_at
                        ? 'bg-[var(--xvn-surface-inset)] border-[var(--xvn-border)]'
                        : 'bg-xvn-teal/12 border-xvn-teal/30'
                    }`}>
                      <DispatchIcon type={notification.type} withdrawalStatus={status} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className={`text-[11px] font-semibold uppercase tracking-[0.08em] truncate ${domain.accent}`}>
                          {domain.code}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {statusLabel && (
                            <span className={`font-mono text-[10px] font-bold ${withdrawalStatusClass(status as WithdrawalRequest['status'])}`}>
                              {statusLabel}
                            </span>
                          )}
                          {!notification.read_at && (
                            <span className="relative flex h-2 w-2 shrink-0" aria-label={copy.notif_unread_label}>
                              {isActive && (
                                <span className="absolute inset-0 rounded-full bg-xvn-teal/60 xvn-energy-ring" />
                              )}
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-xvn-teal" />
                            </span>
                          )}
                        </div>
                      </div>

                      <p className={`notification-title min-w-0 break-words text-sm leading-snug ${
                        notification.read_at ? 'font-semibold text-gray-200' : 'font-bold text-white'
                      }`}>
                        {displayTitle}
                      </p>

                      <p className="notification-message min-w-0 break-words [overflow-wrap:anywhere] text-xs text-gray-400 leading-relaxed mt-1 line-clamp-2">
                        {displayMessage}
                      </p>

                      <div className="flex items-center justify-between gap-3 mt-2.5 pt-2 border-t xvn-hairline-border">
                        <p className="notification-time font-mono text-[10px] text-gray-500">
                          {formatDateTime(notification.created_at, lang)}
                        </p>
                        <span className={`font-mono text-[10px] font-semibold text-xvn-volt whitespace-nowrap ${isActionable ? '' : 'lg:hidden'}`}>
                          {t.view_more} →
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Desktop Briefing Reader */}
          <aside className="hidden lg:block lg:col-span-7 sticky top-6">
            <div className="xvn-desk-panel rounded-2xl p-6 space-y-6">
              {selectedDesktopNotification ? (
                <div key={selectedDesktopNotification.id} className="space-y-6 xvn-reveal">
                  {renderDispatchDetailContent(selectedDesktopNotification, true)}
                  {renderDispatchActions(selectedDesktopNotification)}
                </div>
              ) : (
                <div className="py-14 text-center">
                  <Bell size={28} className="text-gray-500 mx-auto mb-3" />
                  <p className="text-sm text-gray-400">{copy.notif_select_prompt}</p>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Mobile Full-Height Dispatch Reader */}
      {detailNotification && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-[var(--xvn-bg)] lg:hidden screen-enter"
          role="dialog"
          aria-modal="true"
        >
          {/* Sticky Top Reader Bar */}
          <div className="shrink-0 px-4 py-3 border-b xvn-hairline-border bg-[var(--xvn-surface)] flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => { haptic('light'); setDetailNotification(null); }}
              className="group min-h-[44px] px-2.5 -ml-1.5 inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-xvn-volt hover:bg-[var(--xvn-surface-inset)] btn-press"
            >
              <ArrowLeft size={18} className="transition-transform duration-150 group-hover:-translate-x-0.5" />
              <span>{t.back}</span>
            </button>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-gray-500 truncate">
              {copy.cmd_announcements_title}
            </span>
            <button
              type="button"
              onClick={() => { haptic('light'); setDetailNotification(null); }}
              aria-label={t.close}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border xvn-hairline-border text-gray-400 btn-press"
            >
              <X size={17} />
            </button>
          </div>

          {/* Reader Body */}
          <div className="flex-1 overflow-y-auto px-4 py-5">
            <div className="max-w-lg mx-auto xvn-desk-panel rounded-2xl p-5 xvn-sheet-in">
              {renderDispatchDetailContent(detailNotification, true)}
            </div>
          </div>

          {/* Anchored Action Footer */}
          {renderDispatchActions(detailNotification) && (
            <div className="shrink-0 px-4 py-3.5 border-t xvn-hairline-border bg-[var(--xvn-surface)] pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
              <div className="max-w-lg mx-auto">
                {renderDispatchActions(detailNotification)}
              </div>
            </div>
          )}
        </div>
      )}
    </PageShell>
  );
}
