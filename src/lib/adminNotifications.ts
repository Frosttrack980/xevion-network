import { getAdminSecret } from '@/lib/adminApi';

type AdminNotificationUser = {
  id: string;
  username: string | null;
  first_name: string | null;
  tg_id: number;
};

export type NotificationCampaign = {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'reward' | 'support';
  target_type: 'all' | 'specific';
  target_profile_id: string | null;
  delivery_channel: 'both' | 'bot' | 'chat';
  recipient_count: number;
  sender_label: string;
  status: 'active' | 'recalled';
  created_at: string;
  updated_at: string;
  target_profile?: Pick<AdminNotificationUser, 'username' | 'first_name' | 'tg_id'> | null;
};

const functionUrl = `${import.meta.env.VITE_SUPABASE_URL ?? ''}/functions/v1/manage-notifications`;

const NOTIFICATION_CLIENT_BATCH_SIZE = 250;

type AdminResponse = {
  campaigns?: NotificationCampaign[];
  users?: AdminNotificationUser[];
  campaignId?: string;
  recipientCount?: number;
  totalCampaignRecipientCount?: number;
  duplicateCount?: number;
  telegramSentCount?: number;
  telegramFailureCount?: number;
  telegramDeletedCount?: number;
  telegramUpdatedCount?: number;
  totalRecipientsEstimate?: number | null;
  hasMore?: boolean;
  nextCursor?: string | null;
};

