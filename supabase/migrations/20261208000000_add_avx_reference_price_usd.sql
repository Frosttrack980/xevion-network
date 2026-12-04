/*
# Add avx_reference_price_usd to swap_settings

## Summary
1. Adds `avx_reference_price_usd numeric NOT NULL DEFAULT 1.00` to `public.swap_settings` with positive range validation (`> 0 AND <= 1000000`), preserving all existing settings, balances, and swap history.
2. Includes `avx_reference_price_usd` in the column-level `SELECT` grant on `public.swap_settings` for `anon, authenticated` while keeping `updated_by` restricted to `service_role`.
3. Updates `public.swap_mnx_ton(uuid, bigint, text, numeric, numeric)` so Live Market Price mode calculates:
   - `AVX -> TON` rate = `avx_reference_price_usd / live_ton_usd_price`
   - `TON -> AVX` rate = `live_ton_usd_price / avx_reference_price_usd`
   while Custom Fixed Rates mode remains completely independent of `avx_reference_price_usd`.
*/

ALTER TABLE public.swap_settings
  ADD COLUMN IF NOT EXISTS avx_reference_price_usd numeric NOT NULL DEFAULT 1.00;

ALTER TABLE public.swap_settings
  DROP CONSTRAINT IF EXISTS swap_settings_avx_reference_price_usd_check,
  ADD CONSTRAINT swap_settings_avx_reference_price_usd_check CHECK (
    avx_reference_price_usd > 0 AND avx_reference_price_usd <= 1000000
  );

REVOKE ALL PRIVILEGES ON TABLE public.swap_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  mnx_to_ton_rate,
  ton_to_mnx_rate,
  avx_reference_price_usd,
  rate_mode,
  swap_fee_mnx,
  swap_fee_ton,
  fee_type,
  fee_percentage,
  min_swap_amount,
  max_swap_amount,
  swaps_enabled,
  updated_at
) ON TABLE public.swap_settings TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.swap_settings TO service_role;

