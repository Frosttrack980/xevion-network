/*
# Sync Telegram message ID to notifications on delivery completion

1. Purpose
- When a withdrawal rejection (or any withdrawal event) Telegram message is sent successfully,
  the message ID is stored in `withdrawal_telegram_deliveries` but NOT in `notifications.telegram_message_id`.
- This means the re-approve path can find the ID in the delivery table, but if the delivery
  record was already cleaned up or missing, the notification row has no Telegram message ID
  to fall back on.
- This change updates `complete_withdrawal_telegram_delivery` to also set
  `notifications.telegram_message_id` on the matching notification row, so both sources
  always carry the ID.

2. Modified Functions
- `complete_withdrawal_telegram_delivery(text, uuid, bigint)`:
  - After marking the delivery as sent, updates the notification with the same event_key
    to set its `telegram_message_id` column.

3. Security
- No new tables or columns. No policy changes.
- Function remains SECURITY DEFINER with fixed public search_path.
- Only service_role has EXECUTE (unchanged).
*/

CREATE OR REPLACE FUNCTION public.complete_withdrawal_telegram_delivery(
  p_event_key text,
  p_claim_token uuid,
  p_telegram_message_id bigint DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_updated integer;
BEGIN
  UPDATE public.withdrawal_telegram_deliveries
  SET status = 'sent',
      sent_at = now(),
      telegram_message_id = p_telegram_message_id,
      claim_token = NULL,
      locked_until = NULL,
      last_error = NULL,
      updated_at = now()
  WHERE event_key = p_event_key
    AND claim_token = p_claim_token
    AND status <> 'sent';

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated = 1 AND p_telegram_message_id IS NOT NULL THEN
    UPDATE public.notifications
    SET telegram_message_id = p_telegram_message_id
    WHERE event_key = p_event_key
      AND telegram_message_id IS NULL;
  END IF;

  RETURN v_updated = 1;
END;
$function$;