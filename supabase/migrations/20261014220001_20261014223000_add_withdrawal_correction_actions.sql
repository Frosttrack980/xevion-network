/*
# Add safe withdrawal correction actions

1. Purpose
- Adds controlled recovery actions for admin mistakes after a withdrawal is marked paid.
- Allows an administrator to return a paid withdrawal to approved status without refunding the already-deducted user balance.
- Allows an administrator to replace an incorrect transaction hash while keeping the withdrawal paid.

2. Modified Data
- `withdrawal_requests.status` can move from `paid` back to `approved` only through the undo action.
- `withdrawal_requests.tx_hash` and the matching withdrawal transaction hash can be corrected only while the request is paid.
- Existing paid notifications are changed to a clear reverted message when payment is undone and refreshed when payment is completed again.
- No rows are deleted and no user balance is changed by either correction action.

3. Security
- All checks run inside the existing SECURITY DEFINER function.
- Undo is restricted to paid requests.
- Hash correction is restricted to paid requests and requires a non-empty hash.
- The function keeps a fixed `public` search path.
- The edge function remains protected by the existing admin secret check.
*/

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
  v_amount_text text;
  v_hash text;
BEGIN
  SELECT * INTO v_request
  FROM withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Withdrawal request not found');
  END IF;

  IF p_action = 'undo_paid' THEN
    IF v_request.status != 'paid' THEN
      RETURN jsonb_build_object('error', 'Only paid requests can be undone', 'status', v_request.status);
    END IF;

    UPDATE withdrawal_requests
    SET status = 'approved', tx_hash = NULL, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note), processed_at = now()
    WHERE id = p_request_id;

    UPDATE transactions
    SET status = 'pending', tx_hash = NULL, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'paid';

    UPDATE notifications
    SET title = 'Withdrawal Payment Reverted',
        message = 'Your withdrawal payment is being reviewed again. We will notify you after it is processed.',
        type = 'info'
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':paid';

    RETURN jsonb_build_object('success', true, 'status', 'approved');
  END IF;

  IF p_action = 'correct_hash' THEN
    IF v_request.status != 'paid' THEN
      RETURN jsonb_build_object('error', 'Only paid requests can have their transaction hash corrected', 'status', v_request.status);
    END IF;
    v_hash := NULLIF(btrim(p_tx_hash), '');
    IF v_hash IS NULL THEN
      RETURN jsonb_build_object('error', 'Transaction hash required when correcting a paid withdrawal');
    END IF;

    UPDATE withdrawal_requests
    SET tx_hash = v_hash,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note),
        processed_at = now()
    WHERE id = p_request_id;

    UPDATE transactions
    SET tx_hash = v_hash,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'paid';

    RETURN jsonb_build_object('success', true, 'status', 'paid');
  END IF;

  IF v_request.status != 'pending' AND v_request.status != 'approved' AND v_request.status != 'rejected' THEN
    RETURN jsonb_build_object('error', 'Request already processed', 'status', v_request.status);
  END IF;

  IF p_action = 'approve' THEN
    IF v_request.status = 'rejected' THEN
      SELECT * INTO v_profile FROM profiles WHERE id = v_request.profile_id FOR UPDATE;
      IF v_profile.withdrawable_balance < v_request.amount THEN
        RETURN jsonb_build_object('error', 'User has insufficient withdrawable balance to re-approve', 'withdrawable', v_profile.withdrawable_balance);
      END IF;
      UPDATE profiles
      SET balance = balance - v_request.amount,
          withdrawable_balance = withdrawable_balance - v_request.amount
      WHERE id = v_request.profile_id;
      UPDATE transactions
      SET status = 'pending', admin_note = NULL
      WHERE profile_id = v_request.profile_id
        AND type = 'withdraw'
        AND amount = -v_request.amount
        AND status = 'rejected';
      DELETE FROM notifications
      WHERE withdrawal_request_id = p_request_id
        AND event_key = 'withdrawal:' || p_request_id::text || ':rejected';
    END IF;

    UPDATE withdrawal_requests
    SET status = 'approved', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;
    RETURN jsonb_build_object('success', true, 'status', 'approved');

  ELSIF p_action = 'reject' THEN
    SELECT * INTO v_profile FROM profiles WHERE id = v_request.profile_id FOR UPDATE;
    IF v_request.status != 'rejected' THEN
      UPDATE profiles
      SET balance = balance + v_request.amount,
          withdrawable_balance = withdrawable_balance + v_request.amount
      WHERE id = v_request.profile_id;
      UPDATE transactions
      SET status = 'rejected', admin_note = p_admin_note
      WHERE profile_id = v_request.profile_id
        AND type = 'withdraw'
        AND amount = -v_request.amount
        AND status = 'pending';
    END IF;

    UPDATE withdrawal_requests
    SET status = 'rejected', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;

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
    v_hash := NULLIF(btrim(p_tx_hash), '');
    IF v_hash IS NULL THEN
      RETURN jsonb_build_object('error', 'Transaction hash required when marking as paid');
    END IF;

    UPDATE withdrawal_requests
    SET status = 'paid', admin_note = p_admin_note, tx_hash = v_hash, processed_at = now()
    WHERE id = p_request_id;

    UPDATE transactions
    SET status = 'paid', tx_hash = v_hash, admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id
      AND type = 'withdraw'
      AND amount = -v_request.amount
      AND status = 'pending';

    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Payment Successful',
      'Your withdrawal payment has been sent. Check your wallet for the transaction details.',
      'success',
      'withdrawal:' || p_request_id::text || ':paid',
      p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
      SET title = EXCLUDED.title,
          message = EXCLUDED.message,
          type = EXCLUDED.type,
          withdrawal_request_id = EXCLUDED.withdrawal_request_id,
          recalled_at = NULL;
    RETURN jsonb_build_object('success', true, 'status', 'paid');
  END IF;

  RETURN jsonb_build_object('error', 'Invalid action. Use approve, reject, paid, undo_paid, or correct_hash.');
END;
$function$;