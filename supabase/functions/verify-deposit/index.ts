import { Cell, loadMessage, beginCell, type Message } from 'npm:@ton/core@0.63.1';
import {
  corsPreflightResponse,
  createJsonResponder,
  getFallbackTonAddress,
  getServiceSupabaseClient,
  isAdminAuthorized,
  isAlreadyProcessingDepositError,
  isPlaceholderValue,
  isTerminalDepositCreditError,
  isUuid,
  parseRetryAfterMs,
  resolveDepositRetrySender,
  sameTonAddress,
  verifyTelegramInitDataHmac,
} from '../_shared/config.ts';
import {
  dispatchVerifiedDepositTelegramNotifications,
  syncAlreadyConfirmedDepositNotification,
} from '../_shared/depositNotifications.ts';

const RATE_LIMIT_RECHECK_SECONDS = 30;
const RATE_LIMIT_NEW_SUBMITS_WINDOW_SECONDS = 300;
const RATE_LIMIT_NEW_SUBMITS_MAX = 5;
const TONAPI_REQUEST_TIMEOUT_MS = 8000;

function sanitizeCreditFailureReason(rawMessage: string): string {
  if (rawMessage.includes('ALREADY_CREDITED')) return 'ALREADY_CREDITED';
  if (isAlreadyProcessingDepositError(rawMessage)) return 'This transaction is already being processed';
  if (rawMessage.includes('DEPOSIT_BELOW_MINIMUM')) return 'Deposit amount is below the required minimum.';
  if (rawMessage.includes('PLAN_AMOUNT_TOO_LOW')) return 'Deposit amount does not cover the selected mining plan.';
  if (rawMessage.includes('PLAN_DOWNGRADE_BLOCKED')) return 'You can only upgrade to a higher mining plan.';
  return 'Deposit processing error';
}

function parseNanoValue(value: unknown): bigint | null {
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return BigInt(value.trim());
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  return null;
}

function computeNormalizedExtMessageHash(bocBase64: string): string | null {
  try {
    const cell = Cell.fromBase64(bocBase64);
    const message = loadMessage(cell.beginParse());
    return normalizeExtMessageHash(message);
  } catch (err) {
    console.error('Failed to parse BOC or compute message hash:', err);
    return null;
  }
}

