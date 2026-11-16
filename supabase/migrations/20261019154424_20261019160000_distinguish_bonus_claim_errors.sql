/*
# Distinguish bonus-spin claim errors

1. Purpose
- Make repeated clicks on a bonus-spin notification explain the actual grant state.
- Return a specific message when the grant was already claimed instead of the generic "Grant is not claimable" message.

2. Modified Functions
- `claim_bonus_spin_grant`
  - Returns `Bonus has already been claimed` for grants in `claimed` status.
  - Returns `Bonus claim deadline has passed` for grants already expired.
  - Keeps the existing authorization, locking, balance update, and audit behavior unchanged.

3. Security
- The function remains `SECURITY DEFINER` with `search_path` fixed to `public`.
- The existing Telegram ID ownership check remains required before claim state is disclosed.
- Existing execute grants remain unchanged.

4. Important Notes
- No rows are deleted or modified by this migration until a member makes a claim attempt.
- The existing claim operation remains atomic and single-use.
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

  IF v_grant.status = 'claimed' THEN
    RETURN jsonb_build_object('error', 'Bonus has already been claimed');
  END IF;

  IF v_grant.status = 'expired' THEN
    RETURN jsonb_build_object('error', 'Bonus has expired');
  END IF;

  IF v_grant.status <> 'granted' THEN
    RETURN jsonb_build_object('error', 'Grant is not claimable');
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
