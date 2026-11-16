import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey, X-Admin-Secret',
};

const allowedTypes = new Set(['info', 'success', 'reward', 'support']);
const userCorsHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };

type TelegramUser = { id: number };
type NotificationRecipient = { id: string; tg_id: number | null };

type AnnouncementBody = {
  title?: string;
  message?: string;
  type?: string;
  targetType?: 'all' | 'specific';
  targetProfileId?: string;
  deliveryChannel?: 'both' | 'bot' | 'chat';
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: userCorsHeaders });
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function verifyTelegramInitData(initData: string): Promise<TelegramUser | null> {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken || !initData) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  const authDate = Number(params.get('auth_date'));
  if (!hash || !authDate || Date.now() / 1000 - authDate < 0 || Date.now() / 1000 - authDate >= 86400) return null;

  params.delete('hash');
  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const encoder = new TextEncoder();
  const secretKey = await crypto.subtle.importKey('raw', encoder.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', secretKey, encoder.encode(botToken));
  const validationKey = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const computed = await crypto.subtle.sign('HMAC', validationKey, encoder.encode(dataCheckString));
  const computedHash = Array.from(new Uint8Array(computed)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
  if (!constantTimeEqual(computedHash, hash)) return null;

  try {
    return JSON.parse(params.get('user') ?? '') as TelegramUser;
  } catch {
    return null;
  }
}

async function getServiceClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

function getAdminSecret(req: Request): string | null {
  return req.headers.get('x-admin-secret');
}

function escapeTelegramHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function requireAdmin(req: Request): Promise<boolean> {
  const expected = Deno.env.get('ADMIN_SECRET');
  return Boolean(expected && getAdminSecret(req) && getAdminSecret(req) === expected);
}

function validateAnnouncement(body: AnnouncementBody) {
  const title = body.title?.trim();
  const message = body.message?.trim();
  const type = body.type ?? 'info';
  if (!title || title.length > 120 || !message || message.length > 5000) return null;
  if (!allowedTypes.has(type)) return null;
  if (body.targetType !== 'all' && body.targetType !== 'specific') return null;
  if (body.targetType === 'specific' && !body.targetProfileId) return null;
  const deliveryChannel = body.deliveryChannel ?? 'both';
  if (deliveryChannel !== 'both' && deliveryChannel !== 'bot' && deliveryChannel !== 'chat') return null;
  return { title, message, type, targetType: body.targetType, targetProfileId: body.targetProfileId, deliveryChannel };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const supabase = await getServiceClient();
    const url = new URL(req.url);

    if (req.method === 'GET' && await requireAdmin(req)) {
      if (url.searchParams.get('resource') === 'users') {
        const search = url.searchParams.get('search')?.trim() ?? '';
        if (!search) return response({ users: [] });
        const escaped = search.replace(/[%_,]/g, (value) => `\\${value}`);
        const filters = [`username.ilike.%${escaped}%`, `first_name.ilike.%${escaped}%`];
        if (/^\d+$/.test(search)) filters.push(`tg_id.eq.${search}`);
        if (/^[0-9a-f-]{36}$/i.test(search)) filters.push(`id.eq.${search}`);
        const { data, error } = await supabase
          .from('profiles')
          .select('id, username, first_name, tg_id')
          .or(filters.join(','))
          .order('created_at', { ascending: false })
          .limit(20);
        if (error) return response({ error: 'Could not search users' }, 500);
        return response({ users: data ?? [] });
      }

      const { data, error } = await supabase
        .from('notification_campaigns')
        .select('*, target_profile:profiles!target_profile_id(username, first_name, tg_id)')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) return response({ error: 'Could not load notification history' }, 500);
      return response({ campaigns: data ?? [] });
    }

    if (!await requireAdmin(req)) {
      const body = await req.json().catch(() => ({}));
      const telegramUser = await verifyTelegramInitData(body.initData ?? '');
      if (!telegramUser) return response({ error: 'Unauthorized' }, 401);
      const { data: profile } = await supabase.from('profiles').select('id').eq('tg_id', telegramUser.id).maybeSingle();
      if (!profile) return response({ error: 'Unauthorized' }, 401);

      if (req.method === 'POST') {
        if (body.action === 'read' && body.notificationId) {
          const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', body.notificationId).eq('profile_id', profile.id);
          if (error) return response({ error: 'Could not update notification' }, 500);
          return response({ success: true });
        }
        if (body.action === 'read_all') {
          const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('profile_id', profile.id).is('read_at', null);
          if (error) return response({ error: 'Could not update notifications' }, 500);
          return response({ success: true });
        }
        const { data, error } = await supabase
          .from('notifications')
          .select('*')
          .eq('profile_id', profile.id)
          .in('delivery_channel', ['both', 'bot'])
          .is('recalled_at', null)
          .order('created_at', { ascending: false })
          .limit(50);
        if (error) return response({ error: 'Could not load notifications' }, 500);
        return response({ notifications: data ?? [] });
      }

      if (req.method === 'PATCH') {
        const notificationId = body.notificationId;
        if (!notificationId) return response({ error: 'Invalid notification' }, 400);
        const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', notificationId).eq('profile_id', profile.id);
        if (error) return response({ error: 'Could not update notification' }, 500);
        return response({ success: true });
      }

      if (req.method === 'DELETE') {
        const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('profile_id', profile.id).is('read_at', null);
        if (error) return response({ error: 'Could not update notifications' }, 500);
        return response({ success: true });
      }

      return response({ error: 'Method not allowed' }, 405);
    }

    if (req.method === 'POST') {
      const body = await req.json() as AnnouncementBody;
      const announcement = validateAnnouncement(body);
      if (!announcement) return response({ error: 'Invalid notification details' }, 400);

      let recipients: NotificationRecipient[] = [];
      if (announcement.targetType === 'specific') {
        const { data: target } = await supabase.from('profiles').select('id, tg_id').eq('id', announcement.targetProfileId).maybeSingle();
        if (!target) return response({ error: 'Target user not found' }, 404);
        recipients = [target];
      } else {
        const { data: profiles, error } = await supabase.from('profiles').select('id, tg_id');
        if (error) return response({ error: 'Could not load recipients' }, 500);
        recipients = (profiles ?? []) as NotificationRecipient[];
      }
      const profileIds = recipients.map((recipient) => recipient.id);

      const { data: campaign, error: campaignError } = await supabase
        .from('notification_campaigns')
        .insert({
          title: announcement.title,
          message: announcement.message,
          type: announcement.type,
          target_type: announcement.targetType,
          target_profile_id: announcement.targetProfileId ?? null,
          recipient_count: profileIds.length,
          sender_label: 'Admin',
          delivery_channel: announcement.deliveryChannel,
        })
        .select('id')
        .maybeSingle();
      if (campaignError || !campaign) return response({ error: 'Could not save notification' }, 500);

      const rows = profileIds.map((profileId) => ({ profile_id: profileId, title: announcement.title, message: announcement.message, type: announcement.type, campaign_id: campaign.id, delivery_channel: announcement.deliveryChannel }));
      let notificationRows: { id: string; profile_id: string }[] = [];
      if (rows.length > 0) {
        const { data: insertedNotifications, error: insertError } = await supabase
          .from('notifications')
          .insert(rows)
          .select('id, profile_id');
        if (insertError) return response({ error: 'Could not deliver notification' }, 500);
        notificationRows = insertedNotifications ?? [];
      }

      let telegramSentCount = 0;
      let telegramFailureCount = 0;
      const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      if (announcement.deliveryChannel !== 'bot' && botToken) {
        const telegramApiUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
        for (const recipient of recipients) {
          if (!recipient.tg_id) continue;
          const telegramResponse = await fetch(telegramApiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: recipient.tg_id,
              text: `<b>${escapeTelegramHtml(announcement.title)}</b>\n\n${escapeTelegramHtml(announcement.message)}`,
              parse_mode: 'HTML',
              reply_markup: {
                inline_keyboard: [[
                  { text: 'Open Mintrix', web_app: { url: 'https://mintrix-preview.pages.dev' } },
                ]],
              },
            }),
          });
          const telegramData = await telegramResponse.json().catch(() => null);
          if (telegramData?.ok) {
            telegramSentCount += 1;
            const notification = notificationRows.find((row) => row.profile_id === recipient.id);
            const telegramMessageId = telegramData.result?.message_id;
            if (notification && typeof telegramMessageId === 'number') {
              await supabase.from('notifications').update({ telegram_message_id: telegramMessageId }).eq('id', notification.id);
            }
          } else telegramFailureCount += 1;
        }
      } else if (announcement.deliveryChannel !== 'bot') {
        telegramFailureCount = recipients.filter((recipient) => Boolean(recipient.tg_id)).length;
      }

      await supabase.from('notification_audit_log').insert({ campaign_id: campaign.id, action: 'sent', actor_label: 'Admin', new_title: announcement.title, new_message: announcement.message });
      return response({
        success: true,
        campaignId: campaign.id,
        recipientCount: profileIds.length,
        telegramSentCount,
        telegramFailureCount,
      });
    }

    if ((req.method === 'PATCH' || req.method === 'DELETE') && await requireAdmin(req)) {
      const body = await req.json();
      const campaignId = body.campaignId;
      if (!campaignId) return response({ error: 'Invalid notification' }, 400);
      const { data: campaign } = await supabase.from('notification_campaigns').select('id, title, message, status').eq('id', campaignId).maybeSingle();
      if (!campaign) return response({ error: 'Notification not found' }, 404);

      if (req.method === 'DELETE') {
        if (campaign.status === 'recalled') return response({ success: true });

        const { data: campaignNotifications } = await supabase
          .from('notifications')
          .select('id, profile_id, telegram_message_id')
          .eq('campaign_id', campaignId)
          .not('telegram_message_id', 'is', null);
        const profileIds = (campaignNotifications ?? []).map((notification) => notification.profile_id);
        const { data: profiles } = profileIds.length > 0
          ? await supabase.from('profiles').select('id, tg_id').in('id', profileIds)
          : { data: [] };
        const telegramRecipients = new Map((profiles ?? []).map((profile) => [profile.id, profile.tg_id]));
        let telegramDeletedCount = 0;
        let telegramFailureCount = 0;
        const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
        if (botToken) {
          const telegramApiUrl = `https://api.telegram.org/bot${botToken}/deleteMessage`;
          for (const notification of campaignNotifications ?? []) {
            const tgId = telegramRecipients.get(notification.profile_id);
            if (!tgId || !notification.telegram_message_id) continue;
            const telegramResponse = await fetch(telegramApiUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: tgId, message_id: notification.telegram_message_id }),
            });
            const telegramData = await telegramResponse.json().catch(() => null);
            if (telegramData?.ok) telegramDeletedCount += 1;
            else telegramFailureCount += 1;
          }
        } else {
          telegramFailureCount = campaignNotifications?.length ?? 0;
        }

        const { error } = await supabase.from('notification_campaigns').update({ status: 'recalled', updated_at: new Date().toISOString() }).eq('id', campaignId);
        if (error) return response({ error: 'Could not recall notification' }, 500);
        await supabase.from('notifications').update({ recalled_at: new Date().toISOString() }).eq('campaign_id', campaignId).is('recalled_at', null);
        await supabase.from('notification_audit_log').insert({ campaign_id: campaignId, action: 'recalled', actor_label: 'Admin', old_title: campaign.title, old_message: campaign.message });
        return response({ success: true, telegramDeletedCount, telegramFailureCount });
      }

      const title = body.title?.trim();
      const message = body.message?.trim();
      if (!title || title.length > 120 || !message || message.length > 5000) return response({ error: 'Invalid notification details' }, 400);
      const { error } = await supabase.from('notification_campaigns').update({ title, message, updated_at: new Date().toISOString() }).eq('id', campaignId).eq('status', 'active');
      if (error) return response({ error: 'Could not edit notification' }, 500);
      await supabase.from('notifications').update({ title, message }).eq('campaign_id', campaignId).is('recalled_at', null);

      const { data: campaignNotifications } = await supabase
        .from('notifications')
        .select('profile_id, telegram_message_id')
        .eq('campaign_id', campaignId)
        .not('telegram_message_id', 'is', null)
        .is('recalled_at', null);
      const profileIds = (campaignNotifications ?? []).map((notification) => notification.profile_id);
      const { data: profiles } = profileIds.length > 0
        ? await supabase.from('profiles').select('id, tg_id').in('id', profileIds)
        : { data: [] };
      const telegramRecipients = new Map((profiles ?? []).map((profile) => [profile.id, profile.tg_id]));
      let telegramUpdatedCount = 0;
      let telegramFailureCount = 0;
      const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      if (botToken) {
        const telegramApiUrl = `https://api.telegram.org/bot${botToken}/editMessageText`;
        for (const notification of campaignNotifications ?? []) {
          const tgId = telegramRecipients.get(notification.profile_id);
          if (!tgId || !notification.telegram_message_id) continue;
          const telegramResponse = await fetch(telegramApiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: tgId,
              message_id: notification.telegram_message_id,
              text: `<b>${escapeTelegramHtml(title)}</b>\n\n${escapeTelegramHtml(message)}`,
              parse_mode: 'HTML',
              reply_markup: {
                inline_keyboard: [[
                  { text: 'Open Mintrix', web_app: { url: 'https://mintrix-preview.pages.dev' } },
                ]],
              },
            }),
          });
          const telegramData = await telegramResponse.json().catch(() => null);
          if (telegramData?.ok) telegramUpdatedCount += 1;
          else telegramFailureCount += 1;
        }
      } else {
        telegramFailureCount = campaignNotifications?.length ?? 0;
      }

      await supabase.from('notification_audit_log').insert({ campaign_id: campaignId, action: 'edited', actor_label: 'Admin', old_title: campaign.title, old_message: campaign.message, new_title: title, new_message: message });
      return response({ success: true, telegramUpdatedCount, telegramFailureCount });
    }

    return response({ error: 'Method not allowed' }, 405);
  } catch (error) {
    console.error('manage-notifications error:', error);
    return response({ error: 'Request could not be completed' }, 500);
  }
});
