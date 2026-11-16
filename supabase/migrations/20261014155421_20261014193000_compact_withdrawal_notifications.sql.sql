/*
# Compact withdrawal notification cards

1. Purpose
- Adds a safe link from system notifications to the related withdrawal request.
- Replaces long in-app withdrawal messages with short card-friendly descriptions.
- Keeps the full Telegram message templates and existing withdrawal rules unchanged.

2. Modified Tables
- `notifications`
  - Adds `withdrawal_request_id`, an optional link to the related withdrawal request.
  - Existing support, campaign, welcome, and other notifications remain unchanged.
- Existing `withdrawal_requests`, `profiles`, and `transactions` data is preserved.

3. Modified Functions
- `request_withdrawal(uuid, numeric, text, bigint)` creates a compact pending notification linked to the new withdrawal request.
- `process_withdrawal_admin(uuid, text, text, text)` creates compact rejected and paid notifications linked to the processed withdrawal request.
- Existing balance changes, status checks, transaction-hash requirement, Telegram delivery flow, and security-definer execution remain unchanged.

4. Existing Data
- Existing withdrawal notifications are updated in place using their existing event keys and linked to the corresponding withdrawal request.
- No notification rows or withdrawal records are deleted.

5. Security
- The new reference is nullable and does not change existing RLS policies.
- Notifications remain profile-scoped by the existing application access model.
- Notification creation remains server-side inside the existing security-definer functions.
*/

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS withdrawal_request_id uuid REFERENCES public.withdrawal_requests(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_withdrawal_request
  ON public.notifications (withdrawal_request_id)
  WHERE withdrawal_request_id IS NOT NULL;

UPDATE public.notifications
SET withdrawal_request_id = split_part(event_key, ':', 2)::uuid,
    title = CASE split_part(event_key, ':', 3)
      WHEN 'received' THEN 'Withdrawal Request Received'
      WHEN 'rejected' THEN 'Withdrawal Request Declined'
      WHEN 'paid' THEN 'Withdrawal Payment Completed'
      ELSE title
    END,
    message = CASE split_part(event_key, ':', 3)
      WHEN 'received' THEN 'Your withdrawal request has been submitted and is awaiting review. Expected processing: within 24 hours.'
      WHEN 'rejected' THEN 'Your withdrawal request was declined after review. Contact Mintrix Support if you need assistance.'
      WHEN 'paid' THEN 'Your withdrawal payment has been sent. Check your wallet for the transaction details.'
      ELSE message
    END,
    type = CASE split_part(event_key, ':', 3)
      WHEN 'paid' THEN 'success'
      ELSE 'info'
    END
WHERE event_key ~ '^withdrawal:[0-9a-fA-F-]+:(received|rejected|paid)$';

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
      'message', 'Free members must make a deposit before making larger withdrawals.'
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

  INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
  VALUES (
    p_profile_id,
    'Withdrawal Request Received',
    'Your withdrawal request has been submitted and is awaiting review. Expected processing: within 24 hours.',
    'info',
    'withdrawal:' || v_request_id::text || ':received',
    v_request_id
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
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

    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Request Declined',
      'Your withdrawal request was declined after review. Contact Mintrix Support if you need assistance.',
      'info',
      'withdrawal:' || p_request_id::text || ':rejected',
      p_request_id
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

    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Payment Completed',
      'Your withdrawal payment has been sent. Check your wallet for the transaction details.',
      'success',
      'withdrawal:' || p_request_id::text || ':paid',
      p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

    RETURN jsonb_build_object('success', true, 'status', 'paid');

  ELSE
    RETURN jsonb_build_object('error', 'Invalid action. Use approve, reject, or paid.');
  END IF;
END;
$function$;
