import {
  corsPreflightResponse,
  createJsonResponder,
  fetchWithTimeout,
  getEnv,
  getServiceSupabaseClient,
  isAdminAuthorized,
  isUuid,
  validateAdminTaskCreatePayload,
  validateAdminTaskUpdatePayload,
} from '../_shared/config.ts';

async function createJoinRequestInviteLink(
  botToken: string,
  chatId: string,
  title?: string,
): Promise<{ link?: string; error?: string }> {
  const linkName = (title?.trim() || 'AUREVIX Channel').slice(0, 32);
  const resp = await fetchWithTimeout(`https://api.telegram.org/bot${botToken}/createChatInviteLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, creates_join_request: true, name: linkName }),
  }, 8000);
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
    return corsPreflightResponse(req, 'POST, OPTIONS', 'X-Admin-Secret');
  }
  const response = createJsonResponder(req, 'POST, OPTIONS', 'X-Admin-Secret');

  try {
    if (!isAdminAuthorized(req)) {
      return response({ error: 'Unauthorized' }, 401);
    }

    if (req.method !== 'POST') {
      return response({ error: 'Method not allowed' }, 405);
    }

    const supabaseUrl = getEnv('SUPABASE_URL');
    const serviceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
    const botToken = getEnv('TELEGRAM_BOT_TOKEN');
    if (!supabaseUrl || !serviceKey) {
      return response({ error: 'Server misconfiguration' }, 500);
    }

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return response({ error: 'Invalid request body' }, 400);
    }

    const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);

    if (body.action === 'create') {
      const validated = validateAdminTaskCreatePayload(body);
      if (!validated.ok) {
        return response({ error: validated.error }, 400);
      }

      const record = { ...validated.record };
      if (
        record.verification_type === 'channel_join_request'
        && !record.action_url
        && body.ensureInviteLink === true
        && record.verification_channel_id
      ) {
        if (!botToken) {
          return response({ error: 'TELEGRAM_BOT_TOKEN is not configured on the server' }, 500);
        }
        const created = await createJoinRequestInviteLink(botToken, record.verification_channel_id, record.title);
        if (created.error || !created.link) {
          return response({ error: created.error ?? 'Could not create invite link' }, 502);
        }
        record.action_url = created.link;
      }

      const { data: task, error } = await supabase
        .from('tasks')
        .insert(record)
        .select('*')
        .single();

      if (error || !task) {
        console.error('Task create failed:', error);
        return response({ error: 'Could not create task' }, 500);
      }

      return response({ task }, 201);
    }

    if (!isUuid(body.taskId)) {
      return response({ error: 'Valid task id is required' }, 400);
    }

    const { data: current, error: currentError } = await supabase
      .from('tasks')
      .select('title, reward_currency, verification_type, verification_requirement, verification_channel_id, verification_channel_username, action_url')
      .eq('id', body.taskId)
      .maybeSingle();
    if (currentError) {
      console.error('Task lookup failed:', currentError);
      return response({ error: 'Could not update task' }, 500);
    }
    if (!current) return response({ error: 'Task not found' }, 404);

    const validatedUpdate = validateAdminTaskUpdatePayload(body, current);
    if (!validatedUpdate.ok) {
      return response({ error: validatedUpdate.error }, 400);
    }

    const { updates, effectiveVerificationType, newChannelId } = validatedUpdate;
    const ensureInviteLink = body.ensureInviteLink === true;

    if (effectiveVerificationType === 'channel_join_request') {
      const explicitActionUrl = typeof body.actionUrl === 'string' && body.actionUrl.trim().length > 0;
      const channelChanged = newChannelId !== null && newChannelId !== current.verification_channel_id;
      const switchedToJoinRequest = updates.verification_type === 'channel_join_request';
      const effectiveActionUrl = updates.action_url !== undefined
        ? (updates.action_url as string | null)
        : current.action_url;
      const missingLink = ensureInviteLink && !effectiveActionUrl;
      if (!explicitActionUrl && (channelChanged || switchedToJoinRequest || missingLink)) {
        const linkChatId = newChannelId ?? current.verification_channel_id;
        if (!linkChatId) return response({ error: 'This task has no channel ID yet' }, 400);
        if (!botToken) {
          return response({ error: 'TELEGRAM_BOT_TOKEN is not configured on the server' }, 500);
        }
        const created = await createJoinRequestInviteLink(
          botToken,
          linkChatId,
          typeof updates.title === 'string' ? updates.title : current.title,
        );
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
