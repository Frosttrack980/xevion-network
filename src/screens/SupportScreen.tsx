import { useState, useEffect, useRef } from 'react';
import { useProfile } from '@/hooks/useProfile';
import { useLanguage } from '@/hooks/useLanguage';
import { useSound } from '@/hooks/useSound';
import { fetchSupportMessages, submitSupportMessage } from '@/lib/api';
import type { SupportMessage } from '@/lib/api';
import { haptic, openTelegramLink } from '@/lib/telegram';
import { getOfficialChannelHandle, getOfficialChannelUrl } from '@/lib/config';
import { formatDateTime } from '@/lib/format';
import { translateApiError } from '@/lib/localizeDynamic';
import {
  Send, ExternalLink, Check, Loader2, MessageSquare, AlertCircle, HeadphonesIcon,
} from 'lucide-react';
import { PageShell } from '@/components/PageShell';
import { ScreenHeader } from '@/components/ScreenHeader';
import { getXevionCopy } from '@/lib/xevionCopy';
import { supabase } from '@/lib/supabase';

type SupportMessageState = SupportMessage;

export function SupportScreen({ onBack, focusMessageId }: { onBack: () => void; focusMessageId?: string }) {
  const { profile } = useProfile();
  const { t, lang } = useLanguage();
  const { play } = useSound();
  const copy = getXevionCopy(lang);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [history, setHistory] = useState<SupportMessageState[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const focusedMessageRef = useRef<HTMLDivElement>(null);

  const refreshHistory = async () => {
    if (!profile) return;
    const messages = await fetchSupportMessages(profile.id, profile.tg_id);
    setHistory(messages);
  };

  useEffect(() => {
    if (!profile) return;
    void fetchSupportMessages(profile.id, profile.tg_id).then((messages) => {
      setHistory(messages);
      setLoadingHistory(false);
    });
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    const channel = supabase
      .channel(`support-user-events:${profile.id}`)
      .on('broadcast', { event: 'support:replied' }, () => { void refreshHistory(); })
      .on('broadcast', { event: 'support:deleted' }, (payload) => {
        const deletedIds: string[] = payload?.payload?.support_messages_deleted ?? [];
        if (deletedIds.length > 0) {
          setHistory((current) => current.filter((msg) => !deletedIds.includes(msg.id)));
        } else {
          void refreshHistory();
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile?.id]);

  useEffect(() => {
    if (!loadingHistory && focusMessageId) {
      focusedMessageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [loadingHistory, focusMessageId]);

  const handleSend = async () => {
    if (!profile || !message.trim()) return;
    setShowConfirm(true);
  };

  const handleConfirmSend = async () => {
    if (!profile || !message.trim()) return;
    setSending(true);
    setSendError(null);
    haptic('light');

    const { error } = await submitSupportMessage(
      profile.id,
      profile.tg_id,
      subject.trim() || t.support_request_default,
      message.trim(),
    );

    setSending(false);

    if (error) {
      haptic('error');
      play('error');
      setSendError(translateApiError(error, t));
      return;
    }

    haptic('success');
    play('success');
    setSent(true);
    setSubject('');
    setMessage('');
    setShowConfirm(false);
    setTimeout(() => setSent(false), 3000);

    const refreshed = await fetchSupportMessages(profile.id, profile.tg_id);
    setHistory(refreshed);
  };

  return (
    <PageShell>
      <ScreenHeader
        kicker={copy.cmd_announcements_title}
        title={t.support_title}
        subtitle={t.support_response_time}
        onBack={onBack}
      />

      {/* Desktop 2-Column Workspace: Timeline + Composer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Right on desktop / Top on mobile: Composer + Channel */}
        <aside className="lg:col-span-5 lg:order-2 space-y-5">
          <button
            type="button"
            onClick={() => {
              const url = getOfficialChannelUrl();
              if (!url) return;
              haptic('light');
              openTelegramLink(url);
            }}
            disabled={!getOfficialChannelUrl()}
            className="w-full p-3.5 rounded-2xl border xvn-hairline-border flex items-center gap-3 btn-press hover:bg-aurevix-electric/[0.04] disabled:opacity-50"
          >
            <div className="w-10 h-10 rounded-xl bg-aurevix-electric/15 border border-aurevix-electric/25 flex items-center justify-center shrink-0">
              <Send size={18} className="text-aurevix-sky" />
            </div>
            <div className="flex-1 min-w-0 text-left">
              <p className="text-sm font-semibold text-white truncate">{t.official_channel}</p>
              <p className="text-xs text-gray-500 truncate">{getOfficialChannelHandle()}</p>
            </div>
            <ExternalLink size={16} className="text-gray-500 shrink-0" />
          </button>

          <div className="rounded-3xl border xvn-hairline-border xvn-stage-spotlight p-5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-aurevix-sky mb-3">{t.send_a_message}</h2>
            <div className="space-y-3 mb-4">
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t.subject_optional}
                className="w-full min-h-[44px] rounded-xl border xvn-hairline-border bg-navy-200/40 px-3.5 text-sm text-white outline-none focus:border-aurevix-electric/60"
              />
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={t.describe_issue}
                rows={4}
                className="w-full rounded-xl border xvn-hairline-border bg-navy-200/40 p-3.5 text-sm text-white outline-none resize-none focus:border-aurevix-electric/60"
              />
            </div>

            {sent && (
              <p className="text-xs text-emerald-400 text-center mb-3 flex items-center justify-center gap-1">
                <Check size={13} /> {t.message_sent}
              </p>
            )}
            {sendError && (
              <p className="text-xs text-red-400 text-center mb-3 flex items-center justify-center gap-1">
                <AlertCircle size={13} /> {sendError}
              </p>
            )}
            <button
              type="button"
              onClick={handleSend}
              disabled={!message.trim() || sending}
              className="w-full min-h-[48px] py-3 rounded-2xl font-bold text-sm btn-press btn-aurevix-primary disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              <span>{sending ? t.sending : t.send_message}</span>
            </button>
          </div>
        </aside>

        {/* Left on desktop / Bottom on mobile: Conversation Timeline */}
        <section className="lg:col-span-7 lg:order-1 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-gray-400 flex items-center gap-2">
              <MessageSquare size={14} className="text-aurevix-sky" />
              <span>{copy.support_timeline_title}</span>
            </h2>
            {history.length > 0 && (
              <span className="text-[11px] font-mono text-gray-500 tabular-nums">{history.length}</span>
            )}
          </div>

          {loadingHistory ? (
            <div className="py-12 rounded-3xl border xvn-hairline-border flex flex-col items-center justify-center gap-2 text-aurevix-sky">
              <Loader2 size={22} className="animate-spin" />
              <p className="text-xs text-gray-400">{t.loading_dots}</p>
            </div>
          ) : history.length === 0 ? (
            <div className="py-12 px-5 rounded-3xl border xvn-hairline-border text-center xvn-stage-spotlight">
              <HeadphonesIcon size={28} className="text-aurevix-sky mx-auto mb-3 opacity-80" />
              <p className="text-sm font-semibold text-white mb-1">{copy.support_empty_title}</p>
              <p className="text-xs text-gray-400 max-w-xs mx-auto leading-relaxed">{copy.support_empty_desc}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {history.map((msg) => (
                <div
                  key={msg.id}
                  ref={msg.id === focusMessageId ? focusedMessageRef : undefined}
                  className={`rounded-3xl border p-4 sm:p-5 space-y-3 transition-colors ${
                    msg.id === focusMessageId
                      ? 'border-aurevix-electric/60 bg-aurevix-electric/[0.06]'
                      : 'xvn-hairline-border bg-navy-200/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-aurevix-sky block mb-0.5">
                        {copy.support_you_label}
                      </span>
                      <p className="text-sm font-bold text-white break-words">
                        {msg.subject === 'Support Request' ? t.support_request_default : msg.subject}
                      </p>
                    </div>
                    <span className={`text-[11px] font-semibold shrink-0 ${
                      msg.status === 'answered' ? 'text-emerald-400' :
                      msg.status === 'closed' ? 'text-gray-400' :
                      'text-amber-400'
                    }`}>
                      {msg.status === 'answered' ? t.status_answered :
                       msg.status === 'closed' ? t.status_closed :
                       t.status_waiting}
                    </span>
                  </div>

                  {/* Operator Bubble */}
                  <div className="rounded-2xl border xvn-hairline-border bg-navy-300/60 p-3.5">
                    <p className="text-xs sm:text-sm text-gray-200 break-words [overflow-wrap:anywhere] leading-relaxed">
                      {msg.message}
                    </p>
                    <p className="text-[10px] text-gray-500 mt-2">{formatDateTime(msg.created_at, lang)}</p>
                  </div>

                  {/* Official Support Reply Bubble */}
                  {msg.admin_reply && (
                    <div className="rounded-2xl border border-aurevix-electric/35 bg-aurevix-electric/10 p-3.5 ml-3 sm:ml-6">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-[11px] font-bold text-aurevix-sky">{t.support_reply}</span>
                        {msg.replied_at && (
                          <span className="text-[10px] text-gray-400">{formatDateTime(msg.replied_at, lang)}</span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm text-white whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed">
                        {msg.admin_reply.replace(/\\n/g, '\n')}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowConfirm(false)}>
          <div className="glass-card-cyan rounded-2xl p-5 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-aurevix-electric/15 flex items-center justify-center">
                <AlertCircle size={20} className="text-aurevix-sky" />
              </div>
              <h3 className="text-base font-bold text-white">{t.confirm_send}</h3>
            </div>
            <p className="text-sm text-gray-400 mb-4">{t.confirm_send_desc}</p>
            {(subject.trim() || message.trim()) && (
              <div className="border-y xvn-hairline-border py-3 mb-4">
                {subject.trim() && <p className="text-xs text-gray-500 mb-1">{subject.trim()}</p>}
                <p className="text-xs text-gray-300 break-words">{message.trim()}</p>
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-gray-500/10 border border-gray-500/20 text-gray-400 font-medium text-sm btn-press"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmSend}
                disabled={sending}
                className="flex-1 min-h-[44px] py-2.5 rounded-xl btn-aurevix-primary font-semibold text-sm btn-press disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {sending ? t.sending : t.confirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
