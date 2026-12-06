import {
  buildNotificationEventKey,
  computeRemainingPaceDelayMs,
  corsPreflightResponse,
  createJsonResponder,
  escapeHtml,
  fetchWithTimeout,
  formatAnnouncementTelegramPayload,
  getAppUrl,
  getServiceSupabaseClient,
  isAdminAuthorized,
  isUtcAliasTimeZone,
  isUuid,
  normalizeClientTimeZone,
  NOTIFICATION_BATCH_SIZE,
  NOTIFICATION_TELEGRAM_CONCURRENCY,
  NOTIFICATION_TELEGRAM_PACE_MS,
  NOTIFICATION_TELEGRAM_PACE_SIZE,
  parseRetryAfterMs,
  partitionNotificationBatchRecipients,
  runWithConcurrency,
  sanitizePostgrestSearch,
  sliceKeysetBatchPage,
  scheduleBackgroundTask,
  syncBonusSpinTelegramMessagesForProfile,
  verifyTelegramInitDataHmac,
} from '../_shared/config.ts';

const allowedTypes = new Set(['info', 'success', 'reward', 'support']);

type NotificationRecipient = { id: string; tg_id: number | null; notifications_enabled?: boolean | null };
type ExistingNotificationRow = { id: string; profile_id: string; telegram_message_id: number | null };

type AnnouncementBody = {
  title?: string;
  message?: string;
  type?: string;
  targetType?: 'all' | 'specific';
  targetProfileId?: string;
  deliveryChannel?: 'both' | 'bot' | 'chat';
  allMembers?: boolean;
  afterId?: string | null;
  sendId?: string;
  batchKey?: string;
  campaignId?: string;
};

