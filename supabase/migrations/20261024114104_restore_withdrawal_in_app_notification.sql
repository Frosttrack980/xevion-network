/*
# Restore in-app withdrawal notifications

1. Purpose
- Restore the user-facing in-app notification created when a TON withdrawal request is submitted.
- Keep the existing Telegram bot notification in the withdrawal edge function.
- Preserve the corrected TON balance validation and request ID response.

2. Modified Function
- `public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)`
  - Inserts a durable notification after the withdrawal request is created.
  - Uses the withdrawal request ID as the event key so retries cannot create duplicates.
  - Continues validating and deducting `profiles.ton_balance`.
  - Continues returning `request_id` for confirmation.
  - Continues allowing same-day retry only after rejected requests.

3. Modified Tables
- `notifications`
  - No columns or rows are removed.
  - Uses the existing `event_key` idempotency column and unique index.

4. Security
- The notification is inserted by the existing SECURITY DEFINER function, not by the browser.
- Telegram identity and profile ownership checks remain unchanged.
- No RLS policies, grants, or table access rules are changed.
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

  INSERT INTO notifications (profile_id, title, message, type, event_key)
  VALUES (
    p_profile_id,
    'Withdrawal Request Received',
    'Your TON withdrawal request has been submitted successfully and is awaiting review.' || E'\n\n' ||
    'Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' ||
    'We''ll notify you once your payment has been sent.',
    'info',
    'withdrawal:' || v_request_id::text || ':received'
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$function$;
