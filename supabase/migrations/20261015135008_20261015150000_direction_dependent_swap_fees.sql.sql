/*
# Direction-dependent swap fees

## Summary
Updates the `swap_mnx_ton` function to charge fees in the source token:
- MNX → TON: 0.1 MNX fee (unchanged)
- TON → MNX: 0.1 TON fee (was 0.1 MNX deducted from output)

Also adds a `swap_fee_ton` column to `swap_settings` so the TON fee is configurable.

## Modified Tables
- `swap_settings`: adds `swap_fee_ton` column (numeric, default 0.1)

## Modified Functions
- `swap_mnx_ton`: now charges `swap_fee_mnx` for MNX→TON and `swap_fee_ton` for TON→MNX.
  The fee is deducted from the input amount (source token), not the output.

## Important Notes
1. MNX→TON: user pays `amount + 0.1 MNX`, receives `amount * rate` TON
2. TON→MNX: user pays `amount + 0.1 TON`, receives `amount / rate` MNX
3. The `fee` column in `swap_transactions` now records the fee in the source token
4. Existing swap history is unchanged
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'swap_settings' AND column_name = 'swap_fee_ton'
  ) THEN
    ALTER TABLE swap_settings ADD COLUMN swap_fee_ton numeric NOT NULL DEFAULT 0.1;
  END IF;
END $$;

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
  v_fee_mnx numeric;
  v_fee_ton numeric;
  v_amount_out numeric;
  v_total_deduct_mnx numeric;
  v_total_deduct_ton numeric;
BEGIN
  SELECT * INTO v_settings FROM swap_settings WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Swap settings not configured');
  END IF;
  v_rate := v_settings.mnx_to_ton_rate;
  v_fee_mnx := v_settings.swap_fee_mnx;
  v_fee_ton := v_settings.swap_fee_ton;

  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found or access denied');
  END IF;

  IF p_direction NOT IN ('mnx_to_ton', 'ton_to_mnx') THEN
    RETURN jsonb_build_object('error', 'Invalid swap direction');
  END IF;

  IF p_amount_in <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_direction = 'mnx_to_ton' THEN
    v_total_deduct_mnx := p_amount_in + v_fee_mnx;

    IF v_profile.balance < v_total_deduct_mnx THEN
      RETURN jsonb_build_object(
        'error', 'INSUFFICIENT_BALANCE',
        'message', 'Insufficient MNX balance for swap and fee',
        'balance', v_profile.balance
      );
    END IF;

    v_amount_out := p_amount_in * v_rate;

    UPDATE profiles
    SET balance = balance - v_total_deduct_mnx,
        withdrawable_balance = withdrawable_balance - LEAST(v_total_deduct_mnx, withdrawable_balance),
        ton_balance = ton_balance + v_amount_out
    WHERE id = p_profile_id;

    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
    VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee_mnx, v_rate, 'completed');

    INSERT INTO transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'swap', -v_total_deduct_mnx, 'completed', 'Swap MNX→TON', 'MNX');

    RETURN jsonb_build_object(
      'success', true,
      'direction', p_direction,
      'amount_in', p_amount_in,
      'amount_out', v_amount_out,
      'fee', v_fee_mnx,
      'fee_token', 'MNX',
      'rate', v_rate,
      'new_mnx_balance', v_profile.balance - v_total_deduct_mnx,
      'new_ton_balance', v_profile.ton_balance + v_amount_out
    );

  ELSE
    v_total_deduct_ton := p_amount_in + v_fee_ton;

    IF v_profile.ton_balance < v_total_deduct_ton THEN
      RETURN jsonb_build_object(
        'error', 'INSUFFICIENT_TON_BALANCE',
        'message', 'Insufficient TON balance for swap and fee',
        'ton_balance', v_profile.ton_balance
      );
    END IF;

    v_amount_out := p_amount_in / v_rate;

    IF v_amount_out <= 0 THEN
      RETURN jsonb_build_object(
        'error', 'AMOUNT_TOO_SMALL',
        'message', 'Swap amount too small after fee'
      );
    END IF;

    UPDATE profiles
    SET ton_balance = ton_balance - v_total_deduct_ton,
        balance = balance + v_amount_out,
        withdrawable_balance = withdrawable_balance + v_amount_out
    WHERE id = p_profile_id;

    INSERT INTO swap_transactions (profile_id, direction, amount_in, amount_out, fee, rate, status)
    VALUES (p_profile_id, p_direction, p_amount_in, v_amount_out, v_fee_ton, v_rate, 'completed');

    INSERT INTO transactions (profile_id, type, amount, status, description, token)
    VALUES (p_profile_id, 'swap', v_amount_out, 'completed', 'Swap TON→MNX', 'MNX');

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
  END IF;
END;
$$;
