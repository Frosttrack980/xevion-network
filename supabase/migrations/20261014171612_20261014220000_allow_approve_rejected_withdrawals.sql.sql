/*
# Allow approving rejected withdrawals

When a withdrawal is rejected, the user's balance is refunded.
If an admin then approves it, the balance must be re-deducted.

Changes:
- The status guard now allows 'rejected' to proceed to approve/reject.
- On approve: if the current status is 'rejected', re-deduct the balance
  and mark the pending transaction back to 'pending'.
- The 'paid' action remains restricted to 'approved' status only.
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
BEGIN
  SELECT * INTO v_request
  FROM withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Withdrawal request not found');
  END IF;

  -- 'paid' requires 'approved' status; other actions allow pending/approved/rejected
  IF p_action = 'paid' THEN
    IF v_request.status != 'approved' THEN
      RETURN jsonb_build_object('error', 'Only approved requests can be marked as paid', 'status', v_request.status);
    END IF;
  ELSIF v_request.status != 'pending' AND v_request.status != 'approved' AND v_request.status != 'rejected' THEN
    RETURN jsonb_build_object('error', 'Request already processed', 'status', v_request.status);
  END IF;

  IF p_action = 'approve' THEN
    -- If re-approving a rejected withdrawal, re-deduct the balance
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
    END IF;

    UPDATE withdrawal_requests
    SET status = 'approved', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;

    RETURN jsonb_build_object('success', true, 'status', 'approved');

  ELSIF p_action = 'reject' THEN
    -- Only refund if not already rejected (avoid double refund)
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
