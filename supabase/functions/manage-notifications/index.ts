import {
  corsPreflightResponse,
  createJsonResponder,
  escapeHtml,
  fetchWithTimeout,
  getAppUrl,
  getServiceSupabaseClient,
  isAdminAuthorized,
  isUuid,
  normalizeClientTimeZone,
  runWithConcurrency,
  sanitizePostgrestSearch,
  verifyTelegramInitDataHmac,
} from '../_shared/config.ts';

const allowedTypes = new Set(['info', 'success', 'reward', 'support']);

type NotificationRecipient = { id: string; tg_id: number | null };

type AnnouncementBody = {
  title?: string;
  message?: string;
  type?: string;
  targetType?: 'all' | 'specific';
  targetProfileId?: string;
  deliveryChannel?: 'both' | 'bot' | 'chat';
};

async function verifyTelegramInitData(initData: string): Promise<{ id: number } | null> {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken || !initData) return null;
  return verifyTelegramInitDataHmac(initData, botToken);
}

async function getServiceClient() {
  return getServiceSupabaseClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

function validateAnnouncement(body: AnnouncementBody | null) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const type = body.type ?? 'info';
  if (!title || title.length > 120 || !message || message.length > 5000) return null;
  if (!allowedTypes.has(type)) return null;
  if (body.targetType !== 'all' && body.targetType !== 'specific') return null;
  if (body.targetType === 'specific' && !isUuid(body.targetProfileId)) return null;
  const deliveryChannel = body.deliveryChannel ?? 'both';
  if (deliveryChannel !== 'both' && deliveryChannel !== 'bot' && deliveryChannel !== 'chat') return null;
  return { title, message, type, targetType: body.targetType, targetProfileId: body.targetProfileId, deliveryChannel };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse(req, 'GET, POST, PATCH, DELETE, OPTIONS', 'X-Admin-Secret');
  const response = createJsonResponder(req, 'GET, POST, PATCH, DELETE, OPTIONS', 'X-Admin-Secret');

  try {
    const supabase = await getServiceClient();
    const url = new URL(req.url);

    const isAdmin = isAdminAuthorized(req);

    if (req.method === 'GET' && isAdmin) {
      if (url.searchParams.get('resource') === 'users') {
        const rawSearch = url.searchParams.get('search')?.trim() ?? '';
        const sanitizedSearch = sanitizePostgrestSearch(rawSearch);
        if (!sanitizedSearch && !isUuid(rawSearch)) return response({ users: [] });
        const filters: string[] = [];
        if (sanitizedSearch) {
          filters.push(`username.ilike.%${sanitizedSearch}%`, `first_name.ilike.%${sanitizedSearch}%`);
        }
        if (/^\d+$/.test(rawSearch)) filters.push(`tg_id.eq.${rawSearch}`);
        if (isUuid(rawSearch)) filters.push(`id.eq.${rawSearch}`);
        if (filters.length === 0) return response({ users: [] });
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

    if (!isAdmin) {
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      const initData = typeof body?.initData === 'string' ? body.initData : '';
      const telegramUser = await verifyTelegramInitData(initData);
      if (!telegramUser) return response({ error: 'Unauthorized' }, 401);
      let hasTimezoneColumn = true;
      let profile: { id: string; timezone?: string | null } | null = null;
      const profileWithTz = await supabase
        .from('profiles')
        .select('id, timezone')
        .eq('tg_id', telegramUser.id)
        .maybeSingle();
      if (profileWithTz.error?.code === '42703') {
        hasTimezoneColumn = false;
        const fallbackProfile = await supabase
          .from('profiles')
          .select('id')
          .eq('tg_id', telegramUser.id)
          .maybeSingle();
        profile = fallbackProfile.data;
      } else {
        profile = profileWithTz.data;
      }
      if (!profile) return response({ error: 'Unauthorized' }, 401);

      const clientTimeZone = normalizeClientTimeZone(body?.timezone);
      if (hasTimezoneColumn && clientTimeZone && profile.timezone !== clientTimeZone) {
        const { error: tzUpdateError } = await supabase
          .from('profiles')
          .update({ timezone: clientTimeZone })
          .eq('id', profile.id);
        if (tzUpdateError && tzUpdateError.code !== '42703') {
          console.error('manage-notifications timezone sync failed:', tzUpdateError.code ?? tzUpdateError.message);
        }
      }

      if (req.method === 'POST') {
        if (body?.action === 'read') {
          if (!isUuid(body.notificationId)) return response({ error: 'Invalid notification' }, 400);
          const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', body.notificationId).eq('profile_id', profile.id);
          if (error) return response({ error: 'Could not update notification' }, 500);
          return response({ success: true });
        }
        if (body?.action === 'read_all') {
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
        const notificationId = body?.notificationId;
        if (!isUuid(notificationId)) return response({ error: 'Invalid notification' }, 400);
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
      const body = await req.json().catch(() => null) as AnnouncementBody | null;
      const announcement = validateAnnouncement(body);
      if (!announcement) return response({ error: 'Invalid notification details' }, 400);

      let recipients: NotificationRecipient[] = [];
      if (announcement.targetType === 'specific') {
        const { data: target } = await supabase.from('profiles').select('id, tg_id').eq('id', announcement.targetProfileId).maybeSingle();
        if (!target) return response({ error: 'Target user not found' }, 404);
        recipients = [target];
      } else {
        const PAGE_SIZE = 1000;
        let offset = 0;
        while (true) {
          const { data: profiles, error } = await supabase
            .from('profiles')
            .select('id, tg_id')
            .order('id', { ascending: true })
            .range(offset, offset + PAGE_SIZE - 1);
          if (error) return response({ error: 'Could not load recipients' }, 500);
          const batch = (profiles ?? []) as NotificationRecipient[];
          recipients.push(...batch);
          if (batch.length < PAGE_SIZE) break;
          offset += PAGE_SIZE;
        }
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
      const notificationRows: { id: string; profile_id: string }[] = [];
      const INSERT_BATCH_SIZE = 500;
      for (let i = 0; i < rows.length; i += INSERT_BATCH_SIZE) {
        const chunk = rows.slice(i, i + INSERT_BATCH_SIZE);
        const { data: insertedNotifications, error: insertError } = await supabase
          .from('notifications')
          .insert(chunk)
          .select('id, profile_id');
        if (insertError) return response({ error: 'Could not deliver notification' }, 500);
        if (insertedNotifications) notificationRows.push(...insertedNotifications);
      }
      const notificationIdByProfileId = new Map(notificationRows.map((row) => [row.profile_id, row.id]));

      let telegramSentCount = 0;
      let telegramFailureCount = 0;
      const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      const appUrl = getAppUrl();
      if (announcement.deliveryChannel !== 'bot' && botToken) {
        const telegramApiUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
        const eligibleRecipients = recipients.filter((recipient) => Boolean(recipient.tg_id));
        const TELEGRAM_PACE_SIZE = 20;
        for (let i = 0; i < eligibleRecipients.length; i += TELEGRAM_PACE_SIZE) {
          const chunk = eligibleRecipients.slice(i, i + TELEGRAM_PACE_SIZE);
          await runWithConcurrency(chunk, 10, async (recipient) => {
            try {
              const telegramResponse = await fetchWithTimeout(telegramApiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  chat_id: recipient.tg_id,
                  text: `<b>${escapeHtml(announcement.title)}</b>\n\n${escapeHtml(announcement.message)}`,
                  parse_mode: 'HTML',
                  ...(appUrl ? {
                    reply_markup: {
                      inline_keyboard: [[
                        { text: 'Open AUREVIX', web_app: { url: appUrl } },
                      ]],
                    },
                  } : {}),
                }),
              }, 8000);
              const telegramData = await telegramResponse.json().catch(() => null);
              if (telegramData?.ok) {
                telegramSentCount += 1;
                const notificationId = notificationIdByProfileId.get(recipient.id);
                const telegramMessageId = telegramData.result?.message_id;
                if (notificationId && typeof telegramMessageId === 'number') {
                  await supabase.from('notifications').update({ telegram_message_id: telegramMessageId }).eq('id', notificationId);
                }
              } else {
                telegramFailureCount += 1;
              }
            } catch {
              telegramFailureCount += 1;
            }
          });
          if (i + TELEGRAM_PACE_SIZE < eligibleRecipients.length) {
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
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

    if ((req.method === 'PATCH' || req.method === 'DELETE') && isAdmin) {
      const body = await req.json().catch(() => null) as { campaignId?: unknown; title?: unknown; message?: unknown } | null;
      const campaignId = body?.campaignId;
      if (!isUuid(campaignId)) return response({ error: 'Invalid notification' }, 400);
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
          await runWithConcurrency(campaignNotifications ?? [], 10, async (notification) => {
            const tgId = telegramRecipients.get(notification.profile_id);
            if (!tgId || !notification.telegram_message_id) return;
            try {
              const telegramResponse = await fetchWithTimeout(telegramApiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: tgId, message_id: notification.telegram_message_id }),
              }, 8000);
              const telegramData = await telegramResponse.json().catch(() => null);
              if (telegramData?.ok) telegramDeletedCount += 1;
              else telegramFailureCount += 1;
            } catch {
              telegramFailureCount += 1;
            }
          });
        } else {
          telegramFailureCount = campaignNotifications?.length ?? 0;
        }

        const { error } = await supabase.from('notification_campaigns').update({ status: 'recalled', updated_at: new Date().toISOString() }).eq('id', campaignId);
        if (error) return response({ error: 'Could not recall notification' }, 500);
        await supabase.from('notifications').update({ recalled_at: new Date().toISOString() }).eq('campaign_id', campaignId).is('recalled_at', null);
        await supabase.from('notification_audit_log').insert({ campaign_id: campaignId, action: 'recalled', actor_label: 'Admin', old_title: campaign.title, old_message: campaign.message });
        return response({ success: true, telegramDeletedCount, telegramFailureCount });
      }

      const title = typeof body?.title === 'string' ? body.title.trim() : '';
      const message = typeof body?.message === 'string' ? body.message.trim() : '';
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
      const appUrl = getAppUrl();
      if (botToken) {
        const telegramApiUrl = `https://api.telegram.org/bot${botToken}/editMessageText`;
        await runWithConcurrency(campaignNotifications ?? [], 10, async (notification) => {
          const tgId = telegramRecipients.get(notification.profile_id);
          if (!tgId || !notification.telegram_message_id) return;
          try {
            const telegramResponse = await fetchWithTimeout(telegramApiUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: tgId,
                message_id: notification.telegram_message_id,
                text: `<b>${escapeHtml(title)}</b>\n\n${escapeHtml(message)}`,
                parse_mode: 'HTML',
                ...(appUrl ? {
                  reply_markup: {
                    inline_keyboard: [[
                      { text: 'Open AUREVIX', web_app: { url: appUrl } },
                    ]],
                  },
                } : {}),
              }),
            }, 8000);
            const telegramData = await telegramResponse.json().catch(() => null);
            if (telegramData?.ok) telegramUpdatedCount += 1;
            else telegramFailureCount += 1;
          } catch {
            telegramFailureCount += 1;
          }
        });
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
