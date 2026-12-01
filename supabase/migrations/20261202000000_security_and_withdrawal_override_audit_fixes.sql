/*
# Security, Withdrawal Override, Swap Guard, and Deposit Uniqueness Audit Fixes

1. `request_withdrawal`:
- Fixes the per-user `free_withdrawal_override` mismatch so:
  - `free_withdrawal_override = TRUE` ("Always free") permits withdrawal even when global `free_withdrawal_enabled` is FALSE.
  - `free_withdrawal_override = FALSE` ("Never free") requires a verified deposit even when global `free_withdrawal_enabled` is TRUE.
  - `free_withdrawal_override IS NULL` ("Follow global") inherits `withdrawal_settings.free_withdrawal_enabled`.
- Rejects NULL, NaN, Infinity, or non-positive amounts explicitly.
- Preserves UTC daily limit checks and AUREVIX notification copy.

2. `get_my_profile`:
- Recreates `get_my_profile(uuid, bigint)` to include `out_free_withdrawal_override boolean` so profile queries expose the same effective override state enforced on the server.

3. `swap_mnx_ton` (5-argument server-priced overload):
- Guards against NaN / Infinity inputs and non-positive output amounts while preserving existing live-rate formulas, direction-dependent fees, and source eligibility tracking.

4. `deposit_verifications`:
- Adds a partial unique index on `on_chain_tx_hash` (`WHERE on_chain_tx_hash IS NOT NULL`) to prevent concurrent or cross-account replay of the same confirmed TON blockchain transaction hash.
*/

-- 1. Enforce unique on-chain transaction hash across confirmed/matched deposits
CREATE UNIQUE INDEX IF NOT EXISTS idx_deposit_verifications_on_chain_tx_hash
  ON public.deposit_verifications (on_chain_tx_hash)
  WHERE on_chain_tx_hash IS NOT NULL;

-- 2. Include free_withdrawal_override in get_my_profile return shape
DROP FUNCTION IF EXISTS public.get_my_profile(uuid, bigint);

