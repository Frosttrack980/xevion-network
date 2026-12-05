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
import { ArrowLeft, Send, ExternalLink, Check, Loader2, MessageSquare, CornerDownRight, AlertCircle } from 'lucide-react';
import { PageShell } from '@/components/PageShell';
import { supabase } from '@/lib/supabase';

type SupportMessageState = SupportMessage;

export function SupportScreen({ onBack, focusMessageId }: { onBack: () => void; focusMessageId?: string }) {
  const { profile } = useProfile();
  const { t, lang } = useLanguage();
  const { play } = useSound();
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
      <div className="flex items-center gap-3 mb-6">
        <button onClick={onBack} className="p-2 rounded-xl glass-card btn-press">
          <ArrowLeft size={20} className="text-aurevix-sky" />
        </button>
        <h1 className="text-2xl font-bold gradient-text">{t.support_title}</h1>
      </div>

      {/* Contact options */}
      <div className="space-y-3 mb-6">
        <button
          onClick={() => {
            const url = getOfficialChannelUrl();
            if (!url) return;
            haptic('light');
            openTelegramLink(url);
          }}
          disabled={!getOfficialChannelUrl()}
          className="w-full glass-card-cyan rounded-2xl p-4 flex items-center gap-3 btn-press disabled:opacity-50"
        >
          <div className="w-12 h-12 rounded-xl bg-aurevix-electric/15 border border-aurevix-electric/25 flex items-center justify-center shrink-0">
            <Send size={22} className="text-aurevix-sky" />
          </div>
          <div className="flex-1 min-w-0 text-left">
            <p className="text-sm font-semibold text-white truncate">{t.official_channel}</p>
            <p className="text-xs text-gray-500 truncate">{getOfficialChannelHandle()}</p>
          </div>
          <ExternalLink size={16} className="text-gray-600 shrink-0" />
        </button>

      </div>

      {/* Send a message */}
      <h2 className="text-sm font-semibold text-gray-300 mb-3">{t.send_a_message}</h2>
      <div className="glass-card rounded-2xl p-4 mb-3">
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder={t.subject_optional}
          className="w-full bg-transparent text-sm text-white outline-none placeholder:text-gray-600 mb-3 border-b border-white/5 pb-2"
        />
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t.describe_issue}
          rows={4}
          className="w-full bg-transparent text-sm text-white outline-none placeholder:text-gray-600 resize-none"
        />
      </div>

      {sent && (
        <p className="text-xs text-emerald-400 text-center mb-2 flex items-center justify-center gap-1">
          <Check size={12} /> {t.message_sent}
        </p>
      )}
      {sendError && (
        <p className="text-xs text-red-400 text-center mb-2 flex items-center justify-center gap-1">
          <AlertCircle size={12} /> {sendError}
        </p>
      )}
      <button
        onClick={handleSend}
        disabled={!message.trim() || sending}
        className="w-full py-3.5 rounded-2xl font-bold text-sm btn-press btn-aurevix-primary disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
        {sending ? t.sending : t.send_message}
      </button>

      {/* Response time info */}
      <div className="glass-card rounded-xl p-4 mt-4">
        <p className="text-xs text-gray-400">
          {t.support_response_time}
        </p>
      </div>

      {/* Conversation History */}
      {history.length > 0 && (
        <div className="mt-6">
          <h2 className="text-sm font-semibold text-gray-300 mb-3 flex items-center gap-2">
            <MessageSquare size={16} className="text-aurevix-sky" />
            {t.your_messages}
          </h2>
          <div className="space-y-2">
            {history.map((msg) => (
              <div
                key={msg.id}
                ref={msg.id === focusMessageId ? focusedMessageRef : undefined}
                className={`glass-card rounded-xl p-4 ${msg.id === focusMessageId ? 'border border-aurevix-electric/50 shadow-aurevix' : ''}`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <p className="text-sm font-medium text-white min-w-0 flex-1 break-words">
                    {msg.subject === 'Support Request' ? t.support_request_default : msg.subject}
                  </p>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded shrink-0 ${
                    msg.status === 'answered' ? 'bg-emerald-500/10 text-emerald-400' :
                    msg.status === 'closed' ? 'bg-gray-500/10 text-gray-400' :
                    'bg-amber-500/10 text-amber-400'
                  }`}>
                    {msg.status === 'answered' ? t.status_answered :
                     msg.status === 'closed' ? t.status_closed :
                     t.status_waiting}
                  </span>
                </div>
                <p className="text-xs text-gray-400 mb-2 break-words [overflow-wrap:anywhere]">{msg.message}</p>
                <p className="text-[10px] text-gray-600">{formatDateTime(msg.created_at, lang)}</p>

                {msg.admin_reply && (
                  <div className="mt-3 pt-3 border-t border-white/5">
                    <div className="flex items-center gap-1.5 mb-1">
                      <CornerDownRight size={12} className="text-aurevix-sky shrink-0" />
                      <span className="text-[10px] font-semibold text-aurevix-sky">{t.support_reply}</span>
                    </div>
                    <p className="text-xs text-gray-300 ml-4 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{msg.admin_reply.replace(/\\n/g, '\n')}</p>
                    <p className="text-[10px] text-gray-600 mt-1 ml-4">
                      {msg.replied_at ? formatDateTime(msg.replied_at, lang) : ''}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowConfirm(false)}>
          <div className="glass-card-cyan rounded-2xl p-5 w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-aurevix-electric/15 flex items-center justify-center">
                <AlertCircle size={20} className="text-aurevix-sky" />
              </div>
              <h3 className="text-base font-bold text-white">{t.confirm_send}</h3>
            </div>
            <p className="text-sm text-gray-400 mb-4">{t.confirm_send_desc}</p>
            {(subject.trim() || message.trim()) && (
              <div className="glass-card rounded-xl p-3 mb-4">
                {subject.trim() && <p className="text-xs text-gray-500 mb-1">{subject.trim()}</p>}
                <p className="text-xs text-gray-300">{message.trim()}</p>
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => setShowConfirm(false)}
                className="flex-1 py-2.5 rounded-xl bg-gray-500/10 border border-gray-500/20 text-gray-400 font-medium text-sm btn-press"
              >
                {t.cancel}
              </button>
              <button
                onClick={handleConfirmSend}
                disabled={sending}
                className="flex-1 py-2.5 rounded-xl btn-aurevix-primary font-semibold text-sm btn-press disabled:opacity-50 flex items-center justify-center gap-2"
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
