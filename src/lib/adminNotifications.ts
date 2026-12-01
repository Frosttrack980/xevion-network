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

type AdminResponse = {
  campaigns?: NotificationCampaign[];
  users?: AdminNotificationUser[];
  recipientCount?: number;
  telegramSentCount?: number;
  telegramFailureCount?: number;
  telegramDeletedCount?: number;
  telegramUpdatedCount?: number;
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

export async function sendNotificationCampaign(input: {
  title: string;
  message: string;
  type: string;
  targetType: 'all' | 'specific';
  targetProfileId?: string;
  deliveryChannel: 'both' | 'bot' | 'chat';
}): Promise<{ recipientCount: number; telegramSentCount: number; telegramFailureCount: number; error: string | null }> {
  const result = await request('', { method: 'POST', body: JSON.stringify(input) });
  return {
    recipientCount: result.data?.recipientCount ?? 0,
    telegramSentCount: result.data?.telegramSentCount ?? 0,
    telegramFailureCount: result.data?.telegramFailureCount ?? 0,
    error: result.error,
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
