import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  corsPreflightResponse,
  createJsonResponder,
  getEnv,
  isAdminAuthorized,
  isUuid,
  TASK_ICON_ALLOWLIST,
  validateAdminTaskCreatePayload,
  validateSafeTaskActionUrl,
} from '../_shared/config.ts';

async function createJoinRequestInviteLink(
  botToken: string,
  chatId: string,
  title?: string,
): Promise<{ link?: string; error?: string }> {
  const linkName = (title?.trim() || 'AUREVIX Channel').slice(0, 32);
  const resp = await fetch(`https://api.telegram.org/bot${botToken}/createChatInviteLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, creates_join_request: true, name: linkName }),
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

    const supabase = createClient(supabaseUrl, serviceKey);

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

    const updates: Record<string, unknown> = {};

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) {
        return response({ error: 'Title must be between 1 and 120 characters' }, 400);
      }
      updates.title = body.title.trim();
    }

    if (body.description !== undefined) {
      if (body.description === null) {
        updates.description = null;
      } else if (typeof body.description !== 'string' || body.description.trim().length > 300) {
        return response({ error: 'Description must be 300 characters or fewer' }, 400);
      } else {
        updates.description = body.description.trim() || null;
      }
    }

    if (body.isActive !== undefined) {
      if (typeof body.isActive !== 'boolean') return response({ error: 'isActive must be true or false' }, 400);
      updates.is_active = body.isActive;
    }

    if (body.reward !== undefined) {
      if (typeof body.reward !== 'number' || !Number.isFinite(body.reward) || body.reward <= 0 || body.reward > 1000) {
        return response({ error: 'Reward must be greater than 0 and up to 1000 AVX' }, 400);
      }
      updates.reward = body.reward;
    }

    if (body.icon !== undefined) {
      if (typeof body.icon !== 'string' || !(TASK_ICON_ALLOWLIST as readonly string[]).includes(body.icon)) {
        return response({ error: 'Invalid task icon' }, 400);
      }
      updates.icon = body.icon;
    }

    if (body.sortOrder !== undefined) {
      if (typeof body.sortOrder !== 'number' || !Number.isInteger(body.sortOrder) || body.sortOrder < 0 || body.sortOrder > 10000) {
        return response({ error: 'Sort order must be a whole number between 0 and 10000' }, 400);
      }
      updates.sort_order = body.sortOrder;
    }

    if (body.actionUrl !== undefined) {
      const urlCheck = validateSafeTaskActionUrl(body.actionUrl);
      if (!urlCheck.ok) {
        return response({ error: urlCheck.error }, 400);
      }
      updates.action_url = urlCheck.url;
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
    if (
      Object.keys(updates).length === 0
      && !ensureInviteLink
      && body.verificationChannelUsername === undefined
      && body.verificationRequirement === undefined
    ) {
      return response({ error: 'Nothing to update' }, 400);
    }

    const { data: current, error: currentError } = await supabase
      .from('tasks')
      .select('title, verification_type, verification_channel_id, verification_channel_username, action_url')
      .eq('id', body.taskId)
      .maybeSingle();
    if (currentError) {
      console.error('Task lookup failed:', currentError);
      return response({ error: 'Could not update task' }, 500);
    }
    if (!current) return response({ error: 'Task not found' }, 404);

    if (body.verificationRequirement !== undefined) {
      const isCountTask =
        current.verification_type === 'referral_count'
        || current.verification_type === 'referral_deposit_count'
        || current.verification_type === 'swap_count';
      if (!isCountTask) {
        return response({ error: 'This task type does not support editing a required count' }, 400);
      }
      if (
        typeof body.verificationRequirement !== 'number'
        || !Number.isInteger(body.verificationRequirement)
        || body.verificationRequirement < 1
        || body.verificationRequirement > 10000
      ) {
        return response({ error: 'Required count must be a whole number between 1 and 10000' }, 400);
      }
      updates.verification_requirement = body.verificationRequirement;
    }

    if (body.verificationChannelUsername !== undefined) {
      if (typeof body.verificationChannelUsername !== 'string' || !/^@?[A-Za-z0-9_]{3,64}$/.test(body.verificationChannelUsername.trim())) {
        return response({ error: 'Channel username must be a valid Telegram username' }, 400);
      }
      const username = body.verificationChannelUsername.trim().replace(/^@/, '');
      updates.verification_channel_username = username;
      if (current.verification_type === 'channel_join' && body.actionUrl === undefined) {
        updates.action_url = `https://t.me/${username}`;
      }
    }

    if (current.verification_type === 'channel_join_request') {
      const channelChanged = newChannelId !== null && newChannelId !== current.verification_channel_id;
      const missingLink = ensureInviteLink && !current.action_url;
      if (channelChanged || missingLink) {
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
