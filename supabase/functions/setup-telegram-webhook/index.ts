import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey, x-admin-secret',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const adminSecret = Deno.env.get('ADMIN_SECRET');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const bearerToken = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const authorized = Boolean(
    (adminSecret && req.headers.get('x-admin-secret') === adminSecret)
    || (serviceKey && bearerToken === serviceKey),
  );
  if (!authorized) return json({ error: 'Unauthorized' }, 401);

  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  const adminSecretValue = Deno.env.get('ADMIN_SECRET');
  const webhookSecret = adminSecretValue?.replace(/[^A-Za-z0-9_-]/g, '');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');

  if (!botToken) return json({ error: 'TELEGRAM_BOT_TOKEN not set' }, 500);
  if (!webhookSecret) return json({ error: 'A valid webhook secret could not be created' }, 500);
  if (!supabaseUrl) return json({ error: 'SUPABASE_URL not set' }, 500);

  const webhookUrl = `${supabaseUrl}/functions/v1/telegram-webhook`;
  const webAppUrl = 'https://mintrix-preview.pages.dev';
  const telegramApi = `https://api.telegram.org/bot${botToken}`;
  const supabase = supabaseUrl && serviceKey ? createClient(supabaseUrl, serviceKey) : null;

  async function telegramCall(method: string, body: Record<string, unknown> = {}) {
    const response = await fetch(`${telegramApi}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    return { ok: response.ok && result.ok === true, result };
  }

  try {
    if (req.method === 'GET') {
      const [me, webhookInfo, tasks] = await Promise.all([
        telegramCall('getMe'),
        telegramCall('getWebhookInfo'),
        supabase
          ? supabase.from('tasks').select('id, title, verification_type, verification_channel_id, verification_channel_username, action_url').in('verification_type', ['channel_join', 'channel_join_request']).eq('is_active', true)
          : Promise.resolve({ data: [], error: null }),
      ]);
      const botId = me.result?.result?.id;
      const taskRows = tasks.data ?? [];
      const channels = await Promise.all(taskRows.map(async (task) => {
        if (!botId || !task.verification_channel_id) return { ...task, bot_status: 'unknown', bot_permissions: null };
        const member = await telegramCall('getChatMember', { chat_id: task.verification_channel_id, user_id: botId });
        const result = member.result?.result;
        return {
          ...task,
          bot_status: member.ok ? result?.status ?? 'unknown' : 'unreachable',
          bot_permissions: member.ok ? {
            can_manage_chat: result?.can_manage_chat === true,
            can_invite_users: result?.can_invite_users === true,
            can_post_messages: result?.can_post_messages === true,
          } : null,
          error: member.ok ? null : member.result?.description ?? 'Telegram channel check failed',
        };
      }));
      return json({
        ok: me.ok,
        bot: me.ok ? { id: botId, username: me.result?.result?.username ?? null, first_name: me.result?.result?.first_name ?? null } : null,
        webhook: webhookInfo.result?.result ?? null,
        channels,
      });
    }

    const [setWebhook, setCommands, setDescription, setShortDescription, setMenuButton] = await Promise.all([
      telegramCall('setWebhook', {
        url: webhookUrl,
        secret_token: webhookSecret,
        allowed_updates: ['message', 'chat_join_request'],
        drop_pending_updates: false,
      }),
      telegramCall('setMyCommands', {
        commands: [
          { command: 'start', description: 'Open Mintrix and start earning' },
          { command: 'restart', description: 'Open Mintrix again' },
        ],
      }),
      telegramCall('setMyDescription', {
        description: 'Mintrix is a Telegram mining and rewards app. Earn MNX through mining, daily rewards, tasks, spins, deposits, and referrals. Swap MNX and withdraw in TON anytime.',
      }),
      telegramCall('setMyShortDescription', {
        short_description: 'Mine, earn MNX, complete tasks, and grow your rewards.',
      }),
      telegramCall('setChatMenuButton', {
        menu_button: {
          type: 'web_app',
          text: 'Open Mintrix',
          web_app: { url: webAppUrl },
        },
      }),
    ]);

    const infoRes = await fetch(`${telegramApi}/getWebhookInfo`);
    const infoResult = await infoRes.json();

    return json({
      ok: setWebhook.ok && setCommands.ok && setDescription.ok && setShortDescription.ok && setMenuButton.ok,
      setWebhook: setWebhook.result,
      setCommands: setCommands.result,
      setDescription: setDescription.result,
      setShortDescription: setShortDescription.result,
      setMenuButton: setMenuButton.result,
      webhookInfo: infoResult,
      webhookUrl,
      webAppUrl,
      errors: [setWebhook, setCommands, setDescription, setShortDescription, setMenuButton]
        .filter((operation) => !operation.ok)
        .map((operation) => operation.result?.description ?? 'Telegram rejected a setup request'),
    });
  } catch (error) {
    console.error('setup-telegram-webhook error:', error);
    return json({ error: 'Failed to set webhook' }, 500);
  }
});
