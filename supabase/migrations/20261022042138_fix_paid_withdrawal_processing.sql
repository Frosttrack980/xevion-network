/*
# Fix Mark as Paid withdrawal processing

1. Purpose
- Add a dedicated database action for marking an approved withdrawal as paid.
- Avoid the legacy multi-action function path that can fail after the payment state is written.

2. New Function
- `process_withdrawal_paid_admin`
- Validates that the request is approved.
- Requires a non-empty transaction hash.
- Updates the withdrawal request and its matching pending withdrawal transaction atomically.
- Creates or refreshes the in-app payment notification with an explicit delivery channel.

3. Data Safety
- Does not delete or recreate any records.
- Refuses to mark requests in any state other than approved as paid.
- Requires a transaction hash before changing payment status.

4. Security
- Uses SECURITY DEFINER with a fixed public search path.
- This function is intended to be called by the protected admin edge function.
*/

CREATE OR REPLACE FUNCTION public.process_withdrawal_paid_admin(
  p_request_id uuid,
  p_admin_note text DEFAULT NULL,
  p_tx_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_request record;
  v_hash text;
BEGIN
  v_hash := NULLIF(btrim(p_tx_hash), '');
  IF v_hash IS NULL THEN
    RETURN jsonb_build_object('error', 'Transaction hash required when marking as paid');
  END IF;

  SELECT * INTO v_request
  FROM public.withdrawal_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Withdrawal request not found');
  END IF;

  IF v_request.status != 'approved' THEN
    RETURN jsonb_build_object('error', 'Only approved withdrawals can be marked as paid', 'status', v_request.status);
  END IF;

  UPDATE public.withdrawal_requests
  SET status = 'paid',
      admin_note = p_admin_note,
      tx_hash = v_hash,
      processed_at = now()
  WHERE id = p_request_id;

  UPDATE public.transactions
  SET status = 'paid',
      tx_hash = v_hash,
      admin_note = p_admin_note
  WHERE profile_id = v_request.profile_id
    AND type = 'withdraw'
    AND amount = -v_request.amount
    AND status = 'pending';

  INSERT INTO public.notifications (
    profile_id, title, message, type, event_key, withdrawal_request_id, delivery_channel
  )
  VALUES (
    v_request.profile_id,
    'Withdrawal Payment Successful',
    'Your withdrawal payment has been sent. Check your wallet for the transaction details.',
    'success',
    'withdrawal:' || p_request_id::text || ':paid',
    p_request_id,
    'both'
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO UPDATE
  SET title = EXCLUDED.title,
      message = EXCLUDED.message,
      type = EXCLUDED.type,
      withdrawal_request_id = EXCLUDED.withdrawal_request_id,
      delivery_channel = EXCLUDED.delivery_channel,
      recalled_at = NULL,
      read_at = NULL,
      created_at = now();

  RETURN jsonb_build_object('success', true, 'status', 'paid');
END;
$function$;

REVOKE ALL ON FUNCTION public.process_withdrawal_paid_admin(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_withdrawal_paid_admin(uuid, text, text) TO service_role;