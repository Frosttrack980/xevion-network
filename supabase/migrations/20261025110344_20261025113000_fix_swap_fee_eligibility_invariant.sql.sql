/*
# Fix swap fee eligibility accounting

1. Plain-English change
- When a user swaps MNX and the fee consumes the remaining balance, the fee is now removed from the same eligible source bucket as the rest of the debit.
- The swap output remains eligible only for the principal amount, never for the fee.
- This prevents a valid full-balance swap from failing the database safety constraint.

2. Modified functions
- `public.swap_mnx_ton(uuid, bigint, text, numeric)`
- `public.swap_mnx_ton(uuid, bigint, text, numeric, numeric)`

3. Data safety
- No existing balances, transactions, or withdrawal requests are changed.
- Only future swaps use the corrected accounting.

4. Security
- Existing Telegram profile ownership checks, SECURITY DEFINER behavior, and fixed search_path are preserved.
*/

CREATE OR REPLACE FUNCTION public.swap_mnx_ton(p_profile_id uuid, p_tg_id bigint, p_direction text, p_amount_in numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_settings RECORD;
  v_rate numeric;
  v_fee numeric := 0.1;
  v_amount_out numeric;
  v_total_deduct_mnx numeric;
  v_ineligible_mnx_available numeric;
  v_eligible_used numeric;
  v_eligible_principal_used numeric;
  v_ineligible_ton_available numeric;
  v_eligible_ton_burned numeric;
  v_eligible_ton_principal numeric;
  v_eligible_mnx_out numeric;
BEGIN
  SELECT * INTO v_settings FROM swap_settings WHERE id = 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Swap settings not configured'); END IF;
  v_rate := v_settings.mnx_to_ton_rate;
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Profile not found or access denied'); END IF;
  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN RETURN jsonb_build_object('error', 'Invalid swap direction'); END IF;
  IF p_amount_in < 1 THEN RETURN jsonb_build_object('error', 'MINIMUM_AMOUNT', 'message', 'Minimum swap amount is 1'); END IF;

  IF p_direction = 'mnx_to_ton' THEN
    v_total_deduct_mnx := p_amount_in + v_fee;
    IF v_profile.balance < v_total_deduct_mnx THEN RETURN jsonb_build_object('error', 'INSUFFICIENT_BALANCE', 'message', 'Insufficient MNX balance for swap and fee', 'balance', v_profile.balance); END IF;
    v_amount_out := p_amount_in * v_rate;
    v_ineligible_mnx_available := GREATEST(v_profile.balance - v_profile.eligible_mnx, 0);
    v_eligible_used := LEAST(GREATEST(v_total_deduct_mnx - v_ineligible_mnx_available, 0), v_profile.eligible_mnx);
    v_eligible_principal_used := LEAST(GREATEST(p_amount_in - GREATEST(v_ineligible_mnx_available - v_fee, 0), 0), v_eligible_used);
    v_eligible_ton_principal := v_eligible_principal_used * v_rate;
    UPDATE profiles SET balance = balance - v_total_deduct_mnx, withdrawable_balance = GREATEST(withdrawable_balance - v_eligible_used, 0), eligible_mnx = GREATEST(eligible_mnx - v_eligible_used, 0), ton_balance = ton_balance + v_amount_out, eligible_ton = eligible_ton + v_eligible_ton_principal WHERE id = p_profile_id;
    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status) VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');
    INSERT INTO transactions (profile_id, type, amount, status, description, token) VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap MNX->TON', 'MNX');
    RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee, 'rate', v_rate, 'new_mnx_balance', v_profile.balance - v_total_deduct_mnx, 'new_ton_balance', v_profile.ton_balance + v_amount_out);
  END IF;

  IF v_profile.ton_balance < p_amount_in THEN RETURN jsonb_build_object('error', 'INSUFFICIENT_TON_BALANCE', 'message', 'Insufficient TON balance for swap', 'ton_balance', v_profile.ton_balance); END IF;
  v_amount_out := (p_amount_in / v_rate) - v_fee;
  IF v_amount_out <= 0 THEN RETURN jsonb_build_object('error', 'AMOUNT_TOO_SMALL', 'message', 'Swap amount too small after fee'); END IF;
  v_ineligible_ton_available := GREATEST(v_profile.ton_balance - v_profile.eligible_ton, 0);
  v_eligible_ton_burned := GREATEST(p_amount_in + v_fee - v_ineligible_ton_available, 0);
  v_eligible_ton_principal := GREATEST(p_amount_in - v_ineligible_ton_available, 0);
  v_eligible_mnx_out := LEAST(v_eligible_ton_principal / v_rate, v_amount_out);
  UPDATE profiles SET ton_balance = ton_balance - p_amount_in, eligible_ton = GREATEST(eligible_ton - v_eligible_ton_burned, 0), balance = balance + v_amount_out, eligible_mnx = eligible_mnx + v_eligible_mnx_out WHERE id = p_profile_id;
  INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status) VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');
  INSERT INTO transactions (profile_id, type, amount, status, description, token) VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON->MNX', 'MNX');
  RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee, 'rate', v_rate, 'new_mnx_balance', v_profile.balance + v_amount_out, 'new_ton_balance', v_profile.ton_balance - p_amount_in);
