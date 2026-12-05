const STORAGE_KEY = 'aurevix.admin.pendingNotificationSend';

export type PendingNotificationSend = {
  key: string;
  sendId: string;
  campaignId: string | null;
  nextCursor: string | null;
  completedBatches: number;
  totalBatches: number | null;
  recipientCount: number;
  telegramSentCount: number;
  telegramFailureCount: number;
};

export function buildNotificationSendKey(params: {
  targetType: 'all' | 'specific';
  deliveryChannel: 'both' | 'bot' | 'chat';
  title: string;
  message: string;
}): string {
  return JSON.stringify([
    params.targetType,
    params.deliveryChannel,
    params.title.trim(),
    params.message.trim(),
  ]);
}

export function loadPendingNotificationSend(): PendingNotificationSend | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object'
      && parsed !== null
      && typeof (parsed as PendingNotificationSend).key === 'string'
      && typeof (parsed as PendingNotificationSend).sendId === 'string'
    ) {
      const candidate = parsed as Partial<PendingNotificationSend>;
      return {
        key: candidate.key!,
        sendId: candidate.sendId!,
        campaignId: typeof candidate.campaignId === 'string' ? candidate.campaignId : null,
        nextCursor: typeof candidate.nextCursor === 'string' ? candidate.nextCursor : null,
        completedBatches: typeof candidate.completedBatches === 'number' && candidate.completedBatches >= 0
          ? candidate.completedBatches
          : 0,
        totalBatches: typeof candidate.totalBatches === 'number' && candidate.totalBatches > 0
          ? candidate.totalBatches
          : null,
        recipientCount: typeof candidate.recipientCount === 'number' && candidate.recipientCount >= 0
          ? candidate.recipientCount
          : 0,
        telegramSentCount: typeof candidate.telegramSentCount === 'number' && candidate.telegramSentCount >= 0
          ? candidate.telegramSentCount
          : 0,
        telegramFailureCount: typeof candidate.telegramFailureCount === 'number' && candidate.telegramFailureCount >= 0
          ? candidate.telegramFailureCount
          : 0,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function savePendingNotificationSend(pending: PendingNotificationSend): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
  } catch {
    // Storage unavailable: retries fall back to in-memory protection only.
  }
}

export function clearPendingNotificationSend(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
