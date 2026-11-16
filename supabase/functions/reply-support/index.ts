import { createClient } from 'npm:@supabase/supabase-js@2';

/*
 * Mintrix Support Reply Edge Function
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

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey, X-Admin-Secret',
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function requireAdmin(req: Request): Promise<boolean> {
  const adminSecret = Deno.env.get('ADMIN_SECRET');
  if (!adminSecret) return false;
  const authHeader = req.headers.get('x-admin-secret');
  return authHeader === adminSecret;
}

const TG_WEBAPP_URL = 'https://mintrix-preview.pages.dev';
const TG_SUPPORT_WEBAPP_URL = `${TG_WEBAPP_URL}#support`;

function supportReplyTelegramText(): string {
  return [
    "💬 <b>New Support Reply</b>",
    "",
    "👋 The Mintrix Support Team has replied to your message.",
    "",
    "📩 Open Mintrix Support to read the response and continue your conversation with our team whenever you're ready.",
    "",
    "✨ Thank you for being part of Mintrix!",
  ].join("\n");
}

function supportReplyInlineKeyboard() {
  return {
    inline_keyboard: [[
      { text: 'Open Support', web_app: { url: TG_SUPPORT_WEBAPP_URL } },
    ]],
  };
}

async function broadcastSupportEvent(
  supabase: ReturnType<typeof createClient>,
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
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const adminSecret = Deno.env.get('ADMIN_SECRET');
    if (!adminSecret) {
      return jsonResponse({ error: 'Admin secret not configured. Set ADMIN_SECRET env var.' }, 500);
    }
    const authHeader = req.headers.get('x-admin-secret');
    if (!authHeader || authHeader !== adminSecret) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const url = new URL(req.url);

    // GET — list support messages
    if (req.method === 'GET') {
      const status = url.searchParams.get('status') || 'all';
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
        return jsonResponse({ error: error.message }, 500);
      }

      return jsonResponse({ messages: data });
    }

    // POST — reply to a user via Telegram Bot API
    if (req.method === 'POST') {
      const body = await req.json();
      const { messageId, replyText } = body;
      const normalizedReplyText = typeof replyText === 'string'
        ? replyText.replace(/\\n/g, '\n').trim()
        : '';

      if (typeof messageId !== 'string' || !normalizedReplyText) {
        return jsonResponse({ error: 'messageId and replyText required' }, 400);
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

      const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      if (botToken) {
        const telegramApiUrl = `https://api.telegram.org/bot${botToken}/${message.telegram_message_id ? 'editMessageText' : 'sendMessage'}`;

        const tgResponse = await fetch(telegramApiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(message.telegram_message_id
              ? { chat_id: message.tg_id, message_id: message.telegram_message_id }
              : { chat_id: message.tg_id }),
            text: supportReplyTelegramText(),
            parse_mode: 'HTML',
            reply_markup: supportReplyInlineKeyboard(),
          }),
        });

        const tgData = await tgResponse.json().catch(() => null);
        if (tgData?.ok) {
          telegramSent = true;
          telegramMessageId = typeof tgData.result?.message_id === 'number' ? tgData.result.message_id : message.telegram_message_id ?? null;
        } else {
          telegramWarning = `Telegram send failed: ${tgData?.description || 'Unknown error'}. Reply saved in-app only.`;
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
        message: 'The Mintrix Support Team has replied to your message.',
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
      if (!(await requireAdmin(req))) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }

      const body = await req.json();
      const { messageId, status, action } = body;
      if (typeof messageId !== 'string') return jsonResponse({ error: 'messageId required' }, 400);

      if (action === 'edit_reply') {
        const normalizedReplyText = typeof body.replyText === 'string'
          ? body.replyText.replace(/\\n/g, '\n').trim()
          : '';
        if (!normalizedReplyText) return jsonResponse({ error: 'Reply text required' }, 400);

        const { data: message, error: fetchError } = await supabase
          .from('support_messages')
          .select('telegram_message_id, tg_id')
          .eq('id', messageId)
          .maybeSingle();
        if (fetchError || !message) return jsonResponse({ error: 'Support message not found' }, 404);

        let telegramWarning: string | null = null;
        const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
        if (botToken && message.telegram_message_id) {
          const tgResponse = await fetch(`https://api.telegram.org/bot${botToken}/editMessageText`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: message.tg_id,
              message_id: message.telegram_message_id,
              text: supportReplyTelegramText(),
              parse_mode: 'HTML',
              reply_markup: supportReplyInlineKeyboard(),
            }),
          });
          const tgData = await tgResponse.json().catch(() => null);
          const telegramDescription = typeof tgData?.description === 'string' ? tgData.description : '';
          const messageWasUnchanged = telegramDescription.toLowerCase().includes('message is not modified');
          if (!tgData?.ok && !messageWasUnchanged) {
            telegramWarning = 'The in-app reply was updated, but Telegram could not update the older message.';
          }
        } else if (!message.telegram_message_id) {
          telegramWarning = 'This older reply has no Telegram message link, so only the in-app copy was edited.';
        }

        const { error } = await supabase.from('support_messages').update({ admin_reply: normalizedReplyText, replied_at: new Date().toISOString(), status: 'answered' }).eq('id', messageId);
        if (error) return jsonResponse({ error: 'Reply could not be edited' }, 500);
        return jsonResponse({ success: true, warning: telegramWarning });
      }

      if (!['open', 'answered', 'closed'].includes(status)) return jsonResponse({ error: 'status must be open, answered, or closed' }, 400);
      const { error } = await supabase.from('support_messages').update({ status }).eq('id', messageId);
      if (error) return jsonResponse({ error: 'Could not update support message' }, 500);
      return jsonResponse({ success: true });
    }

    // DELETE — delete a reply
    if (req.method === 'DELETE') {
      if (!(await requireAdmin(req))) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }

      const body = await req.json();
      const { messageId } = body;
      if (typeof messageId !== 'string') return jsonResponse({ error: 'messageId required' }, 400);

      const { data: message, error: fetchError } = await supabase
        .from('support_messages')
        .select('telegram_message_id, tg_id, profile_id')
        .eq('id', messageId)
        .maybeSingle();
      if (fetchError || !message) return jsonResponse({ error: 'Support message not found' }, 404);

      let telegramWarning: string | null = null;
      const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      if (botToken && message.telegram_message_id) {
        const tgResponse = await fetch(`https://api.telegram.org/bot${botToken}/deleteMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: message.tg_id, message_id: message.telegram_message_id }),
        });
        const tgData = await tgResponse.json().catch(() => null);
        if (!tgData?.ok) telegramWarning = tgData?.description || 'Telegram message could not be deleted.';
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

