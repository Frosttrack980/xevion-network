/*
# Enforce minimum swap amount and fixed swap fee

1. Purpose
- Require every MNX ↔ TON swap to exchange at least 1 unit of the input token.
- Require the swap fee to remain exactly 0.1 for both directions.

2. Modified Database Objects
- `swap_settings`: normalizes the existing swap fee values to 0.1.
- `public.swap_mnx_ton`: rejects input amounts below 1 and uses a fixed 0.1 fee.

3. Security and Integrity
- The rule is enforced inside the existing SECURITY DEFINER transaction function so callers cannot bypass the minimum through a direct RPC call.
- Existing profile ownership, balance checks, locking, and transaction recording remain unchanged.

4. Important Notes
- No tables, columns, or user data are removed.
- The fee continues to follow the existing swap accounting behavior for each direction.
*/

UPDATE public.swap_settings
SET swap_fee_mnx = 0.1,
    swap_fee_ton = 0.1
WHERE id = 1;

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
AS $$
DECLARE
  v_profile RECORD;
  v_settings RECORD;
  v_rate numeric;
  v_fee numeric := 0.1;
  v_amount_out numeric;
  v_total_deduct_mnx numeric;
BEGIN
  SELECT * INTO v_settings FROM swap_settings WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Swap settings not configured');
  END IF;
  v_rate := v_settings.mnx_to_ton_rate;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found or access denied');
  END IF;

  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN
    RETURN jsonb_build_object('error', 'Invalid swap direction');
  END IF;

  IF p_amount_in < 1 THEN
    RETURN jsonb_build_object('error', 'MINIMUM_AMOUNT', 'message', 'Minimum swap amount is 1');
  END IF;

  IF p_direction = 'mnx_to_ton' THEN
    v_total_deduct_mnx := p_amount_in + v_fee;

    IF v_profile.balance < v_total_deduct_mnx THEN
      RETURN jsonb_build_object('error', 'INSUFFICIENT_BALANCE', 'message', 'Insufficient MNX balance for swap and fee', 'balance', v_profile.balance);
    END IF;

    v_amount_out := p_amount_in * v_rate;

    UPDATE profiles
    SET balance = balance - v_total_deduct_mnx,
        withdrawable_balance = withdrawable_balance - LEAST(v_total_deduct_mnx, withdrawable_balance),
        ton_balance = ton_balance + v_amount_out
    WHERE id = p_profile_id;

    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
    VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');

    INSERT INTO transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap MNX→TON', 'MNX');

    RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee, 'rate', v_rate, 'new_mnx_balance', v_profile.balance - v_total_deduct_mnx, 'new_ton_balance', v_profile.ton_balance + v_amount_out);
  ELSE
    IF v_profile.ton_balance < p_amount_in THEN
      RETURN jsonb_build_object('error', 'INSUFFICIENT_TON_BALANCE', 'message', 'Insufficient TON balance for swap', 'ton_balance', v_profile.ton_balance);
    END IF;

    v_amount_out := (p_amount_in / v_rate) - v_fee;

    IF v_amount_out <= 0 THEN
      RETURN jsonb_build_object('error', 'AMOUNT_TOO_SMALL', 'message', 'Swap amount too small after fee');
    END IF;

    UPDATE profiles
    SET ton_balance = ton_balance - p_amount_in,
        balance = balance + v_amount_out,
        withdrawable_balance = withdrawable_balance + v_amount_out
    WHERE id = p_profile_id;

    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
    VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee, v_rate, 'completed');

    INSERT INTO transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON→MNX', 'MNX');

    RETURN jsonb_build_object('success', true, 'direction', p_direction, 'amount_in', p_amount_in, 'amount_out', v_amount_out, 'fee', v_fee, 'rate', v_rate, 'new_mnx_balance', v_profile.balance + v_amount_out, 'new_ton_balance', v_profile.ton_balance - p_amount_in);
  END IF;
END;
$$;