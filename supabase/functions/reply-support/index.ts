import { type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  corsPreflightResponse,
  createJsonResponder,
  fetchWithTimeout,
  getEnv,
  getMiniAppButtonUrl,
  getServiceSupabaseClient,
  isAdminAuthorized,
  isUuid,
} from '../_shared/config.ts';

/*
 * AUREVIX Support Reply Edge Function
 *
 * GET    /reply-support            — list support messages (optional ?status=open)
 * POST   /reply-support            — reply to a specific user via Telegram Bot API
 * PATCH  /reply-support            — edit reply text or update status
 * DELETE /reply-support            — mark a reply deleted and remove linked notifications
 *
 * Security:
 * - Protected by ADMIN_SECRET env var (same as process-withdrawal).
 * - Uses SUPABASE_SERVICE_ROLE_KEY to bypass RLS for admin reads/writes.
 * - Sends the reply ONLY to the specific user's Telegram chat_id (tg_id),
 *   so messages never go to other users.
 */

const ALLOWED_SUPPORT_STATUS_FILTERS = new Set(['all', 'open', 'answered', 'closed', 'deleted']);

function supportReplyTelegramText(): string {
  return [
    "💬 <b>New Support Reply</b>",
    "",
    "👋 The AUREVIX Support Team has replied to your message.",
    "",
    "📩 Open AUREVIX Support to read the response and continue your conversation with our team whenever you're ready.",
    "",
    "✨ Thank you for being part of AUREVIX!",
  ].join("\n");
}

function supportReplyInlineKeyboard() {
  const supportUrl = getMiniAppButtonUrl('#support');
  if (!supportUrl) return undefined;
  return {
    inline_keyboard: [[
      { text: 'Open Support', web_app: { url: supportUrl } },
    ]],
  };
}

