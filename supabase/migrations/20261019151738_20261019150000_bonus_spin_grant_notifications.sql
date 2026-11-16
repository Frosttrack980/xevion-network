/*
# Deliver bonus-spin grant messages

1. Purpose
- Every successful admin bonus-spin grant creates one matching in-app Mintrix notification per recipient.
- The notification includes the grant amount, claim deadline, and a grant-specific event key.
- The admin action returns each created grant ID so the edge function can send the matching Telegram Bot message.

2. Modified Functions
- `admin_grant_bonus_spins`
  - Creates a notification row in the same database transaction as each bonus grant.
  - Returns the created grant IDs, profile IDs, amounts, and claim deadlines.
  - Uses `bonus_grant:<grant_id>` as the durable idempotency/reference key.

3. Security
- The existing service-role-only grant function remains service-role-only.
- Notifications are created server-side inside the trusted grant function.
- Existing notification RLS and bonus-grant claim authorization are unchanged.

4. Important Notes
- Unclaimed grants remain in `granted` status and must still be claimed through the existing claim flow.
- No existing grants, notifications, or user balances are deleted or changed.
*/

CREATE OR REPLACE FUNCTION public.admin_grant_bonus_spins(
  p_profile_ids uuid[],
  p_amount int,
  p_claim_deadline_seconds int,
  p_usage_expiry_seconds int,
  p_reason text,
  p_actor text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_count int := 0;
  v_skipped int := 0;
  v_grant_id uuid;
  v_is_bulk boolean;
  v_claim_deadline timestamptz;
  v_expires_at timestamptz;
  v_grants jsonb := '[]'::jsonb;
  v_notification_message text;
BEGIN
  IF p_profile_ids IS NULL OR array_length(p_profile_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('error', 'No profiles selected');
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be a positive number');
  END IF;
  IF p_amount > 1000 THEN
    RETURN jsonb_build_object('error', 'Cannot grant more than 1000 spins per user per call');
  END IF;
  IF p_claim_deadline_seconds IS NOT NULL AND p_claim_deadline_seconds <= 0 THEN
    RETURN jsonb_build_object('error', 'Claim deadline must be positive or null');
  END IF;
  IF p_usage_expiry_seconds IS NOT NULL AND p_usage_expiry_seconds <= 0 THEN
    RETURN jsonb_build_object('error', 'Usage expiry must be positive or null');
  END IF;

  v_is_bulk := array_length(p_profile_ids, 1) > 1;
  v_claim_deadline := CASE
    WHEN p_claim_deadline_seconds IS NOT NULL THEN now() + (p_claim_deadline_seconds || ' seconds')::interval
    ELSE NULL
  END;
  v_expires_at := v_claim_deadline;

  FOREACH v_id IN ARRAY p_profile_ids LOOP
    PERFORM 1 FROM public.profiles WHERE id = v_id;
    IF NOT FOUND THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.bonus_spin_grants (
      profile_id, amount, remaining, reason, granted_by, claim_deadline,
      usage_expiry_seconds, status, expires_at
    )
    VALUES (
      v_id, p_amount, p_amount, p_reason, p_actor, v_claim_deadline,
      p_usage_expiry_seconds, 'granted', v_expires_at
    )
    RETURNING id INTO v_grant_id;

    INSERT INTO public.bonus_spin_grant_audit (
      grant_id, profile_id, action, amount, remaining_after, reason, actor, expires_at_after
    )
    VALUES (
      v_grant_id, v_id, CASE WHEN v_is_bulk THEN 'bulk_grant' ELSE 'grant' END,
      p_amount, p_amount, p_reason, p_actor, v_expires_at
    );

    v_notification_message := format(
      'You received %s bonus spin%s. %s',
      p_amount,
      CASE WHEN p_amount = 1 THEN '' ELSE 's' END,
      CASE
        WHEN v_claim_deadline IS NULL THEN 'Claim them anytime from Spin & Win.'
        ELSE 'Claim them before ' || to_char(v_claim_deadline AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC.'
      END
    );

    INSERT INTO public.notifications (
      profile_id, title, message, type, delivery_channel, event_key
    )
    VALUES (
      v_id,
      'Bonus Spins Available',
      v_notification_message,
      'reward',
      'both',
      'bonus_grant:' || v_grant_id::text
    )
    ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING;

    v_grants := v_grants || jsonb_build_array(jsonb_build_object(
      'id', v_grant_id,
      'profile_id', v_id,
      'amount', p_amount,
      'claim_deadline', v_claim_deadline
    ));
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'granted_count', v_count,
    'skipped_count', v_skipped,
    'grants', v_grants
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_grant_bonus_spins(uuid[], int, int, int, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_grant_bonus_spins(uuid[], int, int, int, text, text) FROM anon, authenticated;
