/*
# Make apply_referral resolve referrer by Telegram ID

## Summary
- Update `apply_referral` so it resolves the referrer by their Telegram numeric ID
  in addition to the `referral_code` column.
- This ensures referral links in the format `ref_<tg_id>` always resolve correctly,
  even if a profile's `referral_code` column has not yet been backfilled to `tg_id::text`.

## Modified Functions
- `public.apply_referral(uuid, text, bigint)` — the referrer lookup now tries
  `profiles.referral_code = p_referral_code` first, then falls back to
  `profiles.tg_id::text = p_referral_code`. Both paths exclude self-referral.
  All other logic (ownership check, double-apply guard, referral record creation)
  is unchanged.

## Security
- Function remains SECURITY DEFINER with search_path locked to public.
- EXECUTE remains revoked from anon and authenticated (called only via the
  verified `rpc` edge function with the service role key).

## Data Safety
- No tables, columns, or rows are changed.
- Existing referral records and referred_by values are preserved.
*/

CREATE OR REPLACE FUNCTION public.apply_referral(
  p_new_profile_id uuid,
  p_referral_code text,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_referrer_id uuid;
  v_profile RECORD;
BEGIN
  IF p_referral_code IS NULL OR btrim(p_referral_code) = '' THEN
    RETURN jsonb_build_object('error', 'No referral code');
  END IF;

  -- Verify caller owns the profile and load it for update
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_new_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  -- Don't apply referral if user already has a referrer
  IF v_profile.referred_by IS NOT NULL OR EXISTS (
    SELECT 1 FROM referrals WHERE referred_id = p_new_profile_id
  ) THEN
    RETURN jsonb_build_object('error', 'Referral already applied');
  END IF;

  -- Find the referrer: try referral_code first, then tg_id::text as fallback
  SELECT id INTO v_referrer_id
  FROM profiles
  WHERE referral_code = btrim(p_referral_code)
  AND id <> p_new_profile_id;

  IF v_referrer_id IS NULL THEN
    SELECT id INTO v_referrer_id
    FROM profiles
    WHERE tg_id::text = btrim(p_referral_code)
    AND id <> p_new_profile_id;
  END IF;

  IF v_referrer_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Invalid referral code');
  END IF;

  -- Set the referrer on the profile
  UPDATE profiles
  SET referred_by = v_referrer_id
  WHERE id = p_new_profile_id
  AND referred_by IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Referral already applied');
  END IF;

  -- Create the referral record
  INSERT INTO referrals (referrer_id, referred_id, bonus_paid)
  VALUES (v_referrer_id, p_new_profile_id, false)
  ON CONFLICT (referred_id) DO NOTHING;

  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.apply_referral(uuid, text, bigint) FROM PUBLIC, anon, authenticated;