/*
# Add durable Telegram delivery tracking for withdrawal events

1. Purpose
- Tracks Telegram delivery for withdrawal submission, rejection, and payment events.
- Prevents duplicate bot messages when an edge function is retried.
- Allows failed sends to be retried safely without changing withdrawal or in-app notification records.

2. New Table
- `withdrawal_telegram_deliveries`
  - `event_key`: unique withdrawal event identifier.
  - `status`: pending or sent.
  - `claim_token`: short-lived server-side send claim.
  - `locked_until`: expiration for an in-progress send claim.
  - `attempts`: number of delivery attempts.
  - `sent_at`: successful delivery time.
  - `telegram_message_id`: Telegram's returned message ID when available.
  - `last_error`: server-side delivery failure detail.
  - `created_at`, `updated_at`: delivery audit timestamps.

3. Modified Function
- `request_withdrawal(uuid, numeric, text, bigint)` now returns the created withdrawal request ID along with success, allowing the server to use the exact event key for Telegram delivery.

4. Security
- RLS is enabled on the delivery table.
- No browser role receives access to the delivery ledger.
- Only the server-side service role may execute the claim, complete, and failure functions.
- Bot tokens and delivery claims never reach frontend code.

5. Important Notes
- Withdrawal balances, statuses, existing in-app notifications, and user data are preserved.
- A successful Telegram delivery is marked atomically before any later retry can send it again.
- Failed delivery claims are released so the same event can be retried.
*/

CREATE TABLE IF NOT EXISTS public.withdrawal_telegram_deliveries (
  event_key text PRIMARY KEY,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent')),
  claim_token uuid,
  locked_until timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz,
  telegram_message_id bigint,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.withdrawal_telegram_deliveries ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.claim_withdrawal_telegram_delivery(p_event_key text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_claim_token uuid;
BEGIN
  INSERT INTO public.withdrawal_telegram_deliveries (event_key, claim_token, locked_until, attempts)
  VALUES (p_event_key, gen_random_uuid(), now() + interval '2 minutes', 1)
  ON CONFLICT (event_key) DO UPDATE
  SET claim_token = gen_random_uuid(),
      locked_until = now() + interval '2 minutes',
      attempts = withdrawal_telegram_deliveries.attempts + 1,
      last_error = NULL,
      updated_at = now()
  WHERE withdrawal_telegram_deliveries.status <> 'sent'
    AND (withdrawal_telegram_deliveries.locked_until IS NULL OR withdrawal_telegram_deliveries.locked_until < now())
  RETURNING claim_token INTO v_claim_token;

  RETURN v_claim_token;
END;
$function$;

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
  RETURN v_updated = 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fail_withdrawal_telegram_delivery(
  p_event_key text,
  p_claim_token uuid,
  p_error text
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
  SET claim_token = NULL,
      locked_until = NULL,
      last_error = left(coalesce(p_error, 'Telegram delivery failed'), 500),
      updated_at = now()
  WHERE event_key = p_event_key
    AND claim_token = p_claim_token
    AND status <> 'sent';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$function$;

REVOKE ALL ON TABLE public.withdrawal_telegram_deliveries FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_withdrawal_telegram_delivery(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_withdrawal_telegram_delivery(text, uuid, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_withdrawal_telegram_delivery(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_withdrawal_telegram_delivery(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_withdrawal_telegram_delivery(text, uuid, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_withdrawal_telegram_delivery(text, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.request_withdrawal(
  p_profile_id uuid,
  p_amount numeric,
  p_wallet text,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_request_id uuid;
  v_min_withdrawal numeric := 0.5;
  v_today date := CURRENT_DATE;
  v_today_count integer;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be positive');
  END IF;

  IF p_amount < v_min_withdrawal THEN
    RETURN jsonb_build_object('error', 'Amount is below the minimum withdrawal amount');
  END IF;

  IF v_profile.total_deposited = 0
     AND NOT v_profile.verified_deposit
     AND p_amount > v_min_withdrawal THEN
    RETURN jsonb_build_object(
      'error', 'FREE_MEMBER_BLOCKED',
      'message', 'Free members must make a deposit before making larger withdrawals.'
    );
  END IF;

  IF p_amount > v_profile.withdrawable_balance THEN
    RETURN jsonb_build_object('error', 'Amount exceeds withdrawable balance', 'withdrawable', v_profile.withdrawable_balance);
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM withdrawal_requests
  WHERE profile_id = p_profile_id AND created_at::date = v_today;

  IF v_today_count >= 1 THEN
    RETURN jsonb_build_object('error', 'You can only make one withdrawal request per day');
  END IF;

  INSERT INTO withdrawal_requests (profile_id, amount, wallet_address, token, status)
  VALUES (p_profile_id, p_amount, p_wallet, 'TON', 'pending')
  RETURNING id INTO v_request_id;

  UPDATE profiles
  SET balance = balance - p_amount,
      withdrawable_balance = withdrawable_balance - p_amount
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'withdraw', -p_amount, 'pending', 'Withdrawal request');

  INSERT INTO notifications (profile_id, title, message, type, event_key)
  VALUES (
    p_profile_id,
    '📥 Withdrawal Request Received',
    'Your withdrawal request has been submitted successfully and is awaiting review by our team.' || E'\n\n' ||
    '⏳ Your withdrawal is expected to be processed within 24 hours.' || E'\n\n' ||
    '📩 We''ll notify you once your payment has been sent.' || E'\n' ||
    '— Mintrix Team',
    'info',
    'withdrawal:' || v_request_id::text || ':received'
  )
  ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

  RETURN jsonb_build_object('success', true, 'request_id', v_request_id);
END;
$function$;