async function broadcastSupportEvent(
  supabase: SupabaseClient,
  profileId: string,
  event: 'support:deleted' | 'support:replied' | 'notifications:changed',
  payload: Record<string, unknown>,
): Promise<void> {
  const channelNames = [
    `support-user-events:${profileId}`,
    `notifications-user-events:${profileId}`,
    `dashboard-user-events:${profileId}`,
  ];
  await Promise.all(channelNames.map(async (channelName) => {
    try {
      const channel = supabase.channel(channelName, { broadcast: { self: false } });
      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => { if (!settled) { settled = true; resolve(); } };
        channel.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel.send({ type: 'broadcast', event, payload });
            done();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            done();
          }
        });
        setTimeout(done, 3000);
      });
      channel.unsubscribe();
    } catch (err) {
      console.error(`broadcastSupportEvent failed on ${channelName}:`, err);
    }
  }));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return corsPreflightResponse(req, 'GET, POST, PATCH, PUT, DELETE, OPTIONS', 'X-Admin-Secret');
  }
  const jsonResponse = createJsonResponder(req, 'GET, POST, PATCH, PUT, DELETE, OPTIONS', 'X-Admin-Secret');

  try {
    if (!getEnv('ADMIN_SECRET')) {
      return jsonResponse({ error: 'Admin secret not configured. Set ADMIN_SECRET env var.' }, 500);
    }
    if (!isAdminAuthorized(req)) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) {
      return jsonResponse({ error: 'Server misconfiguration' }, 500);
    }
    const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);

    const url = new URL(req.url);

    // GET — list support messages
    if (req.method === 'GET') {
      const status = url.searchParams.get('status') || 'all';
      if (!ALLOWED_SUPPORT_STATUS_FILTERS.has(status)) {
        return jsonResponse({ error: 'Invalid status filter' }, 400);
      }
      let query = supabase
        .from('support_messages')
        .select('*, profile:profiles!profile_id(id, username, first_name, tg_id, photo_url)')
        .order('created_at', { ascending: false })
        .limit(200);

      if (status !== 'all') {
        query = query.eq('status', status);
      }

      const { data, error } = await query;
      if (error) {
        console.error('support_messages read failed:', error);
        return jsonResponse({ error: 'Could not load support messages' }, 500);
      }

      return jsonResponse({ messages: data });
    }

    // POST — reply to a user via Telegram Bot API
    if (req.method === 'POST') {
      const body = await req.json().catch(() => null) as { messageId?: unknown; replyText?: unknown } | null;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return jsonResponse({ error: 'Invalid request body' }, 400);
      }
      const { messageId, replyText } = body;
      const normalizedReplyText = typeof replyText === 'string'
        ? replyText.replace(/\\n/g, '\n').trim()
        : '';

      if (!isUuid(messageId) || !normalizedReplyText) {
        return jsonResponse({ error: 'Valid messageId and replyText required' }, 400);
      }

      // Fetch the message to get the user's tg_id
      const { data: message, error: fetchError } = await supabase
        .from('support_messages')
        .select('id, tg_id, profile_id, status, subject, message, telegram_message_id')
        .eq('id', messageId)
        .maybeSingle();

      if (fetchError || !message) {
        return jsonResponse({ error: 'Support message not found' }, 404);
      }

      const nowIso = new Date().toISOString();
      let telegramSent = false;
      let telegramWarning: string | null = null;
      let telegramMessageId: number | null = null;

      // Save the reply first so the in-app state is consistent before any Telegram
      // delivery. If the save fails we must not notify the user.
      const { error: updateError } = await supabase
        .from('support_messages')
        .update({
          admin_reply: normalizedReplyText,
          replied_at: nowIso,
          status: 'answered',
        })
        .eq('id', messageId);

      if (updateError) {
        return jsonResponse({ error: 'Reply could not be saved' }, 500);
      }

      const replyMarkup = supportReplyInlineKeyboard();
      const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      if (botToken) {
        const sendTelegramMessage = async (method: 'sendMessage' | 'editMessageText') => {
          const tgResponse = await fetchWithTimeout(`https://api.telegram.org/bot${botToken}/${method}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(method === 'editMessageText' && message.telegram_message_id
                ? { chat_id: message.tg_id, message_id: message.telegram_message_id }
                : { chat_id: message.tg_id }),
              text: supportReplyTelegramText(),
              parse_mode: 'HTML',
              ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
            }),
          }, 8000);
          return await tgResponse.json().catch(() => null) as {
            ok?: boolean;
            description?: string;
            result?: { message_id?: unknown };
          } | null;
        };

        try {
          if (message.telegram_message_id) {
            const editData = await sendTelegramMessage('editMessageText');
            const editDescription = typeof editData?.description === 'string' ? editData.description.toLowerCase() : '';
            const messageWasUnchanged = editDescription.includes('message is not modified');
            const canFallbackToSend = !editData?.ok && !messageWasUnchanged && (
              editDescription.includes('message to edit not found') ||
              editDescription.includes('message_id_invalid') ||
              editDescription.includes("message can't be edited") ||
              editDescription.includes('message is too old')
            );

            if (editData?.ok || messageWasUnchanged) {
              telegramSent = true;
              telegramMessageId = typeof editData?.result?.message_id === 'number'
                ? editData.result.message_id
                : message.telegram_message_id;
            } else if (canFallbackToSend) {
              const sendData = await sendTelegramMessage('sendMessage');
              if (sendData?.ok) {
                telegramSent = true;
                telegramMessageId = typeof sendData.result?.message_id === 'number' ? sendData.result.message_id : null;
              } else {
                telegramWarning = `Telegram send failed: ${sendData?.description || 'Unknown error'}. Reply saved in-app only.`;
              }
            } else {
              telegramWarning = `Telegram send failed: ${editData?.description || 'Unknown error'}. Reply saved in-app only.`;
            }
          } else {
            const sendData = await sendTelegramMessage('sendMessage');
            if (sendData?.ok) {
              telegramSent = true;
              telegramMessageId = typeof sendData.result?.message_id === 'number' ? sendData.result.message_id : null;
            } else {
              telegramWarning = `Telegram send failed: ${sendData?.description || 'Unknown error'}. Reply saved in-app only.`;
            }
          }
        } catch (tgErr) {
          telegramWarning = `Telegram send failed: ${tgErr instanceof Error ? tgErr.message : 'Request timed out'}. Reply saved in-app only.`;
        }
      } else {
        telegramWarning = 'TELEGRAM_BOT_TOKEN not set. Reply saved in-app only.';
      }

      // Stamp the telegram_message_id back onto the support row now that the send succeeded.
      if (telegramMessageId !== null && telegramMessageId !== message.telegram_message_id) {
        await supabase
          .from('support_messages')
          .update({ telegram_message_id: telegramMessageId })
          .eq('id', messageId);
      }

      // Create or upgrade the in-app notification without relying on conflict inference for the partial event_key index.
      const notificationPayload = {
        profile_id: message.profile_id,
        title: 'New Support Reply',
        message: 'The AUREVIX Support Team has replied to your message.',
        type: 'support',
        delivery_channel: 'bot',
        support_message_id: message.id,
        event_key: `support:${message.id}:reply`,
      };
      const { data: existingNotification, error: notificationLookupError } = await supabase
        .from('notifications')
        .select('id')
        .eq('event_key', notificationPayload.event_key)
        .maybeSingle();
      let notificationError = notificationLookupError;
      if (!notificationError && existingNotification) {
        const { error } = await supabase
          .from('notifications')
          .update(notificationPayload)
          .eq('id', existingNotification.id);
        notificationError = error;
      } else if (!notificationError) {
        const { error } = await supabase.from('notifications').insert(notificationPayload);
        notificationError = error;
      }

      const warnings: string[] = [];
      if (telegramWarning) warnings.push(telegramWarning);
      if (notificationError) warnings.push('In-app notification could not be created.');

      await broadcastSupportEvent(supabase, message.profile_id, 'support:replied', {
        support_message_id: message.id,
      });
      await broadcastSupportEvent(supabase, message.profile_id, 'notifications:changed', {});

      const responseBody: Record<string, unknown> = { success: true };
      if (telegramSent) {
        responseBody.message = 'Reply sent via Telegram and saved in-app.';
      } else {
        responseBody.message = 'Reply saved in-app.';
      }
      if (warnings.length > 0) responseBody.warning = warnings.join(' ');

      return jsonResponse(responseBody);
    }

    // PATCH — edit reply text or update status
    if (req.method === 'PATCH') {
      const body = await req.json().catch(() => null) as {
        messageId?: unknown;
        status?: unknown;
        action?: unknown;
        replyText?: unknown;
      } | null;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return jsonResponse({ error: 'Invalid request body' }, 400);
      }
      const { messageId, status, action } = body;
      if (!isUuid(messageId)) return jsonResponse({ error: 'Valid messageId required' }, 400);

      if (action === 'edit_reply') {
        const normalizedReplyText = typeof body.replyText === 'string'
          ? body.replyText.replace(/\\n/g, '\n').trim()
          : '';
        if (!normalizedReplyText) return jsonResponse({ error: 'Reply text required' }, 400);

        const { data: message, error: fetchError } = await supabase
          .from('support_messages')
          .select('telegram_message_id, tg_id, profile_id')
          .eq('id', messageId)
          .maybeSingle();
        if (fetchError || !message) return jsonResponse({ error: 'Support message not found' }, 404);

        let telegramWarning: string | null = null;
        const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
        const replyMarkup = supportReplyInlineKeyboard();
        if (botToken && message.telegram_message_id) {
          try {
            const tgResponse = await fetchWithTimeout(`https://api.telegram.org/bot${botToken}/editMessageText`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: message.tg_id,
                message_id: message.telegram_message_id,
                text: supportReplyTelegramText(),
                parse_mode: 'HTML',
                ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
              }),
            }, 8000);
            const tgData = await tgResponse.json().catch(() => null);
            const telegramDescription = typeof tgData?.description === 'string' ? tgData.description : '';
            const messageWasUnchanged = telegramDescription.toLowerCase().includes('message is not modified');
            if (!tgData?.ok && !messageWasUnchanged) {
              telegramWarning = 'The in-app reply was updated, but Telegram could not update the older message.';
            }
          } catch {
            telegramWarning = 'The in-app reply was updated, but Telegram could not update the older message.';
          }
        } else if (!message.telegram_message_id) {
          telegramWarning = 'This older reply has no Telegram message link, so only the in-app copy was edited.';
        }

        const { error } = await supabase.from('support_messages').update({ admin_reply: normalizedReplyText, replied_at: new Date().toISOString(), status: 'answered' }).eq('id', messageId);
        if (error) return jsonResponse({ error: 'Reply could not be edited' }, 500);
        await broadcastSupportEvent(supabase, message.profile_id, 'support:replied', {
          support_message_id: messageId,
        });
        return jsonResponse({ success: true, warning: telegramWarning });
      }

      if (typeof status !== 'string' || !['open', 'answered', 'closed'].includes(status)) return jsonResponse({ error: 'status must be open, answered, or closed' }, 400);
      const { error } = await supabase.from('support_messages').update({ status }).eq('id', messageId);
      if (error) return jsonResponse({ error: 'Could not update support message' }, 500);
      return jsonResponse({ success: true });
    }

    // DELETE — delete a reply
    if (req.method === 'DELETE') {
      const body = await req.json().catch(() => null) as { messageId?: unknown } | null;
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return jsonResponse({ error: 'Invalid request body' }, 400);
      }
      const { messageId } = body;
      if (!isUuid(messageId)) return jsonResponse({ error: 'Valid messageId required' }, 400);

      const { data: message, error: fetchError } = await supabase
        .from('support_messages')
        .select('telegram_message_id, tg_id, profile_id')
        .eq('id', messageId)
        .maybeSingle();
      if (fetchError || !message) return jsonResponse({ error: 'Support message not found' }, 404);

      let telegramWarning: string | null = null;
      const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      if (botToken && message.telegram_message_id) {
        try {
          const tgResponse = await fetchWithTimeout(`https://api.telegram.org/bot${botToken}/deleteMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: message.tg_id, message_id: message.telegram_message_id }),
          }, 8000);
          const tgData = await tgResponse.json().catch(() => null);
          if (!tgData?.ok) telegramWarning = tgData?.description || 'Telegram message could not be deleted.';
        } catch {
          telegramWarning = 'Telegram message could not be deleted.';
        }
      } else if (!message.telegram_message_id) {
        telegramWarning = 'This older reply has no Telegram message link, so only the in-app copy was removed.';
      }

      const { error: notificationError } = await supabase
        .from('notifications')
        .delete()
        .eq('support_message_id', messageId);
      if (notificationError) return jsonResponse({ error: 'Support message could not be deleted' }, 500);

      const { error } = await supabase
        .from('support_messages')
        .update({ status: 'deleted' })
        .eq('id', messageId);
      if (error) return jsonResponse({ error: 'Support message could not be deleted' }, 500);

      await broadcastSupportEvent(supabase, message.profile_id, 'support:deleted', {
        support_message_id: messageId,
        support_messages_deleted: [messageId],
      });
      await broadcastSupportEvent(supabase, message.profile_id, 'notifications:changed', {});

      return jsonResponse({ success: true, warning: telegramWarning });
    }

    return jsonResponse({ error: 'Method not allowed' }, 405);

  } catch (err) {
    console.error('reply-support error:', err);
    return jsonResponse({ error: 'Internal error' }, 500);
  }
});

