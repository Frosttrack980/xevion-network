/*
# Configurable Swap Settings & Audit Log

## Summary
1. Extends `public.swap_settings` (row `id = 1`) non-destructively with admin-configurable swap controls while preserving the existing production `mnx_to_ton_rate`, `swap_fee_mnx`, `swap_fee_ton`, and live-market rate behavior (`rate_mode = 'market'`, `fee_type = 'fixed'`, `swaps_enabled = true`, `min_swap_amount = 1`, `max_swap_amount = NULL`).
2. Adds `public.swap_settings_audit_log` (restricted strictly to `service_role`) to track all administrative swap configuration changes.
3. Updates `public.swap_mnx_ton` to authoritatively enforce `swaps_enabled`, `min_swap_amount`, `max_swap_amount`, `rate_mode` (`market` vs independent `fixed` AVX->TON and TON->AVX rates), and `fee_type` (`fixed` vs `percentage`), with deterministic 6-decimal rounding matching the frontend estimate and preserving atomic `FOR UPDATE` row locks, withdrawal-eligibility invariants, and `service_role`-only execution permissions.
*/

-- 1. Ensure baseline row exists without overwriting existing production values
INSERT INTO public.swap_settings (id, mnx_to_ton_rate, swap_fee_mnx, swap_fee_ton)
VALUES (1, 1.0, 0.1, 0.1)
ON CONFLICT (id) DO NOTHING;

-- 2. Extend public.swap_settings non-destructively
ALTER TABLE public.swap_settings
  ADD COLUMN IF NOT EXISTS swaps_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS rate_mode text NOT NULL DEFAULT 'market',
  ADD COLUMN IF NOT EXISTS ton_to_mnx_rate numeric NOT NULL DEFAULT 1.0,
  ADD COLUMN IF NOT EXISTS fee_type text NOT NULL DEFAULT 'fixed',
  ADD COLUMN IF NOT EXISTS fee_percentage numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS min_swap_amount numeric NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS max_swap_amount numeric NULL,
  ADD COLUMN IF NOT EXISTS updated_by text NULL;

ALTER TABLE public.swap_settings
  DROP CONSTRAINT IF EXISTS swap_settings_rate_mode_check,
  ADD CONSTRAINT swap_settings_rate_mode_check CHECK (rate_mode IN ('market', 'fixed')),
  DROP CONSTRAINT IF EXISTS swap_settings_mnx_to_ton_rate_check,
  ADD CONSTRAINT swap_settings_mnx_to_ton_rate_check CHECK (mnx_to_ton_rate > 0 AND mnx_to_ton_rate <= 1000000),
  DROP CONSTRAINT IF EXISTS swap_settings_ton_to_mnx_rate_check,
  ADD CONSTRAINT swap_settings_ton_to_mnx_rate_check CHECK (ton_to_mnx_rate > 0 AND ton_to_mnx_rate <= 1000000),
  DROP CONSTRAINT IF EXISTS swap_settings_fee_type_check,
  ADD CONSTRAINT swap_settings_fee_type_check CHECK (fee_type IN ('fixed', 'percentage')),
  DROP CONSTRAINT IF EXISTS swap_settings_swap_fee_mnx_check,
  ADD CONSTRAINT swap_settings_swap_fee_mnx_check CHECK (swap_fee_mnx >= 0 AND swap_fee_mnx <= 100000),
  DROP CONSTRAINT IF EXISTS swap_settings_swap_fee_ton_check,
  ADD CONSTRAINT swap_settings_swap_fee_ton_check CHECK (swap_fee_ton >= 0 AND swap_fee_ton <= 100000),
  DROP CONSTRAINT IF EXISTS swap_settings_fee_percentage_check,
  ADD CONSTRAINT swap_settings_fee_percentage_check CHECK (fee_percentage >= 0 AND fee_percentage < 100),
  DROP CONSTRAINT IF EXISTS swap_settings_min_swap_amount_check,
  ADD CONSTRAINT swap_settings_min_swap_amount_check CHECK (min_swap_amount > 0 AND min_swap_amount <= 1000000),
  DROP CONSTRAINT IF EXISTS swap_settings_max_swap_amount_check,
  ADD CONSTRAINT swap_settings_max_swap_amount_check CHECK (
    max_swap_amount IS NULL
    OR (max_swap_amount >= min_swap_amount AND max_swap_amount <= 1000000000)
  );

-- Keep public SELECT scoped to non-sensitive config columns (hide updated_by from anon/authenticated)
REVOKE ALL PRIVILEGES ON TABLE public.swap_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  mnx_to_ton_rate,
  ton_to_mnx_rate,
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

-- 3. Create swap_settings_audit_log table (service_role only)
CREATE TABLE IF NOT EXISTS public.swap_settings_audit_log (
  id bigserial PRIMARY KEY,
  old_settings jsonb,
  new_settings jsonb NOT NULL,
  updated_by text,
  changed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.swap_settings_audit_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.swap_settings_audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.swap_settings_audit_log TO service_role;
GRANT USAGE ON SEQUENCE public.swap_settings_audit_log_id_seq TO service_role;

-- 4. Update authoritative swap_mnx_ton(uuid, bigint, text, numeric, numeric)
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
    v_rate := 1 / p_ton_market_price;
    IF p_direction = 'mnx_to_ton' THEN
      v_output_multiplier := v_rate;
    ELSE
      v_output_multiplier := p_ton_market_price;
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

-- Keep 4-arg signature consistent by delegating to the 5-arg authoritative function
CREATE OR REPLACE FUNCTION public.swap_mnx_ton(
  p_profile_id uuid,
  p_tg_id bigint,
  p_direction text,
  p_amount_in numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN public.swap_mnx_ton(p_profile_id, p_tg_id, p_direction, p_amount_in, NULL::numeric);
END;
$function$;

-- Preserve strict service_role-only RPC execution grants
REVOKE ALL ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric) TO service_role;

REVOKE ALL ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.swap_mnx_ton(uuid, bigint, text, numeric, numeric) TO service_role;
