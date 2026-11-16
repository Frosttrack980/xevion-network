/*
# Fix apply_referral function

## Problem
The `apply_referral` function had a bug: it declared `v_existing_referrer` as
a `uuid` scalar but then tried to access `v_existing_referrer.referred_by` as
if it were a RECORD. This caused a runtime error every time the function was
called, meaning no referrals were ever applied for real users joining via
referral links.

## Fix
- Renamed the scalar variable to `v_profile` and declared it as a RECORD
  that holds the full profile row (matching the `SELECT * INTO` usage).
- The logic is otherwise unchanged: verify the caller owns the profile,
  check they don't already have a referrer, find the referrer by code,
  set `referred_by`, and insert into the `referrals` table.

## Security
- Function remains SECURITY DEFINER with locked search_path.
- No RLS or policy changes.
*/

CREATE OR REPLACE FUNCTION public.apply_referral(p_new_profile_id uuid, p_referral_code text, p_tg_id bigint)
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

  -- Find the referrer by referral code
  SELECT id INTO v_referrer_id
  FROM profiles
  WHERE referral_code = btrim(p_referral_code)
  AND id <> p_new_profile_id;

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
