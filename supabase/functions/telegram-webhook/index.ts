import {
  constantTimeEqual,
  corsPreflightResponse,
  createJsonResponder,
  fetchWithTimeout,
  getAppUrl,
  getServiceSupabaseClient,
  getTelegramWebhookSecret,
} from '../_shared/config.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return corsPreflightResponse(req, 'POST, OPTIONS', 'X-Telegram-Bot-Api-Secret-Token');
  }
  const response = createJsonResponder(req, 'POST, OPTIONS', 'X-Telegram-Bot-Api-Secret-Token');

  try {
    if (req.method !== 'POST') return response({ error: 'Method not allowed' }, 405);

    const webhookSecret = getTelegramWebhookSecret();
    const providedSecret = req.headers.get('x-telegram-bot-api-secret-token');
    if (!webhookSecret || !providedSecret || !constantTimeEqual(providedSecret, webhookSecret)) {
      return response({ error: 'Unauthorized' }, 401);
    }

    const update = await req.json().catch(() => null) as {
      message?: {
        chat?: { id?: number; type?: string };
        text?: string;
      };
      chat_join_request?: {
        chat?: { id?: number };
        from?: { id?: number; username?: string };
      };
    } | null;

    if (!update || typeof update !== 'object' || Array.isArray(update)) {
      return response({ error: 'Invalid webhook payload' }, 400);
    }

    if (update.chat_join_request) {
      const joinChatId = update.chat_join_request.chat?.id;
      const joinTgId = update.chat_join_request.from?.id;
      const supabaseUrl = Deno.env.get('SUPABASE_URL');
      const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if (!joinChatId || !joinTgId || !supabaseUrl || !serviceKey) return response({ ok: true });

      const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);
      const chatIdText = String(joinChatId);
      const { data: joinTasks, error: joinTaskError } = await supabase
        .from('tasks')
        .select('id')
        .eq('is_active', true)
        .eq('verification_type', 'channel_join_request')
        .eq('verification_channel_id', chatIdText);
      if (joinTaskError) {
        console.error('Join request task lookup failed:', joinTaskError);
        return response({ error: 'Join request could not be recorded' }, 500);
      }
      if (joinTasks && joinTasks.length > 0) {
        const { error: insertError } = await supabase
          .from('channel_join_requests')
          .upsert(
            {
              tg_id: joinTgId,
              chat_id: chatIdText,
              username: update.chat_join_request.from?.username ?? null,
            },
            { onConflict: 'tg_id,chat_id', ignoreDuplicates: true },
          );
        if (insertError) {
          console.error('Join request could not be saved:', insertError);
          return response({ error: 'Join request could not be recorded' }, 500);
        }

        const { data: joinProfile } = await supabase
          .from('profiles')
          .select('id')
          .eq('tg_id', joinTgId)
          .maybeSingle();
        if (joinProfile) {
          for (const joinTask of joinTasks) {
            const { data: joinToken, error: joinTokenError } = await supabase.rpc('create_task_verification_token', {
              p_profile_id: joinProfile.id,
              p_task_id: joinTask.id,
              p_tg_id: joinTgId,
            });
            if (joinTokenError) console.error('Join reward token failed:', joinTokenError);
            if (joinToken) {
              const { data: joinResult, error: joinRewardError } = await supabase.rpc('complete_task', {
                p_profile_id: joinProfile.id,
                p_task_id: joinTask.id,
                p_tg_id: joinTgId,
                p_verification_token: joinToken,
              });
              if (joinRewardError || joinResult?.error) {
                console.error('Join reward not granted:', joinRewardError ?? joinResult?.error);
              }
            }
          }
        }
      }
      return response({ ok: true });
    }
    const chatId = update.message?.chat?.id;
    const chatType = update.message?.chat?.type;
    const trimmedText = update.message?.text?.trim() ?? '';
    const messageParts = trimmedText ? trimmedText.split(/\s+/) : [];
    const command = messageParts[0]?.split('@', 1)[0].toLowerCase();
    const referralPayload = messageParts[1]?.match(/^ref_[A-Za-z0-9_-]{1,64}$/)?.[0];

    if (!chatId) {
      return response({ ok: true });
    }

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    const appUrl = getAppUrl();

    if (command !== '/start' && command !== '/restart') {
      const isPrivateChat = chatType === 'private' || (!chatType && chatId > 0);
      if (!isPrivateChat || !trimmedText || !botToken || !appUrl) {
        return response({ ok: true });
      }
      try {
        await fetchWithTimeout(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: [
              '👋 <b>Welcome to XEVION</b>',
              '',
              'Tap below to open the XEVION Mini App for mining, rewards, tasks, and Support.',
            ].join('\n'),
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [[
                { text: 'Open XEVION', web_app: { url: new URL(`${appUrl}/`).toString() } },
              ]],
            },
          }),
        }, 8000);
      } catch (fallbackErr) {
        console.error('Telegram fallback reply failed:', fallbackErr);
      }
      return response({ ok: true });
    }

    if (!botToken || !appUrl) {
      console.error('Telegram welcome message could not be sent: bot token or APP_URL unavailable');
      return response({ error: 'Telegram service unavailable' }, 500);
    }

    const webAppUrl = new URL(`${appUrl}/`);
    if (referralPayload) webAppUrl.searchParams.set('startapp', referralPayload);

    const telegramResponse = await fetchWithTimeout(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: [
          '🚀 <b>Welcome to XEVION NETWORK — Cloud Mining & AVX Rewards</b>',
          '',
          '⛏️ Activate mining plans, earn AVX, complete tasks, spin daily on Pulse Wheel, and invite friends for 15% deposit rewards.',
          '',
          '💰 Start mining and grow your rewards.',
          '🎯 Complete tasks and claim bonuses.',
          '🎁 Spin daily and unlock prizes.',
          '👥 Invite friends and earn together.',
          '',
          '<b>Power. Mine. Evolve. 💎</b>',
        ].join('\n'),
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [[
            { text: 'Open XEVION', web_app: { url: webAppUrl.toString() } },
          ]],
        },
      }),
    }, 8000);

    const telegramResult = await telegramResponse.json().catch(() => null) as { ok?: boolean } | null;
    if (!telegramResponse.ok || !telegramResult?.ok) {
      console.error('Telegram welcome message failed:', telegramResult);
      return response({ error: 'Telegram message could not be sent' }, 502);
    }

    return response({ ok: true });
  } catch (error) {
    console.error('telegram-webhook error:', error);
    return response({ error: 'Webhook processing failed' }, 500);
  }
});
