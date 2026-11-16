import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function completeVerifiedTask(supabase: SupabaseClient, profileId: string, taskId: string, tgId: number) {
  const { data: token, error: tokenErr } = await supabase.rpc('create_task_verification_token', {
    p_profile_id: profileId,
    p_task_id: taskId,
    p_tg_id: tgId,
  });

  if (tokenErr || !token) {
    return jsonResponse({ error: 'Could not create verification token. You may have already completed this task.', joined: true }, 200);
  }

  const { data: completeResult, error: completeErr } = await supabase.rpc('complete_task', {
    p_profile_id: profileId,
    p_task_id: taskId,
    p_tg_id: tgId,
    p_verification_token: token,
  });

  if (completeErr || (completeResult && completeResult.error)) {
    const msg = completeErr?.message || completeResult?.error || 'Task completion failed';
    return jsonResponse({ error: msg, joined: true }, 200);
  }

  return jsonResponse({
    joined: true,
    verified: true,
    success: true,
    reward: completeResult?.reward,
  }, 200);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) {
      return jsonResponse({ error: 'Server misconfiguration' }, 500);
    }

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!botToken) {
      return jsonResponse({ error: 'Bot token not configured' }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceKey);

    const body = await req.json().catch(() => null);
    if (!body) return jsonResponse({ error: 'Invalid request body' }, 400);
    const { profileId, taskId, tgId, channelId, channelUsername, initData } = body as Record<string, unknown>;

    if (typeof profileId !== 'string' || typeof taskId !== 'string' || typeof tgId !== 'number' || typeof channelId !== 'string') {
      return jsonResponse({ error: 'Missing required fields' }, 400);
    }

    // Verify caller identity via Telegram initData
    if (typeof initData !== 'string' || !initData) {
      return jsonResponse({ error: 'Missing authentication data' }, 401);
    }

    const initParams = new URLSearchParams(initData);
    const initHash = initParams.get('hash');
    const authDate = Number(initParams.get('auth_date'));
    if (!initHash || !Number.isFinite(authDate) || Date.now() / 1000 - authDate < 0 || Date.now() / 1000 - authDate >= 86400) {
      return jsonResponse({ error: 'Invalid authentication data' }, 401);
    }

    initParams.delete('hash');
    const dataCheckString = Array.from(initParams.entries())
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');

    const encoder = new TextEncoder();
    const secretKey = await crypto.subtle.importKey(
      'raw',
      encoder.encode('WebAppData'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const secretKeyData = await crypto.subtle.sign('HMAC', secretKey, encoder.encode(botToken));
    const hmacKey = await crypto.subtle.importKey(
      'raw',
      secretKeyData,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const computedHash = await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(dataCheckString));
    const hashHex = Array.from(new Uint8Array(computedHash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    if (!constantTimeEqual(hashHex, initHash)) {
      return jsonResponse({ error: 'Authentication failed' }, 401);
    }

    // Verify the authenticated user matches the claimed tgId
    const userJson = initParams.get('user');
    let authenticatedTgId: number | null = null;
    if (userJson) {
      try {
        const user = JSON.parse(userJson) as { id?: unknown };
        if (typeof user.id === 'number') authenticatedTgId = user.id;
      } catch {
        // fall through to error
      }
    }

    if (authenticatedTgId !== tgId) {
      return jsonResponse({ error: 'User identity mismatch' }, 403);
    }

    const { data: task, error: taskError } = await supabase
      .from('tasks')
      .select('verification_type, verification_channel_id, verification_channel_username')
      .eq('id', taskId)
      .eq('is_active', true)
      .maybeSingle();

    const isChannelTask = task?.verification_type === 'channel_join' || task?.verification_type === 'channel_join_request';
    if (taskError || !task || !isChannelTask || task.verification_channel_id !== channelId) {
      return jsonResponse({ error: 'Invalid channel verification request' }, 400);
    }

    if (task.verification_type === 'channel_join_request') {
      const { data: joinRequest, error: joinRequestError } = await supabase
        .from('channel_join_requests')
        .select('tg_id')
        .eq('tg_id', tgId)
        .eq('chat_id', channelId)
        .maybeSingle();

      if (joinRequestError) {
        console.error('Join request lookup error:', joinRequestError);
        return jsonResponse({ error: 'Verification failed. Please try again.', joined: false }, 500);
      }

      if (!joinRequest) {
        return jsonResponse({
          joined: false,
          requested: false,
          error: 'You have not sent a joining request yet. Send the request in the channel, then tap Verify again.',
        }, 200);
      }

      const { data: joinCompletion, error: joinCompletionError } = await supabase
        .from('task_completions')
        .select('id')
        .eq('profile_id', profileId)
        .eq('task_id', taskId)
        .eq('channel_id', channelId)
        .maybeSingle();

      if (joinCompletionError) {
        console.error('Task completion lookup error:', joinCompletionError);
        return jsonResponse({ error: 'Verification failed. Please try again.', joined: true }, 500);
      }

      if (joinCompletion) {
        return jsonResponse({ joined: true, requested: true, verified: true, success: true, alreadyCompleted: true }, 200);
      }

      return completeVerifiedTask(supabase, profileId, taskId, tgId);
    }

    const verifiedChannelUsername = task.verification_channel_username || channelUsername || 'the channel';

    // 1. Check channel membership via Telegram Bot API
    const apiUrl = `https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(task.verification_channel_id)}&user_id=${tgId}`;
    const resp = await fetch(apiUrl);

    const data = await resp.json();
    if (!resp.ok || !data.ok) {
      console.error('Telegram API error:', resp.status, data);
      const description = typeof data.description === 'string' ? data.description : '';
      const error = description.includes('not a member of the channel chat')
        ? 'The verification bot is not an administrator of this channel.'
        : description.includes('chat not found')
        ? 'The configured Telegram channel could not be found. Check its channel ID.'
        : description.includes('user not found')
        ? 'Telegram could not find your account in this channel. Join the channel and try again.'
        : 'Telegram rejected the channel membership check. Confirm the bot is an administrator of the channel.';
      return jsonResponse({ error, joined: false }, 200);
    }

    const memberStatus = data.result?.status;
    const isMember = ['creator', 'administrator', 'member'].includes(memberStatus);

    if (!isMember) {
      return jsonResponse({
        joined: false,
        error: 'You have not joined the channel yet. Please join @' + verifiedChannelUsername + ' and try again.',
      }, 200);
    }

    // 2. User is a member — return success if the task was already completed
    const { data: existingCompletion, error: completionErr } = await supabase
      .from('task_completions')
      .select('id')
      .eq('profile_id', profileId)
      .eq('task_id', taskId)
      .maybeSingle();

    if (completionErr) {
      console.error('Task completion lookup error:', completionErr);
      return jsonResponse({ error: 'Verification failed. Please try again.', joined: true }, 500);
    }

    if (existingCompletion) {
      return jsonResponse({ joined: true, verified: true, success: true, alreadyCompleted: true }, 200);
    }

    // 3. User is a member — create a verification token and complete the task
    return completeVerifiedTask(supabase, profileId, taskId, tgId);
  } catch (err) {
    console.error('verify-task error:', err);
    return jsonResponse({ error: 'Verification failed. Please try again.', joined: false }, 500);
  }
});
