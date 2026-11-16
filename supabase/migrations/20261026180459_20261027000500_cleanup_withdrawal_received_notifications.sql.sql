/*
# Clean up withdrawal submission notifications on status changes

1. Purpose
- Ensures the original withdrawal-submitted notification is removed when that same withdrawal is approved, declined, or paid.
- Keeps only the notification representing the current terminal or review status.
- Corrects Telegram cleanup for approval actions so the original received message can be found and removed.

2. Modified Function
- Replaces `public.process_withdrawal_admin(uuid, text, text, text)`.
- Approval deletes the matching `withdrawal:<request_id>:received` in-app notification before creating the approved notification.
- Rejection deletes matching received and approved in-app notifications before creating the declined notification.
- Payment deletes matching received and approved in-app notifications before creating the paid notification.
- Existing balance, transaction, row-locking, re-approval, undo-paid, and transaction-hash behavior is preserved.

3. Existing Data Cleanup
- Removes only stale received notification rows linked to withdrawals already marked approved, rejected, or paid.
- Does not delete withdrawal requests, balances, transactions, terminal status notifications, or Telegram delivery records.

4. Security
- Preserves SECURITY DEFINER and the fixed `public` search path.
- Preserves the existing restricted function grants.
- All cleanup is scoped to the exact withdrawal request ID or its foreign-key relationship.

5. Important Notes
- Telegram message deletion remains handled by the withdrawal edge function using the delivery record; this migration does not remove those records before that cleanup can run.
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
  v_tg_msg_id bigint;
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
    SET status = 'approved', tx_hash = NULL,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note),
        processed_at = now()
    WHERE id = p_request_id;
    UPDATE transactions
    SET status = 'pending', tx_hash = NULL,
        admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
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
      SELECT * INTO v_profile
      FROM profiles
      WHERE id = v_request.profile_id
      FOR UPDATE;
      IF v_profile.eligible_ton < v_request.amount THEN
        RETURN jsonb_build_object('error', 'User has insufficient eligible TON balance to re-approve', 'eligible_ton', v_profile.eligible_ton);
      END IF;
      UPDATE profiles
      SET ton_balance = ton_balance - v_request.amount,
          eligible_ton = eligible_ton - v_request.amount
      WHERE id = v_request.profile_id;
      UPDATE transactions
      SET status = 'pending', admin_note = NULL
      WHERE profile_id = v_request.profile_id
        AND type = 'withdraw'
        AND amount = -v_request.amount
        AND status = 'rejected';
      SELECT telegram_message_id INTO v_tg_msg_id
      FROM withdrawal_telegram_deliveries
      WHERE event_key = 'withdrawal:' || p_request_id::text || ':reject';
      DELETE FROM notifications
      WHERE event_key = 'withdrawal:' || p_request_id::text || ':rejected';
      DELETE FROM withdrawal_telegram_deliveries
      WHERE event_key = 'withdrawal:' || p_request_id::text || ':reject';
    END IF;
    UPDATE withdrawal_requests
    SET status = 'approved', admin_note = p_admin_note, processed_at = now()
    WHERE id = p_request_id;
    DELETE FROM notifications
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':received';
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Request Approved',
      'Your withdrawal request for ' || v_amount_text || ' TON has been approved and is being prepared for payment.',
      'info', 'withdrawal:' || p_request_id::text || ':approved', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET profile_id = EXCLUDED.profile_id, title = EXCLUDED.title, message = EXCLUDED.message,
        type = EXCLUDED.type, withdrawal_request_id = EXCLUDED.withdrawal_request_id,
        read_at = NULL, recalled_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'approved', 'telegram_message_id', v_tg_msg_id);

  ELSIF p_action = 'reject' THEN
    SELECT * INTO v_profile
    FROM profiles
    WHERE id = v_request.profile_id
    FOR UPDATE;
    SELECT telegram_message_id INTO v_tg_msg_id
    FROM withdrawal_telegram_deliveries
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':approved';
    DELETE FROM withdrawal_telegram_deliveries
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':approved';
    DELETE FROM notifications
    WHERE event_key IN (
      'withdrawal:' || p_request_id::text || ':received',
      'withdrawal:' || p_request_id::text || ':approved'
    );
    IF v_request.status != 'rejected' THEN
      UPDATE profiles
      SET ton_balance = ton_balance + v_request.amount,
          eligible_ton = eligible_ton + v_request.amount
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
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Request Declined',
      'Your withdrawal request for ' || v_amount_text || ' TON was declined after review. Contact Mintrix Support if you need assistance.',
      'info', 'withdrawal:' || p_request_id::text || ':rejected', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET profile_id = EXCLUDED.profile_id, title = EXCLUDED.title, message = EXCLUDED.message,
        type = EXCLUDED.type, withdrawal_request_id = EXCLUDED.withdrawal_request_id,
        read_at = NULL, recalled_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'rejected', 'approved_telegram_message_id', v_tg_msg_id);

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
    DELETE FROM notifications
    WHERE event_key IN (
      'withdrawal:' || p_request_id::text || ':received',
      'withdrawal:' || p_request_id::text || ':approved'
    );
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Payment Successful',
      'Your withdrawal payment has been sent. Check your wallet for the transaction details.',
      'success', 'withdrawal:' || p_request_id::text || ':paid', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET title = EXCLUDED.title, message = EXCLUDED.message, type = EXCLUDED.type,
        withdrawal_request_id = EXCLUDED.withdrawal_request_id, recalled_at = NULL,
        read_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'paid');
  END IF;

  RETURN jsonb_build_object('error', 'Invalid action. Use approve, reject, paid, undo_paid, or correct_hash.');
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_admin(uuid, text, text, text) TO authenticated, service_role;

DELETE FROM public.notifications n
USING public.withdrawal_requests wr
WHERE n.withdrawal_request_id = wr.id
  AND n.event_key = 'withdrawal:' || wr.id::text || ':received'
  AND wr.status IN ('approved', 'rejected', 'paid');