/*
# Fix undo-paid Telegram message cleanup

1. Purpose
- Ensures paid withdrawal bot messages are recorded under the `paid` event key.
- Allows undo-paid to delete paid messages created by the earlier incorrect event-key logic.

2. Modified Function
- `public.undo_paid_withdrawal(uuid, text)`
  - First looks up the correct `withdrawal:<id>:paid` delivery record.
  - Falls back to the legacy `withdrawal:<id>:reject` delivery record only when no paid delivery record exists.
  - Removes the matching paid notification and delivery records after the withdrawal is reverted.
  - Returns the Telegram message ID selected for cleanup.

3. Data Safety
- No withdrawal, transaction, balance, or user records are deleted.
- The withdrawal still must be in `paid` status before it can be undone.
- The fallback only addresses legacy delivery records for the same withdrawal ID.

4. Security
- The function remains SECURITY DEFINER with a fixed public search path.
- Existing server-side execution restrictions remain unchanged.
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
    'withdrawal:' || p_request_id::text || ':reject'
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', 'approved',
    'telegram_message_id', v_delivery.telegram_message_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.undo_paid_withdrawal(uuid, text) FROM PUBLIC, anon, authenticated;
