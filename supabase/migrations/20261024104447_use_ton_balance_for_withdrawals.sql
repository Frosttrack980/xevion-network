/*
# Use TON balance for TON withdrawals

1. Purpose
- Correct the withdrawal balance source so TON withdrawals are validated against the user's TON balance.
- The previous check used `profiles.withdrawable_balance`, which is the MNX-side balance and caused valid TON withdrawals to be rejected.

2. Modified Function
- `public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)`
  - Validate requested amount against `profiles.ton_balance`.
  - Deduct the requested amount from `profiles.ton_balance` after creating the request.
  - Keep the existing rule that rejected withdrawals do not block a same-day retry.

3. Security
- The function remains `SECURITY DEFINER` with `search_path` fixed to `public`.
- Telegram profile ownership verification and all existing withdrawal checks remain in place.
- No tables, columns, grants, or RLS policies are added or removed.

4. Behavior
- The withdrawal screen and server now use the same TON balance.
- MNX balance no longer affects TON withdrawal eligibility.
- Pending, approved, and paid withdrawals still enforce one request per day.
- Rejected withdrawals can still be retried on the same day.
*/

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_today_count int;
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

  IF p_amount > v_profile.ton_balance THEN
    RETURN jsonb_build_object('error', 'Amount exceeds withdrawable balance', 'withdrawable', v_profile.ton_balance);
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
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending');

  UPDATE profiles
  SET ton_balance = ton_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  RETURN jsonb_build_object('success', true);
END;
$function$;