function normalizeExtMessageHash(message: Message): string | null {
  if (message.info.type !== 'external-in') return null;
  const cell = beginCell()
    .storeUint(2, 2)
    .storeUint(0, 2)
    .storeAddress(message.info.dest)
    .storeUint(0, 4)
    .storeBit(false)
    .storeBit(true)
    .storeRef(message.body)
    .endCell();
  return Array.from(cell.hash()).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

type TonApiAddress = string | { address?: string };

type TonApiMsg = {
  value?: string | number;
  source?: TonApiAddress;
  destination?: TonApiAddress;
};

type TonApiTransaction = {
  hash?: string;
  success?: boolean;
  utime?: number;
  account?: { address?: string };
  in_msg?: TonApiMsg;
  out_msgs?: TonApiMsg[];
  block?: { workchain?: number } | string;
};

function getTonAddress(value: TonApiAddress | undefined): string | null {
  if (typeof value === 'string') return value;
  return typeof value?.address === 'string' ? value.address : null;
}

type VerifiedTransaction = {
  tonValue: number;
  onChainTxHash: string;
};

type TonApiLookupResult =
  | { kind: 'verified'; tx: VerifiedTransaction }
  | { kind: 'not_found' }
  | { kind: 'rate_limited'; retryAfterMs: number }
  | { kind: 'transient_error' }
  | { kind: 'verification_mismatch' };

// Look up the exact on-chain transaction by its normalized external-in message
// hash using TonAPI. Verifies: successful execution, sender wallet matches the
// user's connected wallet, an outgoing internal message to the configured
// receiving address, exact TON amount in integer nanotons, and mainnet
// (workchain 0). Distinguishes indexing delays / transient API failures from
// deterministic verification mismatches.
async function lookupAndVerifyTransaction(
  msgHash: string,
  expectedReceivingAddress: string,
  declaredAmount: number,
  expectedSenderAddress: string,
  tonApiKey?: string,
): Promise<TonApiLookupResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TONAPI_REQUEST_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (tonApiKey) headers['Authorization'] = `Bearer ${tonApiKey}`;
    const resp = await fetch(`https://tonapi.io/v2/blockchain/messages/${msgHash}/transaction`, {
      headers,
      signal: controller.signal,
    });
    if (!resp.ok) {
      if (resp.status === 404) return { kind: 'not_found' };
      if (resp.status === 429) {
        const retryAfterMs = parseRetryAfterMs(resp.headers.get('Retry-After'), 3000);
        console.warn('TonAPI rate limited request; retry after ms:', retryAfterMs);
        return { kind: 'rate_limited', retryAfterMs };
      }
      console.error('TonAPI message-hash lookup failed:', resp.status);
      return { kind: 'transient_error' };
    }
    const data = await resp.json().catch(() => null) as TonApiTransaction | null;
    if (!data?.hash) return { kind: 'not_found' };

    // 1. Transaction must have executed successfully.
    if (data.success !== true) {
      console.error('TonAPI transaction not successful:', data.hash);
      return { kind: 'verification_mismatch' };
    }

    // 2. Must be on mainnet (workchain 0).
    const blockWorkchain = typeof data.block === 'object' && data.block !== null ? data.block.workchain : undefined;
    if (blockWorkchain !== undefined && blockWorkchain !== 0) {
      console.error('TonAPI transaction on wrong workchain:', blockWorkchain);
      return { kind: 'verification_mismatch' };
    }

    // TonAPI exposes the external sender as the transaction account and addresses as objects.
    const transactionSender = getTonAddress(data.in_msg?.source) ?? data.account?.address ?? null;
    if (!transactionSender || !sameTonAddress(transactionSender, expectedSenderAddress)) {
      console.error('TonAPI transaction sender does not match connected wallet:', data.hash);
      return { kind: 'verification_mismatch' };
    }

    // 4. One of the outgoing internal messages must go to the configured
    //    AUREVIX receiving address with the exact declared TON amount,
    //    compared as integer nanotons (no floating-point tolerance).
    const declaredNano = BigInt(Math.round(declaredAmount * 1e9));
    const outMsgs = Array.isArray(data.out_msgs) ? data.out_msgs : [];
    for (const outMsg of outMsgs) {
      const nanoValue = parseNanoValue(outMsg.value);
      if (nanoValue === null || nanoValue <= 0n) continue;

      const destination = getTonAddress(outMsg.destination);
      if (!destination || !sameTonAddress(destination, expectedReceivingAddress)) continue;
      if (nanoValue !== declaredNano) continue;

      const tonValue = Number(nanoValue) / 1e9;
      if (!Number.isFinite(tonValue) || tonValue <= 0) continue;

      return { kind: 'verified', tx: { tonValue, onChainTxHash: data.hash } };
    }

    // No matching outgoing internal message found.
    console.error('TonAPI transaction has no out_msg matching receiving address + amount:', data.hash);
    return { kind: 'verification_mismatch' };
  } catch (err) {
    console.error('TonAPI message-hash lookup error:', err);
    return { kind: 'transient_error' };
  } finally {
    clearTimeout(timeout);
  }
}

const USER_INITIAL_POLL_BUDGET_MS = 40_000;
const USER_RETRY_POLL_BUDGET_MS = 16_000;
const MAX_RATE_LIMIT_SLEEP_MS = 10_000;