type ValidatedAnnouncement = {
  title: string;
  message: string;
  type: string;
  targetType: 'all' | 'specific';
  targetProfileId?: string;
  deliveryChannel: 'both' | 'bot' | 'chat';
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
      const shouldPreserveExistingNonUtc =
        Boolean(clientTimeZone && isUtcAliasTimeZone(clientTimeZone)) &&
        typeof profile.timezone === 'string' &&
        profile.timezone.trim() !== '' &&
        !isUtcAliasTimeZone(profile.timezone);
      if (hasTimezoneColumn && clientTimeZone && !shouldPreserveExistingNonUtc && profile.timezone !== clientTimeZone) {
        const { error: tzUpdateError } = await supabase
          .from('profiles')
          .update({ timezone: clientTimeZone })
          .eq('id', profile.id);
        if (tzUpdateError && tzUpdateError.code !== '42703') {
          console.error('manage-notifications timezone sync failed:', tzUpdateError.code ?? tzUpdateError.message);
        } else if (!tzUpdateError) {
          scheduleBackgroundTask(
            syncBonusSpinTelegramMessagesForProfile({
              supabase,
              botToken: Deno.env.get('TELEGRAM_BOT_TOKEN'),
              appUrl: getAppUrl(),
              profileId: profile.id,
              tgId: telegramUser.id,
              targetTimeZone: clientTimeZone,
            }),
          );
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

type ServiceClient = ReturnType<typeof getServiceSupabaseClient>;

async function resolveOrCreateNotificationCampaign(
  supabase: ServiceClient,
  announcement: ValidatedAnnouncement,
  sendId: string,
  requestedCampaignId: string | null,
): Promise<{ campaignId: string; created: boolean } | { error: string; status: number }> {
  if (requestedCampaignId) {
    const { data: existing, error } = await supabase
      .from('notification_campaigns')
      .select('id')
      .eq('id', requestedCampaignId)
      .maybeSingle();
    if (error) return { error: 'Could not load notification campaign', status: 500 };
    if (!existing) return { error: 'Notification campaign not found', status: 404 };
    return { campaignId: existing.id, created: false };
  }

  let hasSendIdColumn = true;
  if (sendId) {
    const lookup = await supabase
      .from('notification_campaigns')
      .select('id')
      .eq('send_id', sendId)
      .maybeSingle();
    if (lookup.error?.code === '42703') {
      hasSendIdColumn = false;
    } else if (lookup.error) {
      return { error: 'Could not resolve notification campaign', status: 500 };
    } else if (lookup.data) {
      return { campaignId: lookup.data.id, created: false };
    }
  }

  const basePayload = {
    title: announcement.title,
    message: announcement.message,
    type: announcement.type,
    target_type: announcement.targetType,
    target_profile_id: announcement.targetProfileId ?? null,
    recipient_count: 0,
    sender_label: 'Admin',
    delivery_channel: announcement.deliveryChannel,
  };

  let insertedId: string | null = null;
  if (hasSendIdColumn && sendId) {
    const insertWithSendId = await supabase
      .from('notification_campaigns')
      .insert({ ...basePayload, send_id: sendId })
      .select('id')
      .maybeSingle();
    if (insertWithSendId.error?.code === '23505') {
      const winner = await supabase
        .from('notification_campaigns')
        .select('id')
        .eq('send_id', sendId)
        .maybeSingle();
      if (winner.data) return { campaignId: winner.data.id, created: false };
      return { error: 'Could not save notification', status: 500 };
    }
    if (insertWithSendId.error?.code === '42703') {
      hasSendIdColumn = false;
    } else if (insertWithSendId.error || !insertWithSendId.data) {
      return { error: 'Could not save notification', status: 500 };
    } else {
      insertedId = insertWithSendId.data.id;
    }
  }

  if (!insertedId) {
    const fallbackInsert = await supabase
      .from('notification_campaigns')
      .insert(basePayload)
      .select('id')
      .maybeSingle();
    if (fallbackInsert.error || !fallbackInsert.data) {
      return { error: 'Could not save notification', status: 500 };
    }
    insertedId = fallbackInsert.data.id;
  }

  await supabase.from('notification_audit_log').insert({
    campaign_id: insertedId,
    action: 'sent',
    actor_label: 'Admin',
    new_title: announcement.title,
    new_message: announcement.message,
  });

  return { campaignId: insertedId, created: true };
}

async function ensureBatchNotificationRows(
  supabase: ServiceClient,
  campaignId: string,
  announcement: ValidatedAnnouncement,
  recipients: readonly NotificationRecipient[],
): Promise<{
  existingRows: ExistingNotificationRow[];
  newlyInsertedCount: number;
  error: string | null;
}> {
  if (recipients.length === 0) {
    return { existingRows: [], newlyInsertedCount: 0, error: null };
  }
  const profileIds = recipients.map((recipient) => recipient.id);
  const { data: beforeRows, error: beforeError } = await supabase
    .from('notifications')
    .select('id, profile_id, telegram_message_id')
    .eq('campaign_id', campaignId)
    .in('profile_id', profileIds);
  if (beforeError) {
    return { existingRows: [], newlyInsertedCount: 0, error: 'Could not check notification recipients' };
  }

  const initialExisting = (beforeRows ?? []) as ExistingNotificationRow[];
  const initialPartition = partitionNotificationBatchRecipients(
    recipients,
    initialExisting,
    announcement.deliveryChannel,
  );

  if (initialPartition.missingProfileIds.length === 0) {
    return { existingRows: initialExisting, newlyInsertedCount: 0, error: null };
  }

  const rowsToInsert = initialPartition.missingProfileIds.map((profileId) => ({
    profile_id: profileId,
    title: announcement.title,
    message: announcement.message,
    type: announcement.type,
    campaign_id: campaignId,
    delivery_channel: announcement.deliveryChannel,
    event_key: buildNotificationEventKey(campaignId, profileId),
  }));

  const { data: insertedRows, error: insertError } = await supabase
    .from('notifications')
    .insert(rowsToInsert)
    .select('id, profile_id, telegram_message_id');

  if (!insertError) {
    const inserted = (insertedRows ?? []) as ExistingNotificationRow[];
    return {
      existingRows: [...initialExisting, ...inserted],
      newlyInsertedCount: inserted.length,
      error: null,
    };
  }

  // Handle concurrent duplicate race gracefully: insert row-by-row ignoring 23505, then re-query.
  if (insertError.code === '23505') {
    let insertedCount = 0;
    for (const row of rowsToInsert) {
      const { error: singleError } = await supabase.from('notifications').insert(row);
      if (!singleError) {
        insertedCount += 1;
      } else if (singleError.code !== '23505') {
        return { existingRows: [], newlyInsertedCount: 0, error: 'Could not deliver notification' };
      }
    }
    const { data: afterRows, error: afterError } = await supabase
      .from('notifications')
      .select('id, profile_id, telegram_message_id')
      .eq('campaign_id', campaignId)
      .in('profile_id', profileIds);
    if (afterError) {
      return { existingRows: [], newlyInsertedCount: 0, error: 'Could not deliver notification' };
    }
    return {
      existingRows: (afterRows ?? []) as ExistingNotificationRow[],
      newlyInsertedCount: insertedCount,
      error: null,
    };
  }

  return { existingRows: [], newlyInsertedCount: 0, error: 'Could not deliver notification' };
}

async function fetchAllCampaignNotificationsForTelegram(
  supabase: ServiceClient,
  campaignId: string,
  onlyActive: boolean,
): Promise<Array<{ id: string; profile_id: string; telegram_message_id: number | null }>> {
  const PAGE_SIZE = 1000;
  const rows: Array<{ id: string; profile_id: string; telegram_message_id: number | null }> = [];
  let offset = 0;
  while (true) {
    let query = supabase
      .from('notifications')
      .select('id, profile_id, telegram_message_id')
      .eq('campaign_id', campaignId)
      .not('telegram_message_id', 'is', null);
    if (onlyActive) {
      query = query.is('recalled_at', null);
    }
    const { data, error } = await query
      .order('id', { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = (data ?? []) as Array<{ id: string; profile_id: string; telegram_message_id: number | null }>;
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return rows;
}

async function fetchProfileTgIdsMap(
  supabase: ServiceClient,
  profileIds: readonly string[],
): Promise<Map<string, number | null>> {
  const uniqueIds = [...new Set(profileIds.filter(Boolean))];
  const map = new Map<string, number | null>();
  for (let i = 0; i < uniqueIds.length; i += 200) {
    const chunk = uniqueIds.slice(i, i + 200);
    const { data, error } = await supabase
      .from('profiles')
      .select('id, tg_id')
      .in('id', chunk);
    if (error) throw error;
    for (const profile of data ?? []) {
      map.set(profile.id as string, (profile.tg_id as number | null) ?? null);
    }
  }
  return map;
}

async function sendAnnouncementTelegramMessages(
  supabase: ServiceClient,
  announcement: Pick<ValidatedAnnouncement, 'title' | 'message'>,
  deliveries: readonly { recipient: NotificationRecipient; notificationId?: string }[],
  botToken: string,
  appUrl: string | null,
): Promise<{ telegramSentCount: number; telegramFailureCount: number }> {
  let telegramSentCount = 0;
  let telegramFailureCount = 0;
  const telegramApiUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const payload = formatAnnouncementTelegramPayload({
    title: announcement.title,
    message: announcement.message,
    appUrl,
  });

  for (let i = 0; i < deliveries.length; i += NOTIFICATION_TELEGRAM_PACE_SIZE) {
    const chunkStartedAt = Date.now();
    const chunk = deliveries.slice(i, i + NOTIFICATION_TELEGRAM_PACE_SIZE);
    await runWithConcurrency(chunk, NOTIFICATION_TELEGRAM_CONCURRENCY, async ({ recipient, notificationId }) => {
      if (!recipient.tg_id || recipient.notifications_enabled === false) return;
      const post = () => fetchWithTimeout(telegramApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: recipient.tg_id,
          ...payload,
        }),
      }, 8000);

      try {
        let telegramResponse = await post();
        let telegramData = await telegramResponse.json().catch(() => null) as {
          ok?: boolean;
          result?: { message_id?: unknown };
          parameters?: { retry_after?: number };
        } | null;

        if (telegramResponse.status === 429) {
          const retryAfterBody = telegramData?.parameters?.retry_after;
          const waitMs = typeof retryAfterBody === 'number' && Number.isFinite(retryAfterBody) && retryAfterBody > 0
            ? Math.min(Math.max(Math.round(retryAfterBody * 1000), 1000), 5000)
            : Math.min(parseRetryAfterMs(telegramResponse.headers.get('Retry-After'), 1000), 5000);
          await new Promise((resolve) => setTimeout(resolve, waitMs));
          telegramResponse = await post();
          telegramData = await telegramResponse.json().catch(() => null) as typeof telegramData;
        }

        if (telegramData?.ok) {
          telegramSentCount += 1;
          const telegramMessageId = telegramData.result?.message_id;
          if (notificationId && typeof telegramMessageId === 'number') {
            await supabase
              .from('notifications')
              .update({ telegram_message_id: telegramMessageId })
              .eq('id', notificationId);
          }
        } else {
          telegramFailureCount += 1;
        }
      } catch {
        telegramFailureCount += 1;
      }
    });

    if (i + NOTIFICATION_TELEGRAM_PACE_SIZE < deliveries.length) {
      const remainingDelayMs = computeRemainingPaceDelayMs(
        Date.now() - chunkStartedAt,
        NOTIFICATION_TELEGRAM_PACE_MS,
      );
      if (remainingDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, remainingDelayMs));
      }
    }
  }

  return { telegramSentCount, telegramFailureCount };
}

    if (req.method === 'POST') {
      const body = await req.json().catch(() => null) as AnnouncementBody | null;
      const announcement = validateAnnouncement(body);
      if (!announcement) return response({ error: 'Invalid notification details' }, 400);

      // Batched keyset-paginated delivery for All users broadcasts (mirrors Bonus Spins batching)
      if (announcement.targetType === 'all' && body?.allMembers === true) {
        const sendId = typeof body.sendId === 'string' ? body.sendId.trim() : '';
        if (!sendId || sendId.length > 200) {
          return response({ error: 'Send identifier is required' }, 400);
        }
        let afterId: string | null = null;
        if (body.afterId !== undefined && body.afterId !== null && body.afterId !== '') {
          if (!isUuid(body.afterId)) {
            return response({ error: 'Invalid cursor identifier' }, 400);
          }
          afterId = body.afterId.trim();
        }
        let requestedCampaignId: string | null = null;
        if (body.campaignId !== undefined && body.campaignId !== null && body.campaignId !== '') {
          if (!isUuid(body.campaignId)) {
            return response({ error: 'Invalid campaign identifier' }, 400);
          }
          requestedCampaignId = body.campaignId.trim();
        }

        const campaignResolution = await resolveOrCreateNotificationCampaign(
          supabase,
          announcement,
          sendId,
          requestedCampaignId,
        );
        if ('error' in campaignResolution) {
          return response({ error: campaignResolution.error }, campaignResolution.status);
        }
        const { campaignId } = campaignResolution;

        let totalRecipientsEstimate: number | null = null;
        if (afterId === null) {
          const { count } = await supabase
            .from('profiles')
            .select('id', { count: 'exact', head: true });
          if (typeof count === 'number') totalRecipientsEstimate = count;
        }

        const runBatchProfileQuery = async (includeNotifPref: boolean) => {
          let query = supabase
            .from('profiles')
            .select(includeNotifPref ? 'id, tg_id, notifications_enabled' : 'id, tg_id')
            .order('id', { ascending: true })
            .limit(NOTIFICATION_BATCH_SIZE + 1);
          if (afterId !== null) {
            query = query.gt('id', afterId);
          }
          return await query;
        };
        let batchProfilesRes = await runBatchProfileQuery(true);
        if (batchProfilesRes.error?.code === '42703') {
          batchProfilesRes = await runBatchProfileQuery(false);
        }
        if (batchProfilesRes.error) {
          return response({ error: 'Could not load recipients' }, 500);
        }

        const { rows: recipients, hasMore, nextCursor } = sliceKeysetBatchPage(
          (batchProfilesRes.data ?? []) as NotificationRecipient[],
          NOTIFICATION_BATCH_SIZE,
        );

        if (recipients.length === 0) {
          const { count: totalCampaignRecipientCount } = await supabase
            .from('notifications')
            .select('id', { count: 'exact', head: true })
            .eq('campaign_id', campaignId);
          return response({
            success: true,
            campaignId,
            recipientCount: 0,
            totalCampaignRecipientCount: typeof totalCampaignRecipientCount === 'number' ? totalCampaignRecipientCount : 0,
            duplicateCount: 0,
            telegramSentCount: 0,
            telegramFailureCount: 0,
            totalRecipientsEstimate,
            hasMore: false,
            nextCursor: null,
          });
        }

        const { existingRows, newlyInsertedCount, error: batchInsertError } = await ensureBatchNotificationRows(
          supabase,
          campaignId,
          announcement,
          recipients,
        );
        if (batchInsertError) {
          return response({ error: batchInsertError }, 500);
        }

        const {
          telegramRecipientsToSend,
          skippedAlreadyDeliveredCount,
        } = partitionNotificationBatchRecipients(
          recipients,
          existingRows,
          announcement.deliveryChannel,
        );
        const enabledTelegramRecipients = telegramRecipientsToSend.filter(
          (delivery) => delivery.recipient.notifications_enabled !== false,
        );

        let telegramSentCount = 0;
        let telegramFailureCount = 0;
        const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
        const appUrl = getAppUrl();

        if (announcement.deliveryChannel !== 'bot' && botToken) {
          const telegramResult = await sendAnnouncementTelegramMessages(
            supabase,
            announcement,
            enabledTelegramRecipients,
            botToken,
            appUrl,
          );
          telegramSentCount = telegramResult.telegramSentCount;
          telegramFailureCount = telegramResult.telegramFailureCount;
        } else if (announcement.deliveryChannel !== 'bot') {
          telegramFailureCount = enabledTelegramRecipients.length;
        }

        const { count: totalCampaignRecipientCount } = await supabase
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('campaign_id', campaignId);
        if (typeof totalCampaignRecipientCount === 'number') {
          await supabase
            .from('notification_campaigns')
            .update({
              recipient_count: totalCampaignRecipientCount,
              updated_at: new Date().toISOString(),
            })
            .eq('id', campaignId);
        }

        return response({
          success: true,
          campaignId,
          recipientCount: newlyInsertedCount,
          totalCampaignRecipientCount: typeof totalCampaignRecipientCount === 'number'
            ? totalCampaignRecipientCount
            : recipients.length,
          duplicateCount: skippedAlreadyDeliveredCount,
          telegramSentCount,
          telegramFailureCount,
          totalRecipientsEstimate,
          hasMore,
          nextCursor,
        });
      }

      let recipients: NotificationRecipient[] = [];
      if (announcement.targetType === 'specific') {
        let targetRes = await supabase
          .from('profiles')
          .select('id, tg_id, notifications_enabled')
          .eq('id', announcement.targetProfileId)
          .maybeSingle();
        if (targetRes.error?.code === '42703') {
          targetRes = await supabase
            .from('profiles')
            .select('id, tg_id')
            .eq('id', announcement.targetProfileId)
            .maybeSingle();
        }
        if (targetRes.error) return response({ error: 'Could not load recipient' }, 500);
        if (!targetRes.data) return response({ error: 'Target user not found' }, 404);
        recipients = [targetRes.data as NotificationRecipient];
      } else {
        const PAGE_SIZE = 1000;
        let offset = 0;
        let includeNotifPref = true;
        while (true) {
          const { data: profiles, error } = await supabase
            .from('profiles')
            .select(includeNotifPref ? 'id, tg_id, notifications_enabled' : 'id, tg_id')
            .order('id', { ascending: true })
            .range(offset, offset + PAGE_SIZE - 1);
          if (error?.code === '42703' && includeNotifPref) {
            includeNotifPref = false;
            continue;
          }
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

      const rows = profileIds.map((profileId) => ({
        profile_id: profileId,
        title: announcement.title,
        message: announcement.message,
        type: announcement.type,
        campaign_id: campaign.id,
        delivery_channel: announcement.deliveryChannel,
        event_key: buildNotificationEventKey(campaign.id, profileId),
      }));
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
        const eligibleDeliveries = recipients
          .filter((recipient) => Boolean(recipient.tg_id) && recipient.notifications_enabled !== false)
          .map((recipient) => ({
            recipient,
            notificationId: notificationIdByProfileId.get(recipient.id),
          }));
        const telegramResult = await sendAnnouncementTelegramMessages(
          supabase,
          announcement,
          eligibleDeliveries,
          botToken,
          appUrl,
        );
        telegramSentCount = telegramResult.telegramSentCount;
        telegramFailureCount = telegramResult.telegramFailureCount;
      } else if (announcement.deliveryChannel !== 'bot') {
        telegramFailureCount = recipients.filter(
          (recipient) => Boolean(recipient.tg_id) && recipient.notifications_enabled !== false,
        ).length;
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

        const campaignNotifications = await fetchAllCampaignNotificationsForTelegram(supabase, campaignId, false);
        const telegramRecipients = await fetchProfileTgIdsMap(
          supabase,
          campaignNotifications.map((notification) => notification.profile_id),
        );
        let telegramDeletedCount = 0;
        let telegramFailureCount = 0;
        const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
        if (botToken) {
          const telegramApiUrl = `https://api.telegram.org/bot${botToken}/deleteMessage`;
          await runWithConcurrency(campaignNotifications, 10, async (notification) => {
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
          telegramFailureCount = campaignNotifications.length;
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

      const campaignNotifications = await fetchAllCampaignNotificationsForTelegram(supabase, campaignId, true);
      const telegramRecipients = await fetchProfileTgIdsMap(
        supabase,
        campaignNotifications.map((notification) => notification.profile_id),
      );
      let telegramUpdatedCount = 0;
      let telegramFailureCount = 0;
      const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
      const appUrl = getAppUrl();
      if (botToken) {
        const telegramApiUrl = `https://api.telegram.org/bot${botToken}/editMessageText`;
        await runWithConcurrency(campaignNotifications, 10, async (notification) => {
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
            const telegramDescription = typeof telegramData?.description === 'string' ? telegramData.description.toLowerCase() : '';
            if (telegramData?.ok || telegramDescription.includes('message is not modified')) telegramUpdatedCount += 1;
            else telegramFailureCount += 1;
          } catch {
            telegramFailureCount += 1;
          }
        });
      } else {
        telegramFailureCount = campaignNotifications.length;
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
