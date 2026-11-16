/*
# Fix used bonus-spin claim messaging

## Summary
Updates the member-facing bonus-spin claim function so a grant that was already
claimed and fully used is reported as already claimed instead of the generic
"Grant is not claimable" error.

## Modified Functions
- `claim_bonus_spin_grant`
  - Keeps the existing Telegram ownership check and row lock.
  - Returns `Bonus has already been claimed` when a completed grant has a
    recorded claim timestamp or used spins.
  - Preserves the existing responses for expired, revoked-before-claim, and
    valid claim states.

## Security
- The function remains `SECURITY DEFINER` with a fixed `public` search path.
- The profile Telegram ID check remains required before grant status is exposed.
- Existing anon/authenticated execute grants are preserved.

## Important Notes
1. No grant balances are changed by this migration.
2. Fully used grants remain unavailable for a second claim.
*/

CREATE OR REPLACE FUNCTION public.claim_bonus_spin_grant(
  p_profile_id uuid,
  p_tg_id bigint,
  p_grant_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_grant public.bonus_spin_grants%ROWTYPE;
  v_amount int;
  v_expires_at timestamptz;
BEGIN
  SELECT * INTO v_grant
  FROM public.bonus_spin_grants
  WHERE id = p_grant_id AND profile_id = p_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Grant not found');
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = p_profile_id AND tg_id = p_tg_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Not authorized');
  END IF;

  IF v_grant.status = 'claimed'
    OR (v_grant.status = 'revoked' AND (v_grant.claimed_at IS NOT NULL OR v_grant.used_count > 0)) THEN
    RETURN jsonb_build_object('error', 'Bonus has already been claimed');
  END IF;

  IF v_grant.status = 'expired' THEN
    RETURN jsonb_build_object('error', 'Bonus has expired');
  END IF;

  IF v_grant.status <> 'granted' THEN
    RETURN jsonb_build_object('error', 'Grant is no longer available');
  END IF;

  IF v_grant.claim_deadline IS NOT NULL AND now() > v_grant.claim_deadline THEN
    UPDATE public.bonus_spin_grants
      SET status = 'expired', expires_at = now()
      WHERE id = p_grant_id;
    INSERT INTO public.bonus_spin_grant_audit (
      grant_id, profile_id, action, amount, remaining_after, actor
    )
    VALUES (
      p_grant_id, p_profile_id, 'expire_claim_deadline', 0, v_grant.remaining, 'system'
    );
    RETURN jsonb_build_object('error', 'Bonus claim deadline has passed');
  END IF;

  v_amount := v_grant.remaining;
  v_expires_at := CASE
    WHEN v_grant.usage_expiry_seconds IS NOT NULL
      THEN now() + (v_grant.usage_expiry_seconds || ' seconds')::interval
    ELSE NULL
  END;

  UPDATE public.bonus_spin_grants
    SET status = 'claimed', claimed_at = now(), expires_at = v_expires_at
    WHERE id = p_grant_id;

  UPDATE public.profiles
    SET bonus_spins = bonus_spins + v_amount
    WHERE id = p_profile_id;

  INSERT INTO public.bonus_spin_grant_audit (
    grant_id, profile_id, action, amount, remaining_after, actor, expires_at_after
  )
  VALUES (
    p_grant_id, p_profile_id, 'claim', v_amount, v_amount, 'member', v_expires_at
  );

  RETURN jsonb_build_object(
    'success', true,
    'claimed_amount', v_amount,
    'expires_at', v_expires_at
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.claim_bonus_spin_grant(uuid, bigint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_bonus_spin_grant(uuid, bigint, uuid) TO anon, authenticated;