async function request(path: string, options: RequestInit = {}): Promise<{ data: AdminResponse | null; error: string | null }> {
  const secret = getAdminSecret();
  if (!secret) return { data: null, error: 'Admin session expired' };
  try {
    const response = await fetch(`${functionUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        'x-admin-secret': secret,
        ...(options.headers ?? {}),
      },
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.error) return { data: null, error: data?.error ?? 'Request could not be completed' };
    return { data, error: null };
  } catch {
    return { data: null, error: 'Request could not be completed' };
  }
}

export async function fetchNotificationCampaigns(): Promise<{ data: NotificationCampaign[]; error: string | null }> {
  const result = await request('');
  return { data: (result.data?.campaigns ?? []) as NotificationCampaign[], error: result.error };
}

export async function searchNotificationUsers(search: string): Promise<{ data: AdminNotificationUser[]; error: string | null }> {
  if (!search.trim()) return { data: [], error: null };
  const result = await request(`?resource=users&search=${encodeURIComponent(search.trim())}`);
  return { data: (result.data?.users ?? []) as AdminNotificationUser[], error: result.error };
}

export type NotificationBatchProgressCounts = {
  campaignId: string | null;
  batchRecipientCount: number;
  totalRecipientCount: number;
  batchTelegramSentCount: number;
  batchTelegramFailureCount: number;
  totalTelegramSentCount: number;
  totalTelegramFailureCount: number;
  duplicateCount: number;
  nextCursor: string | null;
  hasMore: boolean;
  totalBatches: number | null;
};

export type NotificationSendCallbacks = {
  onBatchStart?: (batchNumber: number, totalBatches: number | null) => void;
  onBatchDone?: (batchNumber: number, counts: NotificationBatchProgressCounts) => void;
  onBatchFailed?: (batchNumber: number) => void;
};

export type SendNotificationCampaignOptions = {
  sendId?: string;
  resumeFrom?: {
    campaignId: string | null;
    nextCursor: string | null;
    completedBatches: number;
    totalBatches: number | null;
    recipientCount: number;
    telegramSentCount: number;
    telegramFailureCount: number;
  } | null;
  callbacks?: NotificationSendCallbacks;
};

export async function sendNotificationCampaign(
  input: {
    title: string;
    message: string;
    type: string;
    targetType: 'all' | 'specific';
    targetProfileId?: string;
    deliveryChannel: 'both' | 'bot' | 'chat';
  },
  options: SendNotificationCampaignOptions = {},
): Promise<{
  recipientCount: number;
  telegramSentCount: number;
  telegramFailureCount: number;
  campaignId: string | null;
  error: string | null;
}> {
  if (input.targetType !== 'all') {
    const result = await request('', { method: 'POST', body: JSON.stringify(input) });
    return {
      recipientCount: result.data?.recipientCount ?? 0,
      telegramSentCount: result.data?.telegramSentCount ?? 0,
      telegramFailureCount: result.data?.telegramFailureCount ?? 0,
      campaignId: result.data?.campaignId ?? null,
      error: result.error,
    };
  }

  const sendId = options.sendId ?? crypto.randomUUID();
  const resume = options.resumeFrom;
  let activeCampaignId: string | null = resume?.campaignId ?? null;
  let cursor: string | null = resume?.nextCursor ?? null;
  const startBatchNumber = (resume?.completedBatches ?? 0) + 1;
  let totalBatches: number | null = resume?.totalBatches ?? null;
  let recipientCount = resume?.recipientCount ?? 0;
  let telegramSentCount = resume?.telegramSentCount ?? 0;
  let telegramFailureCount = resume?.telegramFailureCount ?? 0;

  for (let batchNumber = startBatchNumber; ; batchNumber += 1) {
    options.callbacks?.onBatchStart?.(batchNumber, totalBatches);
    const batchKey = `${sendId}:all:${cursor ?? 'start'}`;
    const result = await request('', {
      method: 'POST',
      body: JSON.stringify({
        ...input,
        allMembers: true,
        sendId,
        batchKey,
        campaignId: activeCampaignId ?? undefined,
        afterId: cursor,
      }),
    });

    if (result.error || !result.data) {
      options.callbacks?.onBatchFailed?.(batchNumber);
      return {
        recipientCount,
        telegramSentCount,
        telegramFailureCount,
        campaignId: activeCampaignId,
        error: result.error ?? 'Request could not be completed',
      };
    }

    const batchData = result.data;
    if (typeof batchData.campaignId === 'string') {
      activeCampaignId = batchData.campaignId;
    }
    if (totalBatches === null && typeof batchData.totalRecipientsEstimate === 'number') {
      totalBatches = Math.max(1, Math.ceil(batchData.totalRecipientsEstimate / NOTIFICATION_CLIENT_BATCH_SIZE));
    }

    const batchRecipientCount = batchData.recipientCount ?? 0;
    const batchTelegramSentCount = batchData.telegramSentCount ?? 0;
    const batchTelegramFailureCount = batchData.telegramFailureCount ?? 0;
    const duplicateCount = batchData.duplicateCount ?? 0;
    const hasMore = batchData.hasMore === true;
    const nextCursor = typeof batchData.nextCursor === 'string' ? batchData.nextCursor : null;

    if (totalBatches !== null && hasMore && batchNumber >= totalBatches) {
      totalBatches = batchNumber + 1;
    }
    if (!hasMore && (totalBatches === null || batchNumber > totalBatches)) {
      totalBatches = batchNumber;
    }

    recipientCount = typeof batchData.totalCampaignRecipientCount === 'number'
      ? batchData.totalCampaignRecipientCount
      : recipientCount + batchRecipientCount;
    telegramSentCount += batchTelegramSentCount;
    telegramFailureCount += batchTelegramFailureCount;

    options.callbacks?.onBatchDone?.(batchNumber, {
      campaignId: activeCampaignId,
      batchRecipientCount,
      totalRecipientCount: recipientCount,
      batchTelegramSentCount,
      batchTelegramFailureCount,
      totalTelegramSentCount: telegramSentCount,
      totalTelegramFailureCount: telegramFailureCount,
      duplicateCount,
      nextCursor,
      hasMore,
      totalBatches,
    });

    if (!hasMore || !nextCursor) {
      break;
    }
    cursor = nextCursor;
  }

  return {
    recipientCount,
    telegramSentCount,
    telegramFailureCount,
    campaignId: activeCampaignId,
    error: null,
  };
}

export async function editNotificationCampaign(campaignId: string, title: string, message: string): Promise<{ telegramUpdatedCount: number; telegramFailureCount: number; error: string | null }> {
  const result = await request('', { method: 'PATCH', body: JSON.stringify({ campaignId, title, message }) });
  return {
    telegramUpdatedCount: result.data?.telegramUpdatedCount ?? 0,
    telegramFailureCount: result.data?.telegramFailureCount ?? 0,
    error: result.error,
  };
}

export async function recallNotificationCampaign(campaignId: string): Promise<{ telegramDeletedCount: number; telegramFailureCount: number; error: string | null }> {
  const result = await request('', { method: 'DELETE', body: JSON.stringify({ campaignId }) });
  return {
    telegramDeletedCount: result.data?.telegramDeletedCount ?? 0,
    telegramFailureCount: result.data?.telegramFailureCount ?? 0,
    error: result.error,
  };
}
