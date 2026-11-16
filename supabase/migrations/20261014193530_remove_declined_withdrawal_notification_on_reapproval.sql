/*
# Remove declined notification when a withdrawal is re-approved

1. Purpose
- Removes the declined in-app notification when an administrator approves a withdrawal that was previously declined.
- Updates successful payment notifications to use the requested “Withdrawal Payment Successful” title.
- Keeps all withdrawal balance handling, status checks, transaction updates, and duplicate-safe notification behavior unchanged.

2. Modified Data
- Existing paid withdrawal notification titles are updated from “Withdrawal Payment Completed” to “Withdrawal Payment Successful”.
- No withdrawal, transaction, profile, or notification rows are deleted by the cleanup update.

3. Modified Function
- `process_withdrawal_admin(uuid, text, text, text)` now deletes only the matching declined notification when approving a previously rejected request.

4. Security
- The existing SECURITY DEFINER function and fixed `public` search path are preserved.
- The cleanup is scoped to the current withdrawal request and its rejected event key.
*/

UPDATE public.notifications
SET title = 'Withdrawal Payment Successful'
WHERE title = 'Withdrawal Payment Completed'
  AND event_key LIKE 'withdrawal:%:paid';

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

  IF p_action = 'paid' THEN
    IF v_request.status != 'approved' THEN
      RETURN jsonb_build_object('error', 'Only approved requests can be marked as paid', 'status', v_request.status);
    END IF;
  ELSIF v_request.status != 'pending' AND v_request.status != 'approved' AND v_request.status != 'rejected' THEN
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
    IF v_request.status != 'rejected' THEN
      SELECT * INTO v_profile FROM profiles WHERE id = v_request.profile_id FOR UPDATE;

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
      'Withdrawal Payment Successful',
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