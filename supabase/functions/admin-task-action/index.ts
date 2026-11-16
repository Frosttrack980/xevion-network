import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey, X-Admin-Secret',
};

const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

async function createJoinRequestInviteLink(botToken: string, chatId: string): Promise<{ link?: string; error?: string }> {
  const resp = await fetch(`https://api.telegram.org/bot${botToken}/createChatInviteLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, creates_join_request: true, name: 'Mintrix Promotor' }),
  });
  const data = await resp.json().catch(() => null) as {
    ok?: boolean;
    result?: { invite_link?: string };
    description?: string;
  } | null;
  if (!resp.ok || !data?.ok || !data.result?.invite_link) {
    console.error('createChatInviteLink failed:', resp.status, data);
    const description = data?.description ?? '';
    if (description.includes('not enough rights') || description.includes('CHAT_ADMIN_REQUIRED') || description.includes('not an administrator')) {
      return { error: 'The bot needs the "Invite users via link" permission in this channel.' };
    }
    if (description.includes('chat not found')) {
      return { error: 'The channel could not be found. Check the channel ID.' };
    }
    return { error: 'Telegram could not create an invite link for this channel.' };
  }
  return { link: data.result.invite_link };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const expectedSecret = Deno.env.get('ADMIN_SECRET');
    if (!expectedSecret || req.headers.get('x-admin-secret') !== expectedSecret) {
      return response({ error: 'Unauthorized' }, 401);
    }

    if (req.method !== 'POST') {
      return response({ error: 'Method not allowed' }, 405);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!supabaseUrl || !serviceKey || !botToken) {
      return response({ error: 'Server misconfiguration' }, 500);
    }

    const body = await req.json().catch(() => null) as {
      taskId?: unknown;
      title?: unknown;
      isActive?: unknown;
      verificationChannelId?: unknown;
      verificationChannelUsername?: unknown;
      ensureInviteLink?: unknown;
      reward?: unknown;
    } | null;
    if (!body || typeof body.taskId !== 'string') {
      return response({ error: 'Task id is required' }, 400);
    }

    const updates: Record<string, unknown> = {};

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) {
        return response({ error: 'Title must be between 1 and 120 characters' }, 400);
      }
      updates.title = body.title.trim();
    }

    if (body.isActive !== undefined) {
      if (typeof body.isActive !== 'boolean') return response({ error: 'isActive must be true or false' }, 400);
      updates.is_active = body.isActive;
    }

    if (body.reward !== undefined) {
      if (typeof body.reward !== 'number' || !Number.isFinite(body.reward) || body.reward <= 0 || body.reward > 1000) {
        return response({ error: 'Reward must be greater than 0 and up to 1000 MNX' }, 400);
      }
      updates.reward = body.reward;
    }

    let newChannelId: string | null = null;
    if (body.verificationChannelId !== undefined) {
      if (typeof body.verificationChannelId !== 'string' || !/^-?\d{5,20}$/.test(body.verificationChannelId.trim())) {
        return response({ error: 'Channel ID must be a numeric Telegram chat ID such as -1001234567890' }, 400);
      }
      newChannelId = body.verificationChannelId.trim();
      updates.verification_channel_id = newChannelId;
    }

    const ensureInviteLink = body.ensureInviteLink === true;
    if (Object.keys(updates).length === 0 && !ensureInviteLink) {
      return response({ error: 'Nothing to update' }, 400);
    }

    const supabase = createClient(supabaseUrl, serviceKey);
    const { data: current, error: currentError } = await supabase
      .from('tasks')
      .select('verification_type, verification_channel_id, verification_channel_username, action_url')
      .eq('id', body.taskId)
      .maybeSingle();
    if (currentError) {
      console.error('Task lookup failed:', currentError);
      return response({ error: 'Could not update task' }, 500);
    }
    if (!current) return response({ error: 'Task not found' }, 404);

    if (body.verificationChannelUsername !== undefined) {
      if (typeof body.verificationChannelUsername !== 'string' || !/^@?[A-Za-z0-9_]{3,64}$/.test(body.verificationChannelUsername.trim())) {
        return response({ error: 'Channel username must be a valid Telegram username' }, 400);
      }
      const username = body.verificationChannelUsername.trim().replace(/^@/, '');
      updates.verification_channel_username = username;
      if (current.verification_type === 'channel_join') updates.action_url = `https://t.me/${username}`;
    }

    if (current.verification_type === 'channel_join_request') {
      const channelChanged = newChannelId !== null && newChannelId !== current.verification_channel_id;
      const missingLink = ensureInviteLink && !current.action_url;
      if (channelChanged || missingLink) {
        const linkChatId = newChannelId ?? current.verification_channel_id;
        if (!linkChatId) return response({ error: 'This task has no channel ID yet' }, 400);
        const created = await createJoinRequestInviteLink(botToken, linkChatId);
        if (created.error || !created.link) return response({ error: created.error ?? 'Could not create invite link' }, 502);
        updates.action_url = created.link;
      }
    }

    if (Object.keys(updates).length === 0) {
      return response({ error: 'Nothing to update' }, 400);
    }

    const { data: task, error } = await supabase
      .from('tasks')
      .update(updates)
      .eq('id', body.taskId)
      .select('*')
      .maybeSingle();

    if (error) {
      console.error('Task update failed:', error);
      return response({ error: 'Could not update task' }, 500);
    }
    if (!task) return response({ error: 'Task not found' }, 404);

    return response({ task });
  } catch (error) {
    console.error('admin-task-action error:', error);
    return response({ error: 'Could not update task' }, 500);
  }
});