CREATE FUNCTION public.get_my_profile(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE (
  out_id uuid, out_tg_id bigint, out_username text, out_first_name text,
  out_last_name text, out_photo_url text, out_balance numeric,
  out_mining_power numeric, out_energy integer, out_max_energy integer,
  out_last_mine_at timestamptz, out_total_mined numeric, out_referral_code text,
  out_referred_by uuid, out_daily_streak integer, out_last_daily_claim date,
  out_last_spin_at date, out_spin_count integer, out_created_at timestamptz,
  out_plan_id uuid, out_total_deposited numeric, out_withdrawable_balance numeric,
  out_wallet_address text, out_withdrawal_verified boolean, out_verified_deposit boolean,
  out_bonus_spins integer, out_notifications_enabled boolean, out_is_banned boolean,
  out_ton_balance numeric, out_eligible_mnx numeric, out_eligible_ton numeric,
  out_free_withdrawal_override boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  RETURN QUERY SELECT
    p.id, p.tg_id, p.username, p.first_name, p.last_name, p.photo_url,
    p.balance, p.mining_power, p.energy, p.max_energy, p.last_mine_at,
    p.total_mined, p.referral_code, p.referred_by, p.daily_streak,
    p.last_daily_claim, p.last_spin_at, p.spin_count, p.created_at, p.plan_id,
    p.total_deposited, p.withdrawable_balance, p.wallet_address,
    p.withdrawal_verified, p.verified_deposit, p.bonus_spins,
    p.notifications_enabled, p.is_banned, p.ton_balance, p.eligible_mnx,
    p.eligible_ton, p.free_withdrawal_override
  FROM public.profiles p
  WHERE p.id = p_profile_id AND p.tg_id = p_tg_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_profile(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_profile(uuid, bigint) TO anon, authenticated, service_role;

-- 3. Fix request_withdrawal per-user override logic & finite amount guard
CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_profile_id uuid,
  p_amount numeric,
  p_wallet text,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_profile RECORD;
  v_today date := (now() AT TIME ZONE 'UTC')::date;
  v_today_count int;
  v_request_id uuid;
  v_wallet text := btrim(COALESCE(p_wallet, ''));
  v_global_free_withdrawal_enabled boolean;
  v_min_withdrawal numeric;
BEGIN
  IF p_amount IS NULL OR p_amount = 'NaN'::numeric OR p_amount = 'Infinity'::numeric OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.is_banned THEN
    RETURN jsonb_build_object('error', 'Account is restricted');
  END IF;

  SELECT ws.free_withdrawal_enabled, ws.minimum_withdrawal_ton
  INTO v_global_free_withdrawal_enabled, v_min_withdrawal
  FROM withdrawal_settings ws
  WHERE ws.id = 1;

  IF NOT FOUND OR v_min_withdrawal IS NULL OR v_min_withdrawal <= 0 THEN
    RAISE EXCEPTION 'Withdrawal settings unavailable';
  END IF;

  -- Per-user override takes precedence when non-null; NULL inherits global setting.
  IF COALESCE(v_profile.free_withdrawal_override, COALESCE(v_global_free_withdrawal_enabled, false)) IS NOT TRUE THEN
    IF v_profile.verified_deposit = false OR v_profile.total_deposited = 0 THEN
      RETURN jsonb_build_object('error', 'FREE_MEMBER_BLOCKED');
    END IF;
  END IF;

  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object('error', 'MINIMUM_WITHDRAWAL', 'min', v_min_withdrawal);
  END IF;

  IF v_wallet = '' THEN
    RETURN jsonb_build_object('error', 'Wallet address required');
  END IF;

  IF v_profile.wallet_address IS NULL OR v_wallet <> v_profile.wallet_address THEN
    RETURN jsonb_build_object('error', 'Wallet address must match your connected wallet');
  END IF;

  IF p_amount > v_profile.ton_balance OR p_amount > v_profile.eligible_ton THEN
    RETURN jsonb_build_object(
      'error', 'Amount exceeds withdrawable balance',
      'withdrawable', LEAST(v_profile.ton_balance, v_profile.eligible_ton)
    );
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id
    AND (created_at AT TIME ZONE 'UTC')::date = v_today
    AND status <> 'rejected';

  IF v_today_count >= 1 THEN
    RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
  END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, v_wallet, 'TON', 'pending')
  RETURNING id INTO v_request_id;

  UPDATE profiles
  SET ton_balance = ton_balance - p_amount,
      eligible_ton = eligible_ton - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id, delivery_channel)
  VALUES (
    p_profile_id,
    '📥 Withdrawal Request Received',
    'Your withdrawal request has been submitted successfully and is awaiting review by our team.' || E'\n\n' || '⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' || '📩 We''ll notify you once your payment has been sent.' || E'\n' || '— AUREVIX Team',
    'withdrawal',
    'withdrawal:' || v_request_id::text || ':received',
    v_request_id,
    'both'
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$$;

REVOKE ALL ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_withdrawal(uuid, numeric, text, bigint) TO service_role;

-- 4. Guard swap_mnx_ton 5-arg overload against NaN/Infinity and zero output
CREATE OR REPLACE FUNCTION public.swap_mnx_ton(
  p_profile_id uuid,
  p_tg_id bigint,
  p_direction text,
  p_amount_in numeric,
  p_ton_market_price numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_settings RECORD;
  v_rate numeric;
  v_fee_mnx numeric;
  v_fee_ton numeric;
  v_amount_out numeric;
  v_total_deduct_mnx numeric;
  v_total_deduct_ton numeric;
  v_ineligible_mnx_available numeric;
  v_eligible_used numeric;
  v_eligible_principal_used numeric;
  v_ineligible_ton_available numeric;
  v_eligible_ton_burned numeric;
  v_eligible_ton_principal numeric;
  v_eligible_mnx_out numeric;
BEGIN
  IF p_ton_market_price IS NULL
     OR p_ton_market_price = 'NaN'::numeric
     OR p_ton_market_price = 'Infinity'::numeric
     OR p_ton_market_price <= 0
     OR p_ton_market_price > 1000000 THEN
    RETURN jsonb_build_object('error', 'Live TON market price is invalid or unavailable');
  END IF;

  IF p_amount_in IS NULL
     OR p_amount_in = 'NaN'::numeric
     OR p_amount_in = 'Infinity'::numeric
     OR p_amount_in <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  SELECT * INTO v_settings FROM swap_settings WHERE id = 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Swap settings not configured'); END IF;

  v_rate := 1 / p_ton_market_price;
  v_fee_mnx := v_settings.swap_fee_mnx;
  v_fee_ton := v_settings.swap_fee_ton;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Profile not found or access denied'); END IF;
  IF v_profile.is_banned THEN RETURN jsonb_build_object('error', 'Account is restricted'); END IF;
  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN RETURN jsonb_build_object('error', 'Invalid swap direction'); END IF;

  IF p_direction = 'mnx_to_ton' THEN
    v_total_deduct_mnx := p_amount_in + v_fee_mnx;
    IF v_profile.balance < v_total_deduct_mnx THEN
      RETURN jsonb_build_object('error', 'INSUFFICIENT_BALANCE', 'message', 'Insufficient AVX balance for swap and fee', 'balance', v_profile.balance);
    END IF;
    v_amount_out := p_amount_in * v_rate;
    IF v_amount_out <= 0 THEN
      RETURN jsonb_build_object('error', 'AMOUNT_TOO_SMALL', 'message', 'Swap amount too small');
    END IF;
    v_ineligible_mnx_available := GREATEST(v_profile.balance - v_profile.eligible_mnx, 0);
    v_eligible_used := LEAST(GREATEST(v_total_deduct_mnx - v_ineligible_mnx_available, 0), v_profile.eligible_mnx);
    v_eligible_principal_used := LEAST(GREATEST(p_amount_in - GREATEST(v_ineligible_mnx_available - v_fee_mnx, 0), 0), v_eligible_used);
    v_eligible_ton_principal := v_eligible_principal_used * v_rate;
    UPDATE profiles
    SET balance = balance - v_total_deduct_mnx,
        withdrawable_balance = GREATEST(withdrawable_balance - v_eligible_used, 0),
        eligible_mnx = GREATEST(eligible_mnx - v_eligible_used, 0),
        ton_balance = ton_balance + v_amount_out,
        eligible_ton = eligible_ton + v_eligible_ton_principal
    WHERE id = p_profile_id;
    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
    VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee_mnx, v_rate, 'completed');
    INSERT INTO transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap AVX->TON', 'MNX');
    RETURN jsonb_build_object(
      'success', true,
      'direction', p_direction,
      'amount_in', p_amount_in,
      'amount_out', v_amount_out,
      'fee', v_fee_mnx,
      'fee_token', 'AVX',
      'rate', v_rate,
      'new_mnx_balance', v_profile.balance - v_total_deduct_mnx,
      'new_ton_balance', v_profile.ton_balance + v_amount_out
    );
  END IF;

  v_total_deduct_ton := p_amount_in + v_fee_ton;
  IF v_profile.ton_balance < v_total_deduct_ton THEN
    RETURN jsonb_build_object('error', 'INSUFFICIENT_TON_BALANCE', 'message', 'Insufficient TON balance for swap and fee', 'ton_balance', v_profile.ton_balance);
  END IF;
  v_amount_out := p_amount_in / v_rate;
  IF v_amount_out <= 0 THEN
    RETURN jsonb_build_object('error', 'AMOUNT_TOO_SMALL', 'message', 'Swap amount too small');
  END IF;
  v_ineligible_ton_available := GREATEST(v_profile.ton_balance - v_profile.eligible_ton, 0);
  v_eligible_ton_burned := GREATEST(v_total_deduct_ton - v_ineligible_ton_available, 0);
  v_eligible_ton_principal := GREATEST(p_amount_in - v_ineligible_ton_available, 0);
  v_eligible_mnx_out := LEAST(v_eligible_ton_principal / v_rate, v_amount_out);
  UPDATE profiles
  SET ton_balance = ton_balance - v_total_deduct_ton,
      eligible_ton = GREATEST(eligible_ton - v_eligible_ton_burned, 0),
      balance = balance + v_amount_out,
      eligible_mnx = eligible_mnx + v_eligible_mnx_out
  WHERE id = p_profile_id;
  INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
  VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee_ton, v_rate, 'completed');
  INSERT INTO transactions (profile_id, type, amount, status, description, token)
  VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON->AVX', 'MNX');
  RETURN jsonb_build_object(
    'success', true,
    'direction', p_direction,
    'amount_in', p_amount_in,
    'amount_out', v_amount_out,
    'fee', v_fee_ton,
    'fee_token', 'TON',
    'rate', v_rate,
    'new_mnx_balance', v_profile.balance + v_amount_out,
    'new_ton_balance', v_profile.ton_balance - v_total_deduct_ton
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) TO service_role;
