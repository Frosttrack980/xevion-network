/*
# Remove paid withdrawal notifications when undoing payment

1. Purpose
- Adds a dedicated server-side undo operation for paid withdrawals.
- Removes the matching in-app success notification when a paid withdrawal is reverted.
- Returns the recorded Telegram message ID so the edge function can delete the matching bot message.

2. Modified Data
- The withdrawal returns to `approved` and its transaction returns to `pending`.
- The paid notification row is removed by its exact withdrawal event key.
- The Telegram delivery ledger row is removed so a future payment can send a fresh message.
- No balance is changed because the balance was already deducted when the withdrawal was approved.

3. Security
- The function is SECURITY DEFINER with a fixed public search path.
- It only accepts a request currently in the `paid` state and locks that request before changing it.
- Execution remains restricted to the existing server-side process-withdrawal edge function.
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
  SELECT * INTO v_request FROM withdrawal_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Withdrawal request not found'); END IF;
  IF v_request.status != 'paid' THEN RETURN jsonb_build_object('error', 'Only paid requests can be undone', 'status', v_request.status); END IF;

  SELECT telegram_message_id INTO v_delivery
  FROM withdrawal_telegram_deliveries
  WHERE event_key = 'withdrawal:' || p_request_id::text || ':paid';

  UPDATE withdrawal_requests
  SET status = 'approved', tx_hash = NULL, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note), processed_at = now()
  WHERE id = p_request_id;

  UPDATE transactions
  SET status = 'pending', tx_hash = NULL, admin_note = COALESCE(NULLIF(btrim(p_admin_note), ''), admin_note)
  WHERE profile_id = v_request.profile_id AND type = 'withdraw' AND amount = -v_request.amount AND status = 'paid';

  DELETE FROM notifications
  WHERE event_key = 'withdrawal:' || p_request_id::text || ':paid';

  DELETE FROM withdrawal_telegram_deliveries
  WHERE event_key = 'withdrawal:' || p_request_id::text || ':paid';

  RETURN jsonb_build_object('success', true, 'status', 'approved', 'telegram_message_id', v_delivery.telegram_message_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.undo_paid_withdrawal(uuid, text) FROM PUBLIC, anon, authenticated;