CREATE OR REPLACE FUNCTION public.swap_mnx_ton(
  p_profile_id uuid,
  p_tg_id bigint,
  p_direction text,
  p_amount_in numeric,
  p_ton_market_price numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_settings RECORD;
  v_rate_mode text;
  v_fee_type text;
  v_avx_ref_usd numeric;
  v_rate numeric;
  v_output_multiplier numeric;
  v_fee numeric;
  v_amount_out numeric;
  v_total_deduct_mnx numeric;
  v_total_deduct_ton numeric;
  v_min_amount numeric;
  v_ineligible_mnx_available numeric;
  v_eligible_used numeric;
  v_eligible_principal_used numeric;
  v_ineligible_ton_available numeric;
  v_eligible_ton_burned numeric;
  v_eligible_ton_principal numeric;
  v_eligible_mnx_out numeric;
BEGIN
  IF p_amount_in IS NULL
     OR p_amount_in = 'NaN'::numeric
     OR p_amount_in = 'Infinity'::numeric
     OR p_amount_in <= 0 THEN
    RETURN jsonb_build_object('error', 'AMOUNT_INVALID', 'message', 'Amount must be positive');
  END IF;

  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN
    RETURN jsonb_build_object('error', 'INVALID_DIRECTION', 'message', 'Invalid swap direction');
  END IF;

  SELECT * INTO v_settings FROM public.swap_settings WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'SETTINGS_MISSING', 'message', 'Swap settings not configured');
  END IF;

  IF NOT COALESCE(v_settings.swaps_enabled, true) THEN
    RETURN jsonb_build_object('error', 'SWAPS_DISABLED', 'message', 'Swaps are temporarily disabled.');
  END IF;

  v_min_amount := COALESCE(v_settings.min_swap_amount, 1);
  IF p_amount_in < v_min_amount THEN
    RETURN jsonb_build_object(
      'error', 'MINIMUM_AMOUNT',
      'message', 'Minimum swap amount is ' || regexp_replace(v_min_amount::text, '(\.\d*?[1-9])0+$|\.0+$', '\1')
    );
  END IF;

  IF v_settings.max_swap_amount IS NOT NULL AND p_amount_in > v_settings.max_swap_amount THEN
    RETURN jsonb_build_object(
      'error', 'MAXIMUM_AMOUNT',
      'message', 'Maximum swap amount is ' || regexp_replace(v_settings.max_swap_amount::text, '(\.\d*?[1-9])0+$|\.0+$', '\1')
    );
  END IF;

  v_rate_mode := COALESCE(v_settings.rate_mode, 'market');
  IF v_rate_mode = 'fixed' THEN
    IF p_direction = 'mnx_to_ton' THEN
      v_rate := v_settings.mnx_to_ton_rate;
      v_output_multiplier := v_settings.mnx_to_ton_rate;
    ELSE
      v_rate := v_settings.ton_to_mnx_rate;
      v_output_multiplier := v_settings.ton_to_mnx_rate;
    END IF;
    IF v_rate IS NULL OR v_rate <= 0 OR v_rate > 1000000 THEN
      RETURN jsonb_build_object('error', 'INVALID_RATE', 'message', 'Configured swap rate is invalid');
    END IF;
  ELSE
    IF p_ton_market_price IS NULL
       OR p_ton_market_price = 'NaN'::numeric
       OR p_ton_market_price = 'Infinity'::numeric
       OR p_ton_market_price <= 0
       OR p_ton_market_price > 1000000 THEN
      RETURN jsonb_build_object('error', 'PRICE_UNAVAILABLE', 'message', 'Live TON market price is invalid or unavailable');
    END IF;
    v_avx_ref_usd := COALESCE(v_settings.avx_reference_price_usd, 1.00);
    IF v_avx_ref_usd IS NULL
       OR v_avx_ref_usd = 'NaN'::numeric
       OR v_avx_ref_usd = 'Infinity'::numeric
       OR v_avx_ref_usd <= 0
       OR v_avx_ref_usd > 1000000 THEN
      RETURN jsonb_build_object('error', 'INVALID_RATE', 'message', 'Configured AVX reference price is invalid');
    END IF;
    v_rate := v_avx_ref_usd / p_ton_market_price;
    IF p_direction = 'mnx_to_ton' THEN
      v_output_multiplier := v_avx_ref_usd / p_ton_market_price;
    ELSE
      v_output_multiplier := p_ton_market_price / v_avx_ref_usd;
    END IF;
  END IF;

  v_fee_type := COALESCE(v_settings.fee_type, 'fixed');
  IF v_fee_type = 'percentage' THEN
    v_fee := ROUND(p_amount_in * (COALESCE(v_settings.fee_percentage, 0) / 100.0), 6);
  ELSE
    v_fee := CASE
      WHEN p_direction = 'mnx_to_ton' THEN COALESCE(v_settings.swap_fee_mnx, 0.1)
      ELSE COALESCE(v_settings.swap_fee_ton, 0.1)
    END;
  END IF;

  IF v_fee IS NULL OR v_fee < 0 THEN
    RETURN jsonb_build_object('error', 'INVALID_FEE', 'message', 'Configured swap fee is invalid');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'ACCESS_DENIED', 'message', 'Profile not found or access denied');
  END IF;
  IF v_profile.is_banned THEN
    RETURN jsonb_build_object('error', 'ACCOUNT_RESTRICTED', 'message', 'Account is restricted');
  END IF;

  v_amount_out := ROUND(p_amount_in * v_output_multiplier, 6);
  IF v_amount_out <= 0 THEN
    RETURN jsonb_build_object('error', 'AMOUNT_TOO_SMALL', 'message', 'Swap amount too small');
  END IF;

  IF p_direction = 'mnx_to_ton' THEN
    v_total_deduct_mnx := p_amount_in + v_fee;
    IF v_profile.balance < v_total_deduct_mnx THEN
      RETURN jsonb_build_object(
        'error', 'INSUFFICIENT_BALANCE',
        'message', 'Insufficient AVX balance for swap and fee',
        'balance', v_profile.balance
      );
    END IF;

    v_ineligible_mnx_available := GREATEST(v_profile.balance - v_profile.eligible_mnx, 0);
    v_eligible_used := LEAST(GREATEST(v_total_deduct_mnx - v_ineligible_mnx_available, 0), v_profile.eligible_mnx);
    v_eligible_principal_used := LEAST(GREATEST(p_amount_in - GREATEST(v_ineligible_mnx_available - v_fee, 0), 0), v_eligible_used);
    v_eligible_ton_principal := LEAST(ROUND(v_eligible_principal_used * v_output_multiplier, 6), v_amount_out);

    UPDATE public.profiles
    SET balance = balance - v_total_deduct_mnx,
        withdrawable_balance = GREATEST(withdrawable_balance - v_eligible_used, 0),
        eligible_mnx = GREATEST(eligible_mnx - v_eligible_used, 0),
        ton_balance = ton_balance + v_amount_out,
        eligible_ton = eligible_ton + v_eligible_ton_principal
    WHERE id = p_profile_id;

    INSERT INTO public.swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
    VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');

    INSERT INTO public.transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap AVX->TON', 'MNX');

    RETURN jsonb_build_object(
      'success', true,
      'direction', p_direction,
      'rate_mode', v_rate_mode,
      'fee_type', v_fee_type,
      'amount_in', p_amount_in,
      'amount_out', v_amount_out,
      'fee', v_fee,
      'fee_token', 'AVX',
      'rate', v_rate,
      'new_mnx_balance', v_profile.balance - v_total_deduct_mnx,
      'new_ton_balance', v_profile.ton_balance + v_amount_out
    );
  END IF;

  v_total_deduct_ton := p_amount_in + v_fee;
  IF v_profile.ton_balance < v_total_deduct_ton THEN
    RETURN jsonb_build_object(
      'error', 'INSUFFICIENT_TON_BALANCE',
      'message', 'Insufficient TON balance for swap and fee',
      'ton_balance', v_profile.ton_balance
    );
  END IF;

  v_ineligible_ton_available := GREATEST(v_profile.ton_balance - v_profile.eligible_ton, 0);
  v_eligible_ton_burned := LEAST(GREATEST(v_total_deduct_ton - v_ineligible_ton_available, 0), v_profile.eligible_ton);
  v_eligible_ton_principal := LEAST(GREATEST(p_amount_in - v_ineligible_ton_available, 0), v_eligible_ton_burned);
  v_eligible_mnx_out := LEAST(ROUND(v_eligible_ton_principal * v_output_multiplier, 6), v_amount_out);

  UPDATE public.profiles
  SET ton_balance = ton_balance - v_total_deduct_ton,
      eligible_ton = GREATEST(eligible_ton - v_eligible_ton_burned, 0),
      balance = balance + v_amount_out,
      eligible_mnx = eligible_mnx + v_eligible_mnx_out
  WHERE id = p_profile_id;

  INSERT INTO public.swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
  VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');

  INSERT INTO public.transactions (profile_id, type, amount, status, description, token)
  VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON->AVX', 'MNX');

  RETURN jsonb_build_object(
    'success', true,
    'direction', p_direction,
    'rate_mode', v_rate_mode,
    'fee_type', v_fee_type,
    'amount_in', p_amount_in,
    'amount_out', v_amount_out,
    'fee', v_fee,
    'fee_token', 'TON',
    'rate', v_rate,
    'new_mnx_balance', v_profile.balance + v_amount_out,
    'new_ton_balance', v_profile.ton_balance - v_total_deduct_ton
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric) TO service_role;

REVOKE ALL ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) TO service_role;
