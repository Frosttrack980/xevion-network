/*
# Restore in-app withdrawal request notifications

1. Purpose
- Restore the notification shown inside the Mintrix Notifications screen after a withdrawal request is successfully submitted.
- Keep the existing Telegram notification flow unchanged.
- Keep the current TON eligibility validation and balance deduction unchanged.

2. Modified Functions
- `public.request_withdrawal(p_profile_id uuid, p_amount numeric, p_wallet text, p_tg_id bigint)`
  - Inserts a durable in-app notification after creating the withdrawal request.
  - Includes the created withdrawal request ID in the idempotency key.
  - Returns the created request ID as before.

3. Modified Tables
- `notifications`
  - No columns or existing rows are removed.
  - Uses the existing `event_key` unique index and `withdrawal_request_id` relationship.

4. Security
- The notification is created inside the existing SECURITY DEFINER function, not by the browser.
- Telegram ID ownership validation remains required.
- The function keeps its fixed `public` search path.

5. Important Notes
- The notification is inserted only after all withdrawal validation passes and the request row is created.
- Retrying the same database operation cannot create a duplicate notification because the event key is unique.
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

  IF p_amount > v_profile.eligible_ton THEN
    RETURN jsonb_build_object('error', 'Amount exceeds withdrawable balance', 'withdrawable', v_profile.eligible_ton);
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
  SET ton_balance = ton_balance - p_amount,
      eligible_ton = eligible_ton - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
  VALUES (
    p_profile_id,
    'Withdrawal Request Received',
    'Your withdrawal request for ' || p_amount::text || ' TON has been submitted successfully and is awaiting review.' || E'\n\n' ||
    'Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' ||
    'We''ll notify you once your payment has been sent.',
    'info',
    'withdrawal:' || v_request_id::text || ':received',
    v_request_id
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$function$;