async function waitForVerifiedTransaction(
  msgHash: string,
  expectedReceivingAddress: string,
  declaredAmount: number,
  expectedSenderAddress: string,
  tonApiKey: string | undefined,
  isAdminRetry: boolean,
  isExistingPendingRetry = false,
): Promise<VerifiedTransaction | null> {
  // Admin retries (monitor) only do a single quick lookup — the cron runs
  // every minute, so there is no need to poll for 60 seconds inside one call.
  // Initial user submissions poll up to 40s (inside the 55s frontend timeout);
  // subsequent client retries poll up to 16s (inside the 25s retry timeout).
  const delaysMs = isAdminRetry
    ? [0]
    : isExistingPendingRetry
      ? [0, 3000, 4000, 4000]
      : [0, 2000, 3000, 4000, 4000, 4000, 5000, 5000, 5000];
  const budgetMs = isAdminRetry
    ? 10_000
    : isExistingPendingRetry
      ? USER_RETRY_POLL_BUDGET_MS
      : USER_INITIAL_POLL_BUDGET_MS;
  const deadline = Date.now() + budgetMs;
  let rateLimitSleeps = 0;

  for (const delayMs of delaysMs) {
    const remainingBeforeSleep = deadline - Date.now();
    if (remainingBeforeSleep <= 0) break;
    if (delayMs > 0) {
      if (remainingBeforeSleep <= delayMs) break;
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    }
    if (Date.now() >= deadline) break;

    const result = await lookupAndVerifyTransaction(
      msgHash,
      expectedReceivingAddress,
      declaredAmount,
      expectedSenderAddress,
      tonApiKey,
    );
    if (result.kind === 'verified') return result.tx;
    if (result.kind === 'verification_mismatch') return null;
    if (result.kind === 'rate_limited' && !isAdminRetry && rateLimitSleeps < 2) {
      rateLimitSleeps += 1;
      const boundedSleep = Math.min(Math.max(result.retryAfterMs, 1000), MAX_RATE_LIMIT_SLEEP_MS);
      const remaining = deadline - Date.now();
      if (remaining <= boundedSleep) break;
      await new Promise<void>((resolve) => setTimeout(resolve, boundedSleep));
    }
  }

  return null;
}

