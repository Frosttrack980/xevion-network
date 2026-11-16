/*
# Align TON withdrawal validation with the displayed TON balance

1. Purpose
- Fixes the mismatch where the withdrawal screen displays `profiles.ton_balance` but the database function still validates against the older eligible-only balance.
- Ensures a withdrawal request is created only when the requested amount is available in `profiles.ton_balance`.
- Returns the created withdrawal request ID so the edge function can confirm the saved request.

2. Modified Function
- `public.request_withdrawal(uuid, numeric, text, bigint)`
- Uses `profiles.ton_balance` for the balance check and deduction.
- Preserves Telegram profile ownership verification, paid-member requirements, wallet validation, minimum amount handling, and one non-rejected request per day.

3. Data Safety
- No tables, columns, or existing rows are deleted or rewritten.
- The balance deduction and withdrawal-request insert remain part of the same database function execution.

4. Security
- The function remains `SECURITY DEFINER` with a fixed `public` search path.
- The profile is locked and matched by both profile ID and Telegram ID before any balance change.
*/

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
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_today_count int;
  v_request_id uuid;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.verified_deposit = false OR v_profile.total_deposited = 0 THEN
    RETURN jsonb_build_object('error', 'FREE_MEMBER_BLOCKED');
  END IF;

  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_amount < 10 THEN
    RETURN jsonb_build_object('error', 'Minimum withdrawal is 10 TON');
  END IF;

  IF p_wallet IS NULL OR btrim(p_wallet) = '' THEN
    RETURN jsonb_build_object('error', 'Wallet address required');
  END IF;

  IF p_amount > v_profile.ton_balance THEN
    RETURN jsonb_build_object(
      'error', 'Amount exceeds withdrawable balance',
      'withdrawable', v_profile.ton_balance
    );
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id
    AND created_at::date = v_today
    AND status <> 'rejected';

  IF v_today_count >= 1 THEN
    RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
  END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, btrim(p_wallet), 'TON', 'pending')
  RETURNING id INTO v_request_id;

  UPDATE profiles
  SET ton_balance = ton_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$function$;
