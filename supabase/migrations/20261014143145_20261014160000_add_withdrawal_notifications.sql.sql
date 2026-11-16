/*
# Add duplicate-safe withdrawal notifications

1. Purpose
- Sends the requested withdrawal notifications from the existing server-side withdrawal flows.
- Keeps notification creation inside the same database transaction as the withdrawal status change.
- Prevents duplicate notifications when an edge function or admin action is retried.

2. Modified Tables
- `notifications`
  - Adds `event_key` (text, nullable) as a durable idempotency key for system-generated events.
  - Adds a unique partial index so only non-null event keys must be unique.
- No withdrawal, transaction, profile, or existing notification rows are deleted or changed.

3. Modified Functions
- `request_withdrawal(uuid, numeric, text, bigint)`
  - Creates the received notification only after a valid withdrawal request row is inserted.
  - Uses the withdrawal request ID in the event key.
- `process_withdrawal_admin(uuid, text, text, text)`
  - Creates the rejection notification only after the request is successfully rejected.
  - Creates the payment notification only after a non-empty transaction hash is supplied and the request is marked paid.
  - Uses one event key per withdrawal outcome to prevent duplicates.

4. Notification Content
- Received: withdrawal submitted and awaiting review, with the 24-hour processing expectation.
- Rejected: withdrawal declined after review, with support guidance.
- Paid: payment successfully processed and sent to the designated wallet.

5. Security and Integrity
- Existing RLS policies, permissions, ownership checks, balance handling, and withdrawal status rules are preserved.
- Notifications are inserted by existing SECURITY DEFINER database functions, not by the browser.
- A paid notification cannot be created by this flow without a transaction hash.
- All changes are additive and idempotent.
*/

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS event_key text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_event_key
  ON public.notifications (event_key)
  WHERE event_key IS NOT NULL;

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
  v_min_withdrawal numeric := 10.0;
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
    RETURN jsonb_build_object('error', 'Minimum withdrawal is 10 MNX', 'min', v_min_withdrawal);
  END IF;

  IF v_profile.total_deposited = 0
     AND NOT v_profile.verified_deposit
     AND p_amount > v_min_withdrawal THEN
    RETURN jsonb_build_object(
      'error', 'FREE_MEMBER_BLOCKED',
      'message', 'Free members must make a deposit before withdrawing more than 10 MNX.'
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

CREATE OR REPLACE FUNCTION public.process_withdrawal_admin(
  p_request_id uuid,
  p_action text,
  p_admin_note text DEFAULT NULL,
  p_tx_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_request RECORD;
  v_profile RECORD;
BEGIN
  SELECT * INTO v_request
  FROM withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Withdrawal request not found');
  END IF;

  IF v_request.status != 'pending' AND v_request.status != 'approved' THEN
    RETURN jsonb_build_object('error', 'Request already processed', 'status', v_request.status);
  END IF;

  IF p_action = 'approve' THEN
    UPDATE withdrawal_requests
    SET status = 'approved', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;

    RETURN jsonb_build_object('success', true, 'status', 'approved');

  ELSIF p_action = 'reject' THEN
    SELECT * INTO v_profile FROM profiles WHERE id = v_request.profile_id FOR UPDATE;

    UPDATE profiles
    SET balance = balance + v_request.amount,
        withdrawable_balance = withdrawable_balance + v_request.amount
    WHERE id = v_request.profile_id;

    UPDATE withdrawal_requests
    SET status = 'rejected', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;

    UPDATE transactions
    SET status = 'rejected', admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'pending';

    INSERT INTO notifications (profile_id, title, message, type, event_key)
    VALUES (
      v_request.profile_id,
      '⚠️ Withdrawal Request Update',
      'Your withdrawal request has been declined after review.' || E'\n\n' ||
      '💬 If you have any questions or believe this decision was made in error, please contact Mintrix Support for assistance.' || E'\n' ||
      '— Mintrix Team',
      'info',
      'withdrawal:' || p_request_id::text || ':rejected'
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

    RETURN jsonb_build_object('success', true, 'status', 'rejected');

  ELSIF p_action = 'paid' THEN
    IF p_tx_hash IS NULL OR btrim(p_tx_hash) = '' THEN
      RETURN jsonb_build_object('error', 'Transaction hash required when marking as paid');
    END IF;

    UPDATE withdrawal_requests
    SET status = 'paid', admin_note = p_admin_note, tx_hash = p_tx_hash, processed_at = now()
    WHERE id = p_request_id;

    UPDATE transactions
    SET status = 'paid', tx_hash = p_tx_hash, admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'pending';

    INSERT INTO notifications (profile_id, title, message, type, event_key)
    VALUES (
      v_request.profile_id,
      '💸 Withdrawal Payment Update',
      '🎉 Your withdrawal has been successfully processed!' || E'\n\n' ||
      '💰 Your payment has been sent to your designated wallet. Please check your wallet for the transaction.' || E'\n\n' ||
      '🙏 Thank you for being part of Mintrix.' || E'\n' ||
      '— Mintrix Team',
      'success',
      'withdrawal:' || p_request_id::text || ':paid'
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

    RETURN jsonb_build_object('success', true, 'status', 'paid');

  ELSE
    RETURN jsonb_build_object('error', 'Invalid action. Use approve, reject, or paid.');
  END IF;
END;
$function$;
