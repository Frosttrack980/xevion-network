import {
  corsPreflightResponse,
  createJsonResponder,
  fetchLiveTonMarketPrice,
  getAppUrl,
  getServiceSupabaseClient,
  isUtcAliasTimeZone,
  isUuid,
  normalizeClientTimeZone,
  scheduleBackgroundTask,
  syncBonusSpinTelegramMessagesForProfile,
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return corsPreflightResponse(req, 'POST, OPTIONS');
  const response = createJsonResponder(req, 'POST, OPTIONS');
  if (req.method !== 'POST') return response({ error: 'Method not allowed' }, 405);

  try {
    const body = await req.json().catch(() => null) as {
      initData?: unknown;
      rpc?: unknown;
      params?: unknown;
      timezone?: unknown;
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

    const supabase = getServiceSupabaseClient(supabaseUrl, serviceKey);
    const clientTimeZone = normalizeClientTimeZone(body.timezone);
    if (clientTimeZone) {
      const { data: tzProfile, error: tzReadError } = await supabase
        .from('profiles')
        .select('id, timezone')
        .eq('tg_id', telegramUser.id)
        .maybeSingle();
      if (!tzReadError && tzProfile && tzProfile.timezone !== clientTimeZone) {
        const preserveExistingNonUtc =
          isUtcAliasTimeZone(clientTimeZone) &&
          typeof tzProfile.timezone === 'string' &&
          tzProfile.timezone.trim() !== '' &&
          !isUtcAliasTimeZone(tzProfile.timezone);
        if (!preserveExistingNonUtc) {
          const { error: tzUpdateError } = await supabase
            .from('profiles')
            .update({ timezone: clientTimeZone })
            .eq('id', tzProfile.id);
          if (tzUpdateError && tzUpdateError.code !== '42703') {
            console.error('rpc timezone sync failed:', tzUpdateError.code ?? tzUpdateError.message);
          } else if (!tzUpdateError) {
            scheduleBackgroundTask(
              syncBonusSpinTelegramMessagesForProfile({
                supabase,
                botToken,
                appUrl: getAppUrl(),
                profileId: tzProfile.id,
                tgId: telegramUser.id,
                targetTimeZone: clientTimeZone,
              }),
            );
          }
        }
      }
    }
    let rpcParams: Record<string, unknown> = params;

    if (body.rpc === 'swap_mnx_ton') {
      delete params.p_ton_market_price;
      const { data: swapSettings, error: settingsError } = await supabase
        .from('swap_settings')
        .select('swaps_enabled, rate_mode')
        .eq('id', 1)
        .maybeSingle();
      if (settingsError || !swapSettings) {
        return response({ error: 'Swap settings are temporarily unavailable.' }, 503);
      }

      if (swapSettings.swaps_enabled === false) {
        return response({
          data: {
            error: 'SWAPS_DISABLED',
            message: 'Swaps are temporarily disabled.',
          },
        }, 200);
      }

      let resolvedMarketPrice: number | null = null;
      if ((swapSettings.rate_mode ?? 'market') !== 'fixed') {
        const marketPrice = await fetchLiveTonMarketPrice();
        if (marketPrice === null) {
          return response({ error: 'Live TON market price is temporarily unavailable. Please try again.' }, 503);
        }
        resolvedMarketPrice = marketPrice;
      }

      rpcParams = {
        p_profile_id: params.p_profile_id,
        p_tg_id: params.p_tg_id,
        p_direction: params.p_direction,
        p_amount_in: params.p_amount_in,
        p_ton_market_price: resolvedMarketPrice,
      };
    }

    const { data, error } = await supabase.rpc(body.rpc, rpcParams);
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