async function verifyTelegramInitData(initData: string): Promise<{ id: number } | null> {
  const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!botToken || !initData) return null;
  return verifyTelegramInitDataHmac(initData, botToken);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return corsPreflightResponse(req, 'POST, OPTIONS', 'X-Admin-Secret');
  }
  const jsonResponse = createJsonResponder(req, 'POST, OPTIONS', 'X-Admin-Secret');
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) {
      return jsonResponse({ error: 'Server misconfiguration' }, 500);
    }

    const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ error: 'Invalid request body' }, 400);
    }
    const { profileId, txHash, token, amount, receivingAddress, initData, planId } = body as {
      profileId?: unknown; txHash?: unknown; token?: unknown; amount?: unknown;
      receivingAddress?: unknown; initData?: unknown; planId?: unknown;
    };

    if (
      !isUuid(profileId) ||
      typeof txHash !== 'string' ||
      txHash.trim().length === 0 ||
      typeof amount !== 'number' ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      typeof receivingAddress !== 'string'
    ) {
      return jsonResponse({ error: 'Missing required fields' }, 400);
    }

    if (planId !== undefined && planId !== null && !isUuid(planId)) {
      return jsonResponse({ error: 'Invalid plan identifier' }, 400);
    }

    if (token !== 'TON') {
      return jsonResponse({ error: 'This deposit token is not supported' }, 400);
    }

    const isAdminRetry = isAdminAuthorized(req);
    const telegramUser = isAdminRetry ? null : await verifyTelegramInitData(typeof initData === 'string' ? initData : '');
    if (!isAdminRetry && !telegramUser) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select('id, tg_id, wallet_address')
      .eq('id', profileId)
      .maybeSingle();
    if (profileErr || !profile || (!isAdminRetry && profile.tg_id !== telegramUser?.id)) {
      return jsonResponse({ error: 'Profile not found or access denied' }, 403);
    }

    const { data: depositSettings } = await supabase
      .from('deposit_settings')
      .select('ton_receiving_address')
      .eq('id', 1)
      .maybeSingle();
    const dbAddress = depositSettings?.ton_receiving_address;
    const currentAddress = dbAddress && !isPlaceholderValue(dbAddress) && dbAddress !== 'UQC7glmir0F6g6CTttN3SrPpHLmY6bP3VBY0JqtiRpeZYB0E'
      ? dbAddress
      : getFallbackTonAddress();

    // For admin retries (including the automatic monitor), fetch the stored deposit
    // record once so we preserve its original receiving_address and sender_address
    // even if admin settings or the user's connected wallet changed later.
    let existingRow: {
      status?: string | null;
      ext_msg_hash?: string | null;
      receiving_address?: string | null;
      sender_address?: string | null;
    } | null = null;
    let effectiveReceivingAddress = receivingAddress;

    if (isAdminRetry) {
      const { data: fetchedExistingRow } = await supabase
        .from('deposit_verifications')
        .select('status, ext_msg_hash, receiving_address, sender_address')
        .eq('profile_id', profileId)
        .eq('tx_hash', txHash)
        .maybeSingle();
      existingRow = fetchedExistingRow;

      if (existingRow?.receiving_address && !isPlaceholderValue(existingRow.receiving_address)) {
        effectiveReceivingAddress = existingRow.receiving_address;
      } else if (!currentAddress || !sameTonAddress(receivingAddress, currentAddress)) {
        return jsonResponse({ error: 'Invalid receiving address', status: 'failed' }, 400);
      }
    } else if (!currentAddress) {
      return jsonResponse({ error: 'Deposit receiving address is not configured', status: 'failed' }, 503);
    } else if (!sameTonAddress(receivingAddress, currentAddress)) {
      return jsonResponse({ error: 'Invalid receiving address', status: 'failed' }, 400);
    }

    if (isAdminRetry && existingRow?.status === 'confirmed') {
      await syncAlreadyConfirmedDepositNotification(supabase, profile.tg_id, txHash);
      return jsonResponse({ status: 'confirmed', message: 'Already credited' });
    }

    const expectedSender = isAdminRetry
      ? resolveDepositRetrySender(existingRow?.sender_address, profile.wallet_address)
      : (typeof profile.wallet_address === 'string' && profile.wallet_address.trim() ? profile.wallet_address.trim() : null);
    if (!expectedSender) {
      return jsonResponse({ status: 'pending', message: 'Connect a wallet before verifying a deposit.' });
    }

    // Compute the normalized external-in message hash from the TON Connect BOC.
    // This cryptographically binds this deposit submission to one exact on-chain
    // transaction. If the BOC cannot be parsed, the deposit cannot be verified.
    const extMsgHash = computeNormalizedExtMessageHash(txHash);

    // Admin retries: the deposit row already exists. Skip the insert attempt
    // (which always hits a 23505 unique violation) and use the fetched row.
    if (isAdminRetry) {
      // Use the stored ext_msg_hash if the row has one (avoids re-parsing BOC).
      const effectiveMsgHash = existingRow?.ext_msg_hash ?? extMsgHash;

      // Stamp last_checked_at for the admin retry.
      await supabase
        .from('deposit_verifications')
        .update({ last_checked_at: new Date().toISOString() })
        .eq('profile_id', profileId)
        .eq('tx_hash', txHash)
        .eq('status', 'pending');

      if (!effectiveMsgHash) {
        return jsonResponse({ status: 'pending', message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.' });
      }

      const tonApiKey = Deno.env.get('TONAPI_KEY');
      const verifiedTx = await waitForVerifiedTransaction(effectiveMsgHash, effectiveReceivingAddress, amount, expectedSender, tonApiKey, true);

      if (!verifiedTx) {
        return jsonResponse({ status: 'pending', message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.' });
      }

      const onChainAmount = verifiedTx.tonValue;
      const matchedTxHash = verifiedTx.onChainTxHash;

      const { data: creditResult, error: creditError } = await supabase.rpc('credit_verified_deposit', {
        p_profile_id: profileId,
        p_tx_hash: txHash,
        p_token: token,
        p_amount: onChainAmount,
        p_receiving_address: effectiveReceivingAddress,
        p_tg_id: profile.tg_id,
        p_plan_id: isUuid(planId) ? planId : null,
        p_on_chain_tx_hash: matchedTxHash,
      });

      if (creditError || (creditResult && creditResult.error)) {
        const msg = String(creditError?.message || creditResult?.error || 'Credit failed');
        if (msg.includes('ALREADY_CREDITED')) {
          await syncAlreadyConfirmedDepositNotification(supabase, profile.tg_id, txHash);
          return jsonResponse({ status: 'confirmed', message: 'Already credited' });
        }
        if (isAlreadyProcessingDepositError(msg)) {
          return jsonResponse({ status: 'pending', message: 'This transaction is already being processed' });
        }
        if (isTerminalDepositCreditError(msg)) {
          await supabase
            .from('deposit_verifications')
            .update({ status: 'failed', verified_at: new Date().toISOString(), credited: false, failure_reason: sanitizeCreditFailureReason(msg) })
            .eq('profile_id', profileId)
            .eq('tx_hash', txHash)
            .eq('status', 'pending');
          return jsonResponse({ error: sanitizeCreditFailureReason(msg), status: 'failed' }, 400);
        }
        console.error('verify-deposit transient credit error (admin retry):', msg);
        return jsonResponse({ error: 'Deposit processing temporarily unavailable', status: 'pending' }, 500);
      }

      await dispatchVerifiedDepositTelegramNotifications(supabase, creditResult, onChainAmount);

      return jsonResponse({ status: 'confirmed', amount: onChainAmount });
    }

    // --- User submission path (non-admin) ---
    // Check whether this tx_hash already exists BEFORE counting/inserting so
    // the 5-per-5m new-submission rate limit cannot be bypassed or bypassed by
    // checking after insertion.
    const { data: preExistingVerification } = await supabase
      .from('deposit_verifications')
      .select('status, created_at')
      .eq('profile_id', profileId)
      .eq('tx_hash', txHash)
      .maybeSingle();

    let isAlreadyConfirmed = preExistingVerification?.status === 'confirmed';

    if (!preExistingVerification) {
      const windowStart = new Date(Date.now() - RATE_LIMIT_NEW_SUBMITS_WINDOW_SECONDS * 1000).toISOString();
      const { count: recentSubmitCount } = await supabase
        .from('deposit_verifications')
        .select('id', { count: 'exact', head: true })
        .eq('profile_id', profileId)
        .gte('created_at', windowStart);

      if (recentSubmitCount !== null && recentSubmitCount >= RATE_LIMIT_NEW_SUBMITS_MAX) {
        return jsonResponse(
          { error: 'Too many deposit attempts. Please wait a few minutes and try again.', status: 'failed' },
          429,
        );
      }

      const { error: verificationInsertError } = await supabase
        .from('deposit_verifications')
        .insert({
          profile_id: profileId,
          tx_hash: txHash,
          token,
          amount,
          status: 'pending',
          receiving_address: receivingAddress,
          sender_address: expectedSender,
          credited: false,
          plan_id: isUuid(planId) ? planId : null,
          ext_msg_hash: extMsgHash,
        });

      if (verificationInsertError && verificationInsertError.code !== '23505') {
        return jsonResponse({ error: 'Deposit could not be submitted', status: 'failed' }, 500);
      }

      if (verificationInsertError?.code === '23505') {
        const { data: raceRow } = await supabase
          .from('deposit_verifications')
          .select('status')
          .eq('profile_id', profileId)
          .eq('tx_hash', txHash)
          .maybeSingle();
        isAlreadyConfirmed = raceRow?.status === 'confirmed';
      }
    }

    if (isAlreadyConfirmed) {
      await syncAlreadyConfirmedDepositNotification(supabase, profile.tg_id, txHash);
      return jsonResponse({ status: 'confirmed', message: 'Already credited' });
    }

    // Per-deposit-record 30-second cooldown (atomic conditional update).
    const cooldownResult = await supabase
      .from('deposit_verifications')
      .update({ last_checked_at: new Date().toISOString() })
      .eq('profile_id', profileId)
      .eq('tx_hash', txHash)
      .eq('status', 'pending')
      .or(`last_checked_at.is.null,last_checked_at.lt.${new Date(Date.now() - RATE_LIMIT_RECHECK_SECONDS * 1000).toISOString()}`)
      .select('id');

    if (!cooldownResult.data || cooldownResult.data.length === 0) {
      return jsonResponse({ status: 'pending', message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.' });
    }

    // --- Exact transaction verification via normalized message hash ---
    if (!extMsgHash) {
      return jsonResponse({ status: 'pending', message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.' });
    }

    const tonApiKey = Deno.env.get('TONAPI_KEY');
    const isExistingPendingRetry = Boolean(preExistingVerification);
    const verifiedTx = await waitForVerifiedTransaction(
      extMsgHash,
      effectiveReceivingAddress,
      amount,
      expectedSender,
      tonApiKey,
      isAdminRetry,
      isExistingPendingRetry,
    );

    if (!verifiedTx) {
      return jsonResponse({ status: 'pending', message: 'Transaction not yet confirmed on-chain. Will be credited once confirmed.' });
    }

    const onChainAmount = verifiedTx.tonValue;
    const matchedTxHash = verifiedTx.onChainTxHash;
    const creditTxHash = txHash;

    const { data: creditResult, error: creditError } = await supabase.rpc('credit_verified_deposit', {
      p_profile_id: profileId,
      p_tx_hash: creditTxHash,
      p_token: token,
      p_amount: onChainAmount,
      p_receiving_address: receivingAddress,
      p_tg_id: profile.tg_id,
      p_plan_id: isUuid(planId) ? planId : null,
      p_on_chain_tx_hash: matchedTxHash,
    });

    if (creditError || (creditResult && creditResult.error)) {
      const msg = String(creditError?.message || creditResult?.error || 'Credit failed');
      if (msg.includes('ALREADY_CREDITED')) {
        await syncAlreadyConfirmedDepositNotification(supabase, profile.tg_id, txHash);
        return jsonResponse({ status: 'confirmed', message: 'Already credited' });
      }
      if (isAlreadyProcessingDepositError(msg)) {
        return jsonResponse({ status: 'pending', message: 'This transaction is already being processed' });
      }
      if (isTerminalDepositCreditError(msg)) {
        await supabase
          .from('deposit_verifications')
          .update({ status: 'failed', verified_at: new Date().toISOString(), credited: false, failure_reason: sanitizeCreditFailureReason(msg) })
          .eq('profile_id', profileId)
          .eq('tx_hash', txHash)
          .eq('status', 'pending');
        const terminalMessage =
          typeof creditResult?.message === 'string' && creditResult.message.trim()
            ? creditResult.message.trim()
            : sanitizeCreditFailureReason(msg);
        return jsonResponse({ error: terminalMessage, status: 'failed' }, 400);
      }
      console.error('verify-deposit transient credit error:', msg);
      return jsonResponse({ error: 'Deposit processing temporarily unavailable', status: 'pending' }, 500);
    }

    // Send Telegram bot notifications for deposit-confirmed and referral-reward.
    await dispatchVerifiedDepositTelegramNotifications(supabase, creditResult, onChainAmount);

    return jsonResponse({ status: 'confirmed', amount: onChainAmount });

  } catch (err) {
    console.error('verify-deposit error:', err);
    return jsonResponse({ error: 'Internal error', status: 'failed' }, 500);
  }
});

// verify-deposit v4 — exact transaction binding only, no fuzzy scan
// Supports admin retries with stored receiving and sender addresses.
