/*
# Repair withdrawal rejection notifications and protect notification data

1. Purpose
- Ensures every valid withdrawal rejection produces a current in-app notification, including after reject, approve, reject cycles.
- Resets the server-side Telegram delivery record when an approved request is later rejected again so the bot and in-app notification stay aligned.
- Removes direct browser access to private notification rows; the verified Telegram identity path remains the only user-facing notification access path.

2. Modified Data
- Rejected notification upserts refresh the existing event-key row instead of silently skipping it.
- Re-approval removes the matching rejected notification and its stale Telegram delivery record.
- No user balances, withdrawals, or transaction rows are deleted.

3. Security
- Removes anon and authenticated direct SELECT, INSERT, UPDATE, and DELETE policies from `notifications`.
- Browser reads and read-state updates are performed by the service-role edge function only after Telegram init data validation.
- The withdrawal admin function retains a fixed `public` search path.
*/

DROP POLICY IF EXISTS "anon_select_notifications" ON public.notifications;
DROP POLICY IF EXISTS "anon_update_notifications" ON public.notifications;
DROP POLICY IF EXISTS "anon_insert_notifications" ON public.notifications;
DROP POLICY IF EXISTS "anon_delete_notifications" ON public.notifications;
REVOKE ALL ON TABLE public.notifications FROM anon, authenticated;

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
  SELECT * INTO v_request FROM withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Withdrawal request not found'); END IF;

  IF p_action = 'undo_paid' THEN
    IF v_request.status != 'paid' THEN RETURN jsonb_build_object('error', 'Only paid requests can be undone', 'status', v_request.status); END IF;
    UPDATE withdrawal_requests
    SET status = 'approved', tx_hash = NULL, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note), processed_at = now()
    WHERE id = p_request_id;
    UPDATE transactions
    SET status = 'pending', tx_hash = NULL, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
    WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'paid';
    UPDATE notifications
    SET title = 'Withdrawal Payment Reverted', message = 'Your withdrawal payment is being reviewed again. We will notify you after it is processed.', type = 'info'
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':paid';
    RETURN jsonb_build_object('success', true, 'status', 'approved');
  END IF;

  IF p_action = 'correct_hash' THEN
    IF v_request.status != 'paid' THEN RETURN jsonb_build_object('error', 'Only paid requests can have their transaction hash corrected', 'status', v_request.status); END IF;
    v_hash := NULLIF(btrim(p_tx_hash), '');
    IF v_hash IS NULL THEN RETURN jsonb_build_object('error', 'Transaction hash required when correcting a paid withdrawal'); END IF;
    UPDATE withdrawal_requests SET tx_hash = v_hash, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note), processed_at = now() WHERE id = p_request_id;
    UPDATE transactions SET tx_hash = v_hash, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
    WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'paid';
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
      UPDATE profiles SET balance = balance - v_request.amount, withdrawable_balance = withdrawable_balance - v_request.amount WHERE id = v_request.profile_id;
      UPDATE transactions SET status = 'pending', admin_note = NULL
      WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'rejected';
      DELETE FROM notifications WHERE event_key = 'withdrawal:' || p_request_id::text || ':rejected';
      DELETE FROM withdrawal_telegram_deliveries WHERE event_key = 'withdrawal:' || p_request_id::text || ':rejected';
    END IF;
    UPDATE withdrawal_requests SET status = 'approved', admin_note = p_admin_note, processed_at = now() WHERE id = p_request_id;
    RETURN jsonb_build_object('success', true, 'status', 'approved');

  ELSIF p_action = 'reject' THEN
    SELECT * INTO v_profile FROM profiles WHERE id = v_request.profile_id FOR UPDATE;
    IF v_request.status != 'rejected' THEN
      UPDATE profiles SET balance = balance + v_request.amount, withdrawable_balance = withdrawable_balance + v_request.amount WHERE id = v_request.profile_id;
      UPDATE transactions SET status = 'rejected', admin_note = p_admin_note
      WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'pending';
    END IF;
    UPDATE withdrawal_requests SET status = 'rejected', admin_note = p_admin_note, processed_at = now() WHERE id = p_request_id;
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (
      v_request.profile_id,
      'Withdrawal Request Declined',
      'Your withdrawal request for ' || to_char(v_request.amount, 'FM999999990.000000') || ' MNX was declined after review. Contact Mintrix Support if you need assistance.',
      'info', 'withdrawal:' || p_request_id::text || ':rejected', p_request_id
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET profile_id = EXCLUDED.profile_id, title = EXCLUDED.title, message = EXCLUDED.message, type = EXCLUDED.type,
        withdrawal_request_id = EXCLUDED.withdrawal_request_id, read_at = NULL, recalled_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'rejected');

  ELSIF p_action = 'paid' THEN
    v_hash := NULLIF(btrim(p_tx_hash), '');
    IF v_hash IS NULL THEN RETURN jsonb_build_object('error', 'Transaction hash required when marking as paid'); END IF;
    UPDATE withdrawal_requests SET status = 'paid', admin_note = p_admin_note, tx_hash = v_hash, processed_at = now() WHERE id = p_request_id;
    UPDATE transactions SET status = 'paid', tx_hash = v_hash, admin_note = p_admin_note
    WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'pending';
    v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
    INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
    VALUES (v_request.profile_id, 'Withdrawal Payment Successful', 'Your withdrawal payment has been sent. Check your wallet for the transaction details.', 'success', 'withdrawal:' || p_request_id::text || ':paid', p_request_id)
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
    SET title = EXCLUDED.title, message = EXCLUDED.message, type = EXCLUDED.type, withdrawal_request_id = EXCLUDED.withdrawal_request_id, recalled_at = NULL, read_at = NULL, created_at = now();
    RETURN jsonb_build_object('success', true, 'status', 'paid');
  END IF;

  RETURN jsonb_build_object('error', 'Invalid action. Use approve, reject, paid, undo_paid, or correct_hash.');
END;
$function$;