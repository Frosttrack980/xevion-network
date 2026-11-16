import { createClient } from 'npm:@supabase/supabase-js@2';

// Durable deposit monitor — called every minute by pg_cron via pg_net.
// Claims pending deposits atomically with SKIP LOCKED, verifies each through
// the existing verify-deposit edge function, and credits via credit_verified_deposit.
// Also transitions stale deposits (exceeding max retries) to "review" status.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey, X-Admin-Secret, X-Deposit-Monitor-Key',
};

const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };
const MAX_CLAIMED_DEPOSITS = 20;
const MAX_CONCURRENT_VERIFICATIONS = 10;
const VERIFICATION_TIMEOUT_MS = 30000;
const RETRY_DELAY_SECONDS = 30;
const MAX_RETRY_DELAY_SECONDS = 300;
const MAX_REVIEW_ATTEMPTS = 120;

type PendingDeposit = {
  out_id: string;
  out_profile_id: string;
  out_tx_hash: string;
  out_token: 'TON' | 'USDT';
  out_amount: number;
  out_receiving_address: string;
  out_plan_id: string | null;
};

type VerificationResponse = {
  status?: string;
  error?: string;
  message?: string;
};

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifyMonitorKey(supabase: ReturnType<typeof createClient>, key: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('deposit_settings')
    .select('monitor_key_hash')
    .eq('id', 1)
    .maybeSingle();
  if (error || !data?.monitor_key_hash) return false;
  return constantTimeEqual(await sha256Hex(key), data.monitor_key_hash);
}

async function verifyOneDeposit(
  supabase: ReturnType<typeof createClient>,
  supabaseUrl: string,
  adminSecret: string,
  deposit: PendingDeposit,
): Promise<'confirmed' | 'pending' | 'failed'> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), VERIFICATION_TIMEOUT_MS);

  try {
    const verifierResponse = await fetch(`${supabaseUrl}/functions/v1/verify-deposit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Secret': adminSecret,
      },
      body: JSON.stringify({
        profileId: deposit.out_profile_id,
        txHash: deposit.out_tx_hash,
        token: deposit.out_token,
        amount: Number(deposit.out_amount),
        receivingAddress: deposit.out_receiving_address,
        planId: deposit.out_plan_id,
      }),
      signal: controller.signal,
    });
    const result = await verifierResponse.json().catch(() => null) as VerificationResponse | null;

    if (result?.status === 'confirmed') {
      await supabase
        .from('deposit_verifications')
        .update({ monitor_claimed_at: null, next_retry_at: null, last_verification_error: null })
        .eq('id', deposit.out_id)
        .eq('status', 'confirmed');
      return 'confirmed';
    }

    const message = typeof result?.message === 'string'
      ? result.message
      : typeof result?.error === 'string'
        ? result.error
        : `Verifier returned HTTP ${verifierResponse.status}`;
    await releaseForRetry(supabase, deposit.out_id, message);
    return result?.status === 'failed' || !verifierResponse.ok ? 'failed' : 'pending';
  } catch (error) {
    const message = error instanceof DOMException && error.name === 'AbortError'
      ? 'Verification request timed out'
      : 'Verification request failed';
    await releaseForRetry(supabase, deposit.out_id, message);
    return 'failed';
  } finally {
    clearTimeout(timeout);
  }
}

async function releaseForRetry(
  supabase: ReturnType<typeof createClient>,
  depositId: string,
  errorMessage: string,
): Promise<void> {
  const { data } = await supabase
    .from('deposit_verifications')
    .select('verification_attempts')
    .eq('id', depositId)
    .eq('status', 'pending')
    .maybeSingle();
  const attempts = Number(data?.verification_attempts ?? 1);
  const retryDelay = Math.min(
    MAX_RETRY_DELAY_SECONDS,
    RETRY_DELAY_SECONDS * Math.max(1, Math.ceil(attempts / 5)),
  );

  await supabase
    .from('deposit_verifications')
    .update({
      monitor_claimed_at: null,
      next_retry_at: new Date(Date.now() + retryDelay * 1000).toISOString(),
      last_verification_error: errorMessage.slice(0, 500),
    })
    .eq('id', depositId)
    .eq('status', 'pending');
}

async function processConcurrent(
  supabase: ReturnType<typeof createClient>,
  supabaseUrl: string,
  adminSecret: string,
  deposits: PendingDeposit[],
): Promise<{ confirmed: number; pending: number; failed: number }> {
  const totals = { confirmed: 0, pending: 0, failed: 0 };
  let nextIndex = 0;
  const worker = async (): Promise<void> => {
    while (nextIndex < deposits.length) {
      const deposit = deposits[nextIndex];
      nextIndex += 1;
      const result = await verifyOneDeposit(supabase, supabaseUrl, adminSecret, deposit);
      totals[result] += 1;
    }
  };

  const workerCount = Math.min(MAX_CONCURRENT_VERIFICATIONS, deposits.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return totals;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });

  try {
    if (req.method !== 'POST') return response({ error: 'Method not allowed' }, 405);

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const adminSecret = Deno.env.get('ADMIN_SECRET');
    const monitorKey = req.headers.get('x-deposit-monitor-key');
    if (!supabaseUrl || !serviceKey || !adminSecret || !monitorKey) {
      return response({ error: 'Server misconfiguration' }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceKey);
    if (!await verifyMonitorKey(supabase, monitorKey)) return response({ error: 'Unauthorized' }, 401);

    // Transition stale pending deposits to "review" status before claiming.
    // This prevents deposits from being retried indefinitely.
    const { data: reviewCount } = await supabase.rpc('mark_stale_deposits_for_review', {
      p_max_attempts: MAX_REVIEW_ATTEMPTS,
    });

    const { data, error } = await supabase.rpc('claim_pending_deposits', {
      p_limit: MAX_CLAIMED_DEPOSITS,
    });
    if (error) {
      console.error('Could not claim pending deposits:', error);
      return response({ error: 'Could not claim pending deposits' }, 500);
    }

    const deposits = (data ?? []) as PendingDeposit[];
    if (deposits.length === 0) {
      const movedToReview = typeof reviewCount === 'number' ? reviewCount : 0;
      return response({ processed: 0, confirmed: 0, pending: 0, failed: 0, movedToReview });
    }

    const totals = await processConcurrent(supabase, supabaseUrl, adminSecret, deposits);
    const movedToReview = typeof reviewCount === 'number' ? reviewCount : 0;
    return response({ processed: deposits.length, ...totals, movedToReview });
  } catch (error) {
    console.error('process-pending-deposits error:', error);
    return response({ error: 'Deposit monitor failed' }, 500);
  }
});