END;
$function$;

CREATE OR REPLACE FUNCTION public.swap_mnx_ton(p_profile_id uuid, p_tg_id bigint, p_direction text, p_amount_in numeric, p_ton_market_price numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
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
  IF p_ton_market_price IS NULL OR p_ton_market_price <= 0 OR p_ton_market_price > 1000000 THEN RETURN jsonb_build_object('error', 'Live TON market price is invalid or unavailable'); END IF;
  SELECT * INTO v_settings FROM swap_settings WHERE id = 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Swap settings not configured'); END IF;
  v_rate := 1 / p_ton_market_price;
  v_fee_mnx := v_settings.swap_fee_mnx;
  v_fee_ton := v_settings.swap_fee_ton;
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Profile not found or access denied'); END IF;
  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN RETURN jsonb_build_object('error', 'Invalid swap direction'); END IF;
  IF p_amount_in <= 0 THEN RETURN jsonb_build_object('error', 'Amount must be positive'); END IF;

  IF p_direction = 'mnx_to_ton' THEN
    v_total_deduct_mnx := p_amount_in + v_fee_mnx;
    IF v_profile.balance < v_total_deduct_mnx THEN RETURN jsonb_build_object('error', 'INSUFFICIENT_BALANCE', 'message', 'Insufficient MNX balance for swap and fee', 'balance', v_profile.balance); END IF;
    v_amount_out := p_amount_in * v_rate;
    v_ineligible_mnx_available := GREATEST(v_profile.balance - v_profile.eligible_mnx, 0);
    v_eligible_used := LEAST(GREATEST(v_total_deduct_mnx - v_ineligible_mnx_available, 0), v_profile.eligible_mnx);
    v_eligible_principal_used := LEAST(GREATEST(p_amount_in - GREATEST(v_ineligible_mnx_available - v_fee_mnx, 0), 0), v_eligible_used);
    v_eligible_ton_principal := v_eligible_principal_used * v_rate;
    UPDATE profiles SET balance = balance - v_total_deduct_mnx, withdrawable_balance = GREATEST(withdrawable_balance - v_eligible_used, 0), eligible_mnx = GREATEST(eligible_mnx - v_eligible_used, 0), ton_balance = ton_balance + v_amount_out, eligible_ton = eligible_ton + v_eligible_ton_principal WHERE id = p_profile_id;
    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status) VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee_mnx, v_rate, 'completed');
    INSERT INTO transactions (profile_id, type, amount, status, description, token) VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap MNX->TON', 'MNX');
    RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee_mnx, 'fee_token', 'MNX', 'rate', v_rate, 'new_mnx_balance', v_profile.balance - v_total_deduct_mnx, 'new_ton_balance', v_profile.ton_balance + v_amount_out);
  END IF;

  v_total_deduct_ton := p_amount_in + v_fee_ton;
  IF v_profile.ton_balance < v_total_deduct_ton THEN RETURN jsonb_build_object('error', 'INSUFFICIENT_TON_BALANCE', 'message', 'Insufficient TON balance for swap and fee', 'ton_balance', v_profile.ton_balance); END IF;
  v_amount_out := p_amount_in / v_rate;
  v_ineligible_ton_available := GREATEST(v_profile.ton_balance - v_profile.eligible_ton, 0);
  v_eligible_ton_burned := GREATEST(v_total_deduct_ton - v_ineligible_ton_available, 0);
  v_eligible_ton_principal := GREATEST(p_amount_in - v_ineligible_ton_available, 0);
  v_eligible_mnx_out := LEAST(v_eligible_ton_principal / v_rate, v_amount_out);
  UPDATE profiles SET ton_balance = ton_balance - v_total_deduct_ton, eligible_ton = GREATEST(eligible_ton - v_eligible_ton_burned, 0), balance = balance + v_amount_out, eligible_mnx = eligible_mnx + v_eligible_mnx_out WHERE id = p_profile_id;
  INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status) VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee_ton, v_rate, 'completed');
  INSERT INTO transactions (profile_id, type, amount, status, description, token) VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON->MNX', 'MNX');
  RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee_ton, 'fee_token', 'TON', 'rate', v_rate, 'new_mnx_balance', v_profile.balance + v_amount_out, 'new_ton_balance', v_profile.ton_balance - v_total_deduct_ton);
END;
$function$;
