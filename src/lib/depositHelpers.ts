import type { DepositVerification } from './supabase';

export type SubmitDepositResult = {
  error: string | null;
  status?: string;
};

type VerifyDepositErrorPayload = {
  error?: unknown;
  message?: unknown;
  status?: unknown;
};

const UNCERTAIN_HTTP_STATUSES = new Set([408, 502, 504]);

function fallbackMessageForHttpStatus(statusCode: number): string {
  switch (statusCode) {
    case 400:
      return 'Invalid deposit submission. Please verify the address and amount.';
    case 401:
      return 'Telegram session expired. Please reopen AUREVIX and try again.';
    case 403:
      return 'Deposit verification was denied for this account.';
    case 429:
      return 'Too many deposit attempts. Please wait a few minutes and try again.';
    case 503:
      return 'Deposit verification service is temporarily unavailable. Please try again later.';
    default:
      return 'Deposit verification failed. Please try again.';
  }
}

export async function resolveVerifyDepositInvokeResult(
  data: unknown,
  fnError: unknown,
): Promise<SubmitDepositResult> {
  if (fnError) {
    const context = typeof fnError === 'object' && fnError !== null && 'context' in fnError
      ? (fnError as { context?: unknown }).context
      : null;

    const hasHttpResponse = Boolean(
      context
      && typeof context === 'object'
      && typeof (context as { status?: unknown }).status === 'number'
      && (typeof (context as Response).clone === 'function' || typeof (context as Response).json === 'function'),
    );

    if (!hasHttpResponse) {
      // Network drop / relay error after transaction broadcast — outcome is genuinely uncertain.
      return { error: null, status: 'pending' };
    }

    const response = context as Response;
    const statusCode = response.status;

    let payload: VerifyDepositErrorPayload | null = null;
    try {
      const readable = typeof response.clone === 'function' ? response.clone() : response;
      const parsed = await readable.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        payload = parsed as VerifyDepositErrorPayload;
      }
    } catch {
      payload = null;
    }

    const bodyError = typeof payload?.error === 'string' && payload.error.trim()
      ? payload.error.trim()
      : typeof payload?.message === 'string' && payload.message.trim()
        ? payload.message.trim()
        : null;
    const bodyStatus = typeof payload?.status === 'string' && payload.status.trim()
      ? payload.status.trim()
      : null;

    // Gateway timeouts without a structured verify-deposit error mean the backend
    // may still be polling or processing the transaction.
    if (UNCERTAIN_HTTP_STATUSES.has(statusCode) && !bodyError) {
      return { error: null, status: 'pending' };
    }

    return {
      error: bodyError ?? fallbackMessageForHttpStatus(statusCode),
      status: bodyStatus ?? 'failed',
    };
  }

  if (data && typeof data === 'object' && 'error' in data && (data as { error?: unknown }).error) {
    const payload = data as VerifyDepositErrorPayload;
    return {
      error: String(payload.error),
      status: typeof payload.status === 'string' && payload.status.trim() ? payload.status : 'failed',
    };
  }

  const status = data && typeof data === 'object' && 'status' in data && typeof (data as { status?: unknown }).status === 'string'
    ? (data as { status: string }).status
    : 'confirmed';

  return { error: null, status };
}

export function filterDepositsForRetry(deposits: DepositVerification[]): DepositVerification[] {
  return deposits.filter((deposit) => deposit.status === 'pending');
}

export type PendingDepositSubmission = {
  profileId: string;
  txHash: string;
  token: 'TON' | 'USDT';
  amount: number;
  receivingAddress: string;
  senderAddress?: string | null;
  planId?: string | null;
  createdAt: number;
};

const PENDING_DEPOSIT_STORAGE_PREFIX = 'aurevix_unacked_deposits_v1:';
const PENDING_DEPOSIT_TTL_MS = 24 * 60 * 60 * 1000;

function pendingStorageKey(profileId: string): string {
  return `${PENDING_DEPOSIT_STORAGE_PREFIX}${profileId}`;
}

export function getPendingDepositSubmissions(profileId: string, now = Date.now()): PendingDepositSubmission[] {
  if (!profileId || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(pendingStorageKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter((item): item is PendingDepositSubmission => (
      Boolean(item)
      && typeof item === 'object'
      && item.profileId === profileId
      && typeof item.txHash === 'string'
      && item.txHash.trim().length > 0
      && item.token === 'TON'
      && typeof item.amount === 'number'
      && Number.isFinite(item.amount)
      && item.amount > 0
      && typeof item.receivingAddress === 'string'
      && item.receivingAddress.trim().length > 0
      && typeof item.createdAt === 'number'
      && Number.isFinite(item.createdAt)
      && now - item.createdAt <= PENDING_DEPOSIT_TTL_MS
    ));
    if (valid.length !== parsed.length) {
      if (valid.length === 0) {
        localStorage.removeItem(pendingStorageKey(profileId));
      } else {
        localStorage.setItem(pendingStorageKey(profileId), JSON.stringify(valid));
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function savePendingDepositSubmission(submission: Omit<PendingDepositSubmission, 'createdAt'> & { createdAt?: number }): void {
  if (!submission.profileId || !submission.txHash || typeof localStorage === 'undefined') return;
  try {
    const now = submission.createdAt ?? Date.now();
    const existing = getPendingDepositSubmissions(submission.profileId, now)
      .filter((item) => item.txHash !== submission.txHash);
    const next: PendingDepositSubmission[] = [
      { ...submission, createdAt: now },
      ...existing,
    ].slice(0, 10);
    localStorage.setItem(pendingStorageKey(submission.profileId), JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function removePendingDepositSubmission(profileId: string, txHash: string): void {
  if (!profileId || !txHash || typeof localStorage === 'undefined') return;
  try {
    const remaining = getPendingDepositSubmissions(profileId).filter((item) => item.txHash !== txHash);
    if (remaining.length === 0) {
      localStorage.removeItem(pendingStorageKey(profileId));
    } else {
      localStorage.setItem(pendingStorageKey(profileId), JSON.stringify(remaining));
    }
  } catch {
    // Ignore storage errors.
  }
}

export function shouldClearPendingDepositRecovery(result: SubmitDepositResult, fnError: unknown): boolean {
  if (result.status === 'confirmed' || result.status === 'duplicate' || result.status === 'failed') {
    return true;
  }
  // If verify-deposit returned HTTP 200 { status: 'pending' } without an invoke error,
  // the record is safely persisted in deposit_verifications on the backend.
  if (!fnError && result.status === 'pending' && !result.error) {
    return true;
  }
  return false;
}

