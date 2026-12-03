import type { ActionConfiguration } from '@tonconnect/ui-react';

export const WALLET_CONNECT_PENDING_KEY = 'aurevix_wallet_connect_pending';
export const WALLET_CONNECT_PENDING_TTL_MS = 5 * 60 * 1000;

export function buildTonConnectActionsConfiguration({
  telegramBotUsername,
  inTelegram,
}: {
  telegramBotUsername?: string | null;
  inTelegram: boolean;
}): ActionConfiguration {
  const handle = typeof telegramBotUsername === 'string'
    ? telegramBotUsername.trim().replace(/^@+/, '')
    : '';
  if (inTelegram && handle && /^[A-Za-z0-9_]{3,64}$/.test(handle)) {
    return {
      returnStrategy: 'back',
      twaReturnUrl: `https://t.me/${handle}` as `${string}://${string}`,
    };
  }
  return {
    returnStrategy: 'back',
  };
}

export function resolveWalletErrorMessage(
  walletError: string | null | undefined,
  walletInUseText: string,
): string | null {
  if (!walletError) return null;
  const trimmed = walletError.trim();
  if (!trimmed) return null;
  if (/already connected to another|wallet_in_use/i.test(trimmed)) {
    return walletInUseText;
  }
  return trimmed;
}

export function serializePendingWalletConnect(profileId: string, nowMs = Date.now()): string {
  return JSON.stringify({ profileId, requestedAt: nowMs });
}

export function hasMatchingPendingWalletConnect(
  raw: string | null | undefined,
  profileId: string | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!raw || !profileId) return false;
  try {
    const parsed = JSON.parse(raw) as { profileId?: unknown; requestedAt?: unknown } | null;
    if (!parsed || parsed.profileId !== profileId || typeof parsed.requestedAt !== 'number') {
      return false;
    }
    return parsed.requestedAt <= nowMs + 60_000 && nowMs - parsed.requestedAt <= WALLET_CONNECT_PENDING_TTL_MS;
  } catch {
    return false;
  }
}
