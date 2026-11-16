const STORAGE_KEY = 'mintrix.admin.pendingBonusSend';

export type PendingBonusSend = { key: string; sendId: string };

export function loadPendingBonusSend(): PendingBonusSend | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' && parsed !== null &&
      typeof (parsed as PendingBonusSend).key === 'string' &&
      typeof (parsed as PendingBonusSend).sendId === 'string'
    ) {
      return parsed as PendingBonusSend;
    }
    return null;
  } catch {
    return null;
  }
}

export function savePendingBonusSend(pending: PendingBonusSend): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
  } catch {
    // Storage unavailable: retries then fall back to in-memory protection only.
  }
}

export function clearPendingBonusSend(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
