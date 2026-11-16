import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};
const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json' };

type TelegramUser = { id: number };

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function bytesToHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifyTelegramInitData(initData: string, botToken: string): Promise<TelegramUser | null> {
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  const authDate = Number(params.get('auth_date'));
  const userJson = params.get('user');
  if (!hash || !userJson || !Number.isFinite(authDate)) return null;
  const age = Date.now() / 1000 - authDate;
  if (age < 0 || age >= 86400) return null;

  params.delete('hash');
  const dataCheckString = Array.from(params.entries())
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const encoder = new TextEncoder();
  const secretKey = await crypto.subtle.importKey('raw', encoder.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', secretKey, encoder.encode(botToken));
  const hmacKey = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const computedHash = bytesToHex(await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(dataCheckString)));
  if (!constantTimeEqual(computedHash, hash)) return null;

  try {
    const user = JSON.parse(userJson) as TelegramUser;
    return typeof user.id === 'number' ? user : null;
  } catch {
    return null;
  }
}

// RPC functions that mutate profile state and must only run for the verified caller.
// Each entry maps a function name to the parameter that must equal the verified tg_id.
const ALLOWED_RPCS: Record<string, { tgIdParam: string }> = {
  claim_mining: { tgIdParam: 'p_tg_id' },
  claim_daily_reward: { tgIdParam: 'p_tg_id' },
  process_spin: { tgIdParam: 'p_tg_id' },
  purchase_plan: { tgIdParam: 'p_tg_id' },
  complete_task: { tgIdParam: 'p_tg_id' },
  connect_wallet: { tgIdParam: 'p_tg_id' },
  disconnect_wallet: { tgIdParam: 'p_tg_id' },
  swap_mnx_ton: { tgIdParam: 'p_tg_id' },
  set_notification_preference: { tgIdParam: 'p_tg_id' },
  claim_bonus_spin_grant: { tgIdParam: 'p_tg_id' },
  expire_bonus_spins: { tgIdParam: 'p_tg_id' },
  get_claimable_bonus_grants: { tgIdParam: 'p_tg_id' },
  get_total_spin_count: { tgIdParam: 'p_tg_id' },
  fetch_spin_history: { tgIdParam: 'p_tg_id' },
  apply_referral: { tgIdParam: 'p_tg_id' },
  get_withdrawal_timing_notice: { tgIdParam: 'p_tg_id' },
  get_my_transactions: { tgIdParam: 'p_tg_id' },
  get_my_profile: { tgIdParam: 'p_tg_id' },
  get_my_deposit_verifications: { tgIdParam: 'p_tg_id' },
  get_my_deposit_referral_bonuses: { tgIdParam: 'p_tg_id' },
  get_my_referrals: { tgIdParam: 'p_tg_id' },
  get_referral_stats: { tgIdParam: 'p_tg_id' },
  get_my_support_messages: { tgIdParam: 'p_tg_id' },
  get_my_swap_transactions: { tgIdParam: 'p_tg_id' },
  get_my_task_completions: { tgIdParam: 'p_tg_id' },
  get_my_user_plans: { tgIdParam: 'p_tg_id' },
  get_my_wallet_connection: { tgIdParam: 'p_tg_id' },
  get_my_withdrawal_requests: { tgIdParam: 'p_tg_id' },
  submit_support_message: { tgIdParam: 'p_tg_id' },
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== 'POST') return response({ error: 'Method not allowed' }, 405);

  try {
    const body = await req.json().catch(() => null) as {
      initData?: unknown;
      rpc?: unknown;
      params?: unknown;
    } | null;

    if (!body || typeof body.initData !== 'string' || typeof body.rpc !== 'string' || typeof body.params !== 'object' || body.params === null) {
      return response({ error: 'Invalid request' }, 400);
    }

    const spec = ALLOWED_RPCS[body.rpc];
    if (!spec) return response({ error: 'Function not allowed' }, 403);

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    if (!botToken) return response({ error: 'Telegram service unavailable' }, 500);

    const telegramUser = await verifyTelegramInitData(body.initData, botToken);
    if (!telegramUser) return response({ error: 'Telegram identity could not be verified' }, 401);

    const params = body.params as Record<string, unknown>;
    const callerTgId = params[spec.tgIdParam];
    if (typeof callerTgId !== 'number' || callerTgId !== telegramUser.id) {
      return response({ error: 'Identity mismatch' }, 403);
    }

    if (body.rpc === 'swap_mnx_ton') delete params.p_ton_market_price;

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data, error } = await supabase.rpc(body.rpc, params);
    if (error) {
      console.error('rpc', body.rpc, error);
      return response({ error: 'Request could not be completed' }, 400);
    }
    return response({ data });
  } catch (err) {
    console.error('rpc proxy error:', err);
    return response({ error: 'Request could not be completed' }, 500);
  }
});

