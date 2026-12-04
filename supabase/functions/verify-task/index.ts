import { type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  corsPreflightResponse,
  createJsonResponder,
  fetchWithTimeout,
  getServiceSupabaseClient,
  isUuid,
  verifyTelegramInitDataHmac,
} from '../_shared/config.ts';

type JsonResponder = (body: unknown, status?: number) => Response;

async function completeVerifiedTask(
  supabase: SupabaseClient,
  profileId: string,
  taskId: string,
  tgId: number,
  jsonResponse: JsonResponder,
) {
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
    if (completeErr) console.error('complete_task RPC error:', completeErr);
    const msg = typeof completeResult?.error === 'string'
      ? completeResult.error
      : 'Task completion failed';
    return jsonResponse({ error: msg, joined: true }, 200);
  }

  return jsonResponse({
    joined: true,
    verified: true,
    success: true,
    reward: completeResult?.reward,
    reward_currency: completeResult?.reward_currency,
  }, 200);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return corsPreflightResponse(req, 'POST, OPTIONS');
  }
  const jsonResponse = createJsonResponder(req, 'POST, OPTIONS');
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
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

    const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ error: 'Invalid request body' }, 400);
    }
    const { profileId, taskId, tgId, channelId, channelUsername, initData } = body as Record<string, unknown>;

    if (!isUuid(profileId) || !isUuid(taskId) || !Number.isSafeInteger(tgId) || typeof channelId !== 'string' || !channelId.trim()) {
      return jsonResponse({ error: 'Missing or invalid required fields' }, 400);
    }
    const verifiedTgId = tgId as number;

    if (typeof initData !== 'string' || !initData) {
      return jsonResponse({ error: 'Missing authentication data' }, 401);
    }

    const telegramUser = await verifyTelegramInitDataHmac(initData, botToken);
    if (!telegramUser) {
      return jsonResponse({ error: 'Authentication failed' }, 401);
    }

    if (telegramUser.id !== verifiedTgId) {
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
        .eq('tg_id', verifiedTgId)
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

      return completeVerifiedTask(supabase, profileId, taskId, verifiedTgId, jsonResponse);
    }

    const verifiedChannelUsername = task.verification_channel_username || (typeof channelUsername === 'string' ? channelUsername : '') || 'the channel';

    // 1. Check channel membership via Telegram Bot API
    const apiUrl = `https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(task.verification_channel_id)}&user_id=${verifiedTgId}`;
    const resp = await fetchWithTimeout(apiUrl, {}, 8000);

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
    return completeVerifiedTask(supabase, profileId, taskId, verifiedTgId, jsonResponse);
  } catch (err) {
    console.error('verify-task error:', err);
    return jsonResponse({ error: 'Verification failed. Please try again.', joined: false }, 500);
  }
});
