/*
# Return the created withdrawal request ID

1. Purpose
- Fix the false confirmation error shown after a withdrawal request is successfully inserted.
- The request function must return the new row ID because the withdrawal edge function uses it to confirm the saved request and deliver the notification.

2. Modified Function
- `public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)`
  - Capture the inserted withdrawal request ID with `RETURNING id`.
  - Include `request_id` in the successful response.
  - Continue validating and deducting from `profiles.ton_balance`.
  - Continue excluding rejected requests from the same-day limit.

3. Security
- The function remains `SECURITY DEFINER` with `search_path` fixed to `public`.
- Telegram profile ownership validation and existing withdrawal checks remain unchanged.
- No tables, columns, grants, or RLS policies are added or removed.

4. Behavior
- A successfully created withdrawal now returns confirmation correctly.
- A pending withdrawal remains visible as pending rather than producing a misleading error.
- A second request while a non-rejected request exists today is still blocked by the daily limit.
*/

CREATE OR REPLACE FUNCTION public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_request_id uuid;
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
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending')
  RETURNING id INTO v_request_id;

  UPDATE profiles
  SET ton_balance = ton_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$function$;
