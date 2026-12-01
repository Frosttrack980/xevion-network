import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  corsPreflightResponse,
  createJsonResponder,
  isUuid,
  verifyTelegramInitDataHmac,
} from '../_shared/config.ts';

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

async function fetchServerTonMarketPrice(): Promise<number | null> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=the-open-network&vs_currencies=usd', {
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const data = await resp.json().catch(() => null) as { ['the-open-network']?: { usd?: unknown } } | null;
      const price = data?.['the-open-network']?.usd;
      if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0 || price > 1000000) {
        return null;
      }
      return price;
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse(req, 'POST, OPTIONS');
  const response = createJsonResponder(req, 'POST, OPTIONS');
  if (req.method !== 'POST') return response({ error: 'Method not allowed' }, 405);

  try {
    const body = await req.json().catch(() => null) as {
      initData?: unknown;
      rpc?: unknown;
      params?: unknown;
    } | null;

    if (!body || typeof body.initData !== 'string' || typeof body.rpc !== 'string' || typeof body.params !== 'object' || body.params === null || Array.isArray(body.params)) {
      return response({ error: 'Invalid request' }, 400);
    }

    const spec = ALLOWED_RPCS[body.rpc];
    if (!spec) return response({ error: 'Function not allowed' }, 403);

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!botToken || !supabaseUrl || !serviceKey) return response({ error: 'Telegram service unavailable' }, 500);

    const telegramUser = await verifyTelegramInitDataHmac(body.initData, botToken);
    if (!telegramUser) return response({ error: 'Telegram identity could not be verified' }, 401);

    const params = { ...(body.params as Record<string, unknown>) };
    const callerTgId = params[spec.tgIdParam];
    if (!Number.isSafeInteger(callerTgId) || callerTgId !== telegramUser.id) {
      return response({ error: 'Identity mismatch' }, 403);
    }

    if (params.p_profile_id !== undefined && !isUuid(params.p_profile_id)) {
      return response({ error: 'Invalid profile identifier' }, 400);
    }
    if (params.p_new_profile_id !== undefined && !isUuid(params.p_new_profile_id)) {
      return response({ error: 'Invalid profile identifier' }, 400);
    }

    if (body.rpc === 'swap_mnx_ton') {
      delete params.p_ton_market_price;
      const marketPrice = await fetchServerTonMarketPrice();
      if (marketPrice === null) {
        return response({ error: 'Live TON market price is temporarily unavailable. Please try again.' }, 503);
      }
      params.p_ton_market_price = marketPrice;
    }

    const supabase = createClient(supabaseUrl, serviceKey);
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
