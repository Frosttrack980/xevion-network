/*
# Restore approved notifications after undoing a paid withdrawal

1. Purpose
- Keeps the in-app and Telegram status in sync when an admin moves a paid withdrawal back to Approved.
- Replaces the paid notification with the normal approved notification instead of leaving the user without a current status message.

2. Modified Function
- Replaces `public.undo_paid_withdrawal(uuid, text)`.
- Keeps the existing paid-only guard, row lock, transaction reset, hash clearing, and Telegram paid-message ID return.
- Deletes the paid notification and old Telegram delivery records.
- Creates or refreshes `withdrawal:<request_id>:approved` with the approved status message.
- Removes any stale approved Telegram delivery record so the edge function can send a fresh approved message.

3. Data Safety
- Does not change the user balance.
- Does not delete the withdrawal request or transaction.
- The withdrawal remains Approved and the withdrawal transaction returns to Pending for payout processing.

4. Security
- Preserves SECURITY DEFINER and the fixed `public` search path.
- Preserves the existing restricted execution grants.
- All changes are scoped to the locked withdrawal request ID.

5. Important Notes
- The edge function uses the returned paid Telegram message ID to remove the old payment message, then sends the new approved message.
*/

CREATE OR REPLACE FUNCTION public.undo_paid_withdrawal(
  p_request_id uuid,
  p_admin_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_request RECORD;
  v_delivery RECORD;
  v_amount_text text;
BEGIN
  SELECT * INTO v_request
  FROM withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Withdrawal request not found');
  END IF;

  IF v_request.status != 'paid' THEN
    RETURN jsonb_build_object('error', 'Only paid requests can be undone', 'status', v_request.status);
  END IF;

  SELECT event_key, telegram_message_id INTO v_delivery
  FROM withdrawal_telegram_deliveries
  WHERE event_key = 'withdrawal:' || p_request_id::text || ':paid'
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT event_key, telegram_message_id INTO v_delivery
    FROM withdrawal_telegram_deliveries
    WHERE event_key = 'withdrawal:' || p_request_id::text || ':reject'
    LIMIT 1;
  END IF;

  UPDATE withdrawal_requests
  SET status = 'approved',
      tx_hash = NULL,
      admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note),
      processed_at = now()
  WHERE id = p_request_id;

  UPDATE transactions
  SET status = 'pending',
      tx_hash = NULL,
      admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
  WHERE profile_id = v_request.profile_id
    AND type = 'withdraw'
    AND amount = -v_request.amount
    AND status = 'paid';

  DELETE FROM notifications
  WHERE event_key = 'withdrawal:' || p_request_id::text || ':paid';

  DELETE FROM withdrawal_telegram_deliveries
  WHERE event_key IN (
    'withdrawal:' || p_request_id::text || ':paid',
    'withdrawal:' || p_request_id::text || ':reject',
    'withdrawal:' || p_request_id::text || ':approved'
  );

  v_amount_text := to_char(v_request.amount, 'FM999999990.000000');
  INSERT INTO notifications (profile_id, title, message, type, event_key, withdrawal_request_id)
  VALUES (
    v_request.profile_id,
    'Withdrawal Request Approved',
    'Your withdrawal request for ' || v_amount_text || ' TON has been approved and is being prepared for payment.',
    'info',
    'withdrawal:' || p_request_id::text || ':approved',
    p_request_id
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
  SET profile_id = EXCLUDED.profile_id,
      title = EXCLUDED.title,
      message = EXCLUDED.message,
      type = EXCLUDED.type,
      withdrawal_request_id = EXCLUDED.withdrawal_request_id,
      read_at = NULL,
      recalled_at = NULL,
      created_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'status', 'approved',
    'telegram_message_id', v_delivery.telegram_message_id
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.undo_paid_withdrawal(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_paid_withdrawal(uuid, text) TO authenticated, service_role;