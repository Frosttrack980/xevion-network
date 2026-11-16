/*
# Lower the system withdrawal minimum to 0.5 MNX

1. Purpose
- Changes the server-enforced minimum withdrawal amount from 10 MNX to 0.5 MNX.
- Keeps the current free-member rule: free members may withdraw up to the minimum amount, while larger withdrawals still require a verified deposit.

2. Modified Tables
- No tables, columns, rows, indexes, RLS policies, or permissions are changed.

3. Modified Functions
- `request_withdrawal(uuid, numeric, text, bigint)`
  - Uses 0.5 MNX as the minimum amount.
  - Keeps Telegram profile ownership verification, daily request limits, balance checks, and all existing withdrawal bookkeeping.

4. Interface Behavior
- The visible withdrawal form does not advertise the minimum amount.
- The form validates against the same 0.5 MNX rule before submission.

5. Important Notes
- Existing withdrawal requests are unchanged.
- No user balances are changed by this update.
- The function is replaced additively and uses the existing security model.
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
  v_request_id uuid;
  v_min_withdrawal numeric := 0.5;
  v_today date := CURRENT_DATE;
  v_today_count integer;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object('error', 'Amount is below the minimum withdrawal amount');
  END IF;

  IF v_profile.total_deposited = 0
     AND NOT v_profile.verified_deposit
     AND p_amount > v_min_withdrawal THEN
    RETURN jsonb_build_object(
      'error', 'FREE_MEMBER_BLOCKED',
      'message', 'Free members must make a deposit before withdrawing more than 0.5 MNX.'
    );
  END IF;

  IF p_amount > v_profile.withdrawable_balance THEN
    RETURN jsonb_build_object('error', 'Amount exceeds withdrawable balance', 'withdrawable', v_profile.withdrawable_balance);
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id AND created_at::date = v_today;

  IF v_today_count >= 1 THEN
    RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
  END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending')
  RETURNING id INTO v_request_id;

  UPDATE profiles
  SET balance = balance - p_amount,
      withdrawable_balance = withdrawable_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  INSERT INTO notifications (profile_id, title, message, type, event_key)
  VALUES (
    p_profile_id,
    '📥 Withdrawal Request Received',
    'Your withdrawal request has been submitted successfully and is awaiting review by our team.' || E'\n\n' ||
    '⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' ||
    '📩 We''ll notify you once your payment has been sent.' || E'\n' ||
    '— Mintrix Team',
    'info',
    'withdrawal:' || v_request_id::text || ':received'
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true);
END;
$function$;
