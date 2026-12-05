import { useEffect, useState } from 'react';
import {
  ArrowLeft, Bell, Check, CheckCheck, CheckCircle2,
  Copy, Gift, Loader2, MessageCircle, Sparkles, TrendingUp, Users, X,
} from 'lucide-react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { PageShell } from '@/components/PageShell';
import {
  fetchNotifications, markNotificationRead, markAllNotificationsRead,
  fetchWithdrawalRequests, claimBonusSpinGrant,
} from '@/lib/api';
import { promiseWithTimeout } from '@/lib/requestCache';
import { supabase, type Notification, type WithdrawalRequest } from '@/lib/supabase';
import { formatBalance, formatDateTime, getClientTimeZone, toUserFriendlyAddress } from '@/lib/format';
import { copyText } from '@/lib/clipboard';
import { haptic } from '@/lib/telegram';
import type { Translations } from '@/lib/i18n';
import {
  translateApiError,
  translateNotificationMessage,
  translateNotificationTitle,
} from '@/lib/localizeDynamic';

function withdrawalStatusClass(status: WithdrawalRequest['status']): string {
  switch (status) {
    case 'pending': return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
    case 'approved': return 'bg-aurevix-electric/10 text-aurevix-sky border-aurevix-electric/25';
    case 'paid': return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
    case 'rejected': return 'bg-red-500/10 text-red-400 border-red-500/20';
    default: return 'bg-gray-500/10 text-gray-400 border-gray-500/20';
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
  return title.replace(/^📥\s*/, '').replace(/\bMintrix\b/gi, 'AUREVIX').replace(/\bMNX\b/g, 'AVX');
}

function cleanNotificationMessage(title: string, message: string): string {
  const normalized = message.replace(/\bMintrix\b/gi, 'AUREVIX').replace(/\bMNX\b/g, 'AVX');
  if (cleanNotificationTitle(title) !== 'Mining Plan Activated') {
    return normalized;
  }
  const match = normalized.match(
    /^Your\s+(?:["'“”‘’]([^"'“”‘’]+)["'“”‘’]|(.+?))\s+mining plan is active(?:\.\s*Your TON payment was verified successfully)?\s+and mining has started\.?$/i,
  );
  if (match) {
    const planName = (match[1] ?? match[2] ?? '').trim();
    if (planName) {
      return `Your ${planName} mining plan is active and mining has started.`;
    }
  }
  return normalized;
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

function NotificationIcon({ type, withdrawalStatus }: { type: string; withdrawalStatus?: string }) {
  if (type === 'withdrawal') {
    switch (withdrawalStatus) {
      case 'paid': return <CheckCircle2 size={18} className="text-emerald-400" />;
      case 'rejected': return <X size={18} className="text-red-400" />;
      case 'approved': return <Check size={18} className="text-aurevix-sky" />;
      case 'pending': return <Bell size={18} className="text-amber-400" />;
      default: return <Bell size={18} className="text-aurevix-sky" />;
    }
  }
  if (type === 'support') return <MessageCircle size={18} className="text-aurevix-sky" />;
  if (type === 'bonus_spin') return <Gift size={18} className="text-amber-400" />;
  if (type === 'deposit') return <TrendingUp size={18} className="text-emerald-400" />;
  if (type === 'referral') return <Users size={18} className="text-aurevix-electric" />;
  return <Bell size={18} className="text-aurevix-sky" />;
}

export function NotificationsScreen({ onBack, onOpenSupport, onOpenWithdrawal, onOpenSpin, onOpenDeposit, onOpenReferrals, isActive = true }: { onBack: () => void; onOpenSupport: (messageId: string | null) => void; onOpenWithdrawal: (requestId: string) => void; onOpenSpin: () => void; onOpenDeposit: () => void; onOpenReferrals: () => void; isActive?: boolean }) {
  const { profile } = useProfile();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [withdrawals, setWithdrawals] = useState<Record<string, WithdrawalRequest>>({});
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

  const handleRead = async (notification: Notification) => {
    if (notification.read_at || !profile) return;
    haptic('light');
    const result = await markNotificationRead(notification.id);
    if (!result.error) {
      setNotifications((current) => current.map((item) => item.id === notification.id
        ? { ...item, read_at: new Date().toISOString() }
        : item));
      window.dispatchEvent(new CustomEvent('aurevix:notifications-changed', {
        detail: { unreadCount: Math.max(0, unreadCount - 1) },
      }));
    }
  };

  const handleNotificationClick = async (notification: Notification) => {
    if (!notification.read_at) await handleRead(notification);
    if (bonusGrantIdFromNotification(notification)) {
      onOpenSpin();
    } else if (notification.type === 'support' || withdrawalIdFromNotification(notification)) {
      setCopiedField(null);
      setClaimError(null);
      setClaimOutcome(null);
      setDetailNotification(notification);
    } else if (notification.type === 'deposit') {
      onOpenDeposit();
    } else if (notification.type === 'referral') {
      onOpenReferrals();
    }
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
      setNotifications((current) => current.map((notification) => ({
        ...notification,
        read_at: notification.read_at ?? new Date().toISOString(),
      })));
      window.dispatchEvent(new CustomEvent('aurevix:notifications-changed', {
        detail: { unreadCount: 0 },
      }));
      play('notification');
    }
  };

  const detailWithdrawal = detailNotification
    ? (() => {
        const requestId = withdrawalIdFromNotification(detailNotification);
        return requestId ? withdrawals[requestId] : undefined;
      })()
    : undefined;
  const detailStatus = detailNotification
    ? withdrawalStatusFromEventKey(detailNotification.event_key, detailWithdrawal?.status)
    : undefined;
  const detailIsWithdrawal = Boolean(detailNotification && withdrawalIdFromNotification(detailNotification) && detailStatus);
  const detailIsSupport = detailNotification?.type === 'support';
  const detailBonusGrantId = detailNotification ? bonusGrantIdFromNotification(detailNotification) : null;
  const detailIsBonus = Boolean(detailBonusGrantId);

  return (
    <PageShell>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button onClick={onBack} className="p-2 rounded-xl glass-card btn-press shrink-0">
            <ArrowLeft size={20} className="text-aurevix-sky" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold gradient-text break-words">{t.notifications}</h1>
            <p className="text-xs text-gray-500 mt-1 break-words">{t.notifications_desc}</p>
          </div>
        </div>
        {unreadCount > 0 && (
          <button
            onClick={() => void handleMarkAllRead()}
            disabled={markingAll}
            className="text-xs font-semibold text-aurevix-sky hover:text-aurevix-electric flex items-center gap-1 shrink-0 text-right disabled:opacity-50"
          >
            {markingAll ? <Loader2 size={13} className="animate-spin shrink-0" /> : <CheckCheck size={13} className="shrink-0" />}
            <span>{t.mark_all_read}</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-12 text-aurevix-sky"><Loader2 size={24} className="animate-spin" /></div>
      ) : error ? (
        <div className="glass-card rounded-2xl p-6 text-center">
          <p className="text-sm text-red-400 mb-3">{t.notifications_load_error}</p>
          <button onClick={() => void loadNotifications(true)} className="text-xs font-semibold text-aurevix-sky">{t.try_again}</button>
        </div>
      ) : notifications.length === 0 ? (
        <div className="glass-card rounded-2xl p-8 text-center">
          <Bell size={28} className="text-gray-600 mx-auto mb-3" />
          <p className="text-sm text-gray-400">{t.no_notifications}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((notification) => {
            const withdrawalId = withdrawalIdFromNotification(notification);
            const withdrawal = withdrawalId ? withdrawals[withdrawalId] : undefined;
            const isWithdrawal = Boolean(withdrawalId);
            const isSupport = notification.type === 'support';
            const isBonus = Boolean(bonusGrantIdFromNotification(notification));
            const isDeposit = notification.type === 'deposit';
            const isReferral = notification.type === 'referral';
            const isClickable = isWithdrawal || isSupport || isBonus || isDeposit || isReferral;
            const status = isWithdrawal ? withdrawalStatusFromEventKey(notification.event_key, withdrawal?.status) : undefined;
            const statusLabel = status ? withdrawalStatusLabel(status, t) : null;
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
                onClick={() => void handleNotificationClick(notification)}
                className={`notification-item w-full text-left rounded-2xl p-4 border transition-all btn-press ${
                  notification.read_at
                    ? 'notification-item-read border-white/5'
                    : 'glass-card-cyan border-aurevix-electric/35 shadow-aurevix'
                }`}
              >
                <div className="flex gap-3">
                  <div className={`notification-icon w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${notification.read_at ? 'bg-gray-500/10' : isWithdrawal ? 'bg-white/5' : 'bg-aurevix-electric/10'}`}>
                    <NotificationIcon type={notification.type} withdrawalStatus={status} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className={`notification-title min-w-0 break-words text-sm font-bold ${notification.read_at ? 'text-gray-300' : 'text-white'}`}>{displayTitle}</p>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {statusLabel && <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${withdrawalStatusClass(status as WithdrawalRequest['status'])}`}>{statusLabel}</span>}
                        {!notification.read_at && <span className="w-2 h-2 rounded-full bg-aurevix-electric" />}
                      </div>
                    </div>
                    <p className="notification-message min-w-0 break-words [overflow-wrap:anywhere] text-xs text-gray-400 leading-relaxed mt-1">{displayMessage}</p>
                    <div className="flex items-center justify-between gap-3 mt-3">
                      <p className="notification-time text-[10px] text-gray-600">{formatDateTime(notification.created_at, lang)}</p>
                      {isClickable && (
                        <span className="text-[10px] font-semibold text-gray-500 whitespace-nowrap">{t.view_more} &gt;</span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {detailNotification && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm animate-bounce-in"
          onClick={() => { haptic('light'); setDetailNotification(null); }}
        >
          <div
            className="w-full max-w-md min-w-0 glass-card-cyan rounded-t-3xl sm:rounded-3xl p-5 max-h-[85vh] overflow-x-hidden overflow-y-auto border border-aurevix-silver/20"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${detailIsSupport ? 'bg-aurevix-electric/10 border border-aurevix-electric/25' : detailWithdrawal && detailStatus ? `border ${withdrawalStatusClass(detailStatus)}` : 'bg-aurevix-electric/10 border border-aurevix-electric/25'}`}>
                  <NotificationIcon
                    type={detailNotification.type}
                    withdrawalStatus={detailStatus}
                  />
                </div>
                {detailWithdrawal && detailStatus && (
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${withdrawalStatusClass(detailStatus)}`}>
                    {withdrawalStatusLabel(detailStatus, t)}
                  </span>
                )}
              </div>
              <button
                onClick={() => { haptic('light'); setDetailNotification(null); }}
                className="p-1.5 rounded-lg glass-card btn-press"
              >
                <X size={18} className="text-gray-400" />
              </button>
            </div>

            <div className="glass-card rounded-2xl p-4">
              <h3 className="text-sm font-bold text-white mb-3">
                {detailIsSupport
                  ? t.new_support_reply_title
                  : detailIsBonus
                    ? t.bonus_spins_available_title
                    : detailWithdrawal && detailStatus
                      ? withdrawalChatTitle(detailStatus, t)
                      : translateNotificationTitle(cleanNotificationTitle(detailNotification.title), t)}
              </h3>
              <div className="space-y-2">
                {(detailIsSupport
                  ? getSupportChatLines(t)
                  : detailWithdrawal && detailStatus
                    ? withdrawalChatLines(detailWithdrawal, detailStatus, t)
                    : detailIsBonus
                      ? [
                          translateNotificationMessage(
                            detailNotification.title,
                            (detailNotification?.message ?? '').replace(/\bMintrix\b/gi, 'AUREVIX').replace(/\bMNX\b/g, 'AVX'),
                            t,
                            lang,
                            getClientTimeZone() ?? profile?.timezone ?? null,
                          ),
                        ]
                      : [
                          translateNotificationMessage(
                            detailNotification.title,
                            cleanNotificationMessage(detailNotification.title, detailNotification.message),
                            t,
                            lang,
                            getClientTimeZone() ?? profile?.timezone ?? null,
                          ),
                        ]
                ).map((line, i) => {
                  const copyField = detailStatus === 'paid' && i === 1
                    ? 'wallet'
                    : detailStatus === 'paid' && i === 2
                      ? 'transaction'
                      : null;
                  const copyValue = copyField === 'wallet'
                    ? (detailWithdrawal?.wallet_address ? toUserFriendlyAddress(detailWithdrawal.wallet_address, false) : null)
                    : copyField === 'transaction'
                      ? detailWithdrawal?.tx_hash ?? null
                      : null;
                  return (
                    <div key={i} className="flex min-w-0 items-start gap-2">
                      <p className={`min-w-0 flex-1 break-words [overflow-wrap:anywhere] text-xs leading-relaxed ${line.trim() === '' ? 'h-3' : 'text-gray-300'}`}>
                        {line.trim() === '' ? '' : line}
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
                          className="shrink-0 p-1 text-aurevix-sky btn-press"
                          aria-label={t.copy}
                        >
                          {copiedField === copyField ? <CheckCircle2 size={14} /> : <Copy size={14} />}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 mt-4">
              <p className="text-[10px] text-gray-600">{formatDateTime(detailNotification.created_at, lang)}</p>
            </div>

            {claimOutcome === 'already_claimed' && (
              <p className="text-sm text-emerald-400 mt-3 text-center font-semibold">{t.already_claimed_bonus}</p>
            )}
            {claimOutcome === 'expired' && (
              <p className="text-sm text-amber-300 mt-3 text-center font-semibold">{t.bonus_period_expired}</p>
            )}
            {claimError && (
              <p className="text-xs text-red-400 mt-2 text-center">{claimError}</p>
            )}

            <div className="flex flex-wrap gap-2 mt-4">
              {detailIsSupport ? (
                <button
                  onClick={() => {
                    const msgId = detailNotification.support_message_id;
                    setDetailNotification(null);
                    onOpenSupport(msgId);
                  }}
                  className="flex-1 py-2.5 rounded-xl btn-aurevix-primary font-bold text-xs btn-press flex items-center justify-center gap-1.5"
                >
                  <MessageCircle size={14} /> {t.open_conversation}
                </button>
              ) : detailIsBonus && detailBonusGrantId && !claimOutcome ? (
                <button
                  onClick={() => void handleClaimBonusSpins(detailBonusGrantId)}
                  disabled={claimingBonus}
                  className="flex-1 py-2.5 rounded-xl btn-aurevix-primary font-bold text-xs btn-press flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {claimingBonus ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  {claimingBonus ? t.claiming_bonus : t.claim_bonus_spins}
                </button>
              ) : detailIsWithdrawal && (
                <>
                  <button
                    onClick={() => {
                      const reqId = withdrawalIdFromNotification(detailNotification);
                      if (!reqId) return;
                      setDetailNotification(null);
                      onOpenWithdrawal(reqId);
                    }}
                    className="flex-1 py-2.5 rounded-xl btn-aurevix-primary font-bold text-xs btn-press"
                  >
                    {t.view_withdrawal_details}
                  </button>
                  {detailStatus === 'rejected' && (
                    <button
                      onClick={() => {
                        setDetailNotification(null);
                        onOpenSupport(null);
                      }}
                      className="flex-1 py-2.5 rounded-xl glass-card text-aurevix-sky font-semibold text-xs btn-press flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle size={14} /> {t.contact_support}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
