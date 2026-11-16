/*
# Extend get_my_referrals with referred wallet_address and total_deposited

1. Purpose
   The ReferralsScreen filters referrals by `Boolean(referral.referred?.wallet_address)`
   and computes `isActive = Boolean(ref.referred?.verified_deposit && ref.referred.total_deposited > 0)`.
   The prior version of get_my_referrals returned username/first_name/last_name/verified_deposit
   but omitted wallet_address and total_deposited, which would break the screen's filter logic.
   This migration adds two OUT columns to preserve the existing UI behavior exactly.

2. Changes
   - DROP and re-create get_my_referrals (SECURITY DEFINER, same ownership check) with two new OUT columns:
     out_referred_wallet_address (text) and out_referred_total_deposited (numeric).
   - No changes to tables, policies, grants, or business rules.
   - No data is modified.

3. Security
   - The function still verifies (profile_id, tg_id) ownership before returning any rows.
   - Returns empty result set on mismatch.
   - Only the referrer's own referral rows are returned.
*/

DROP FUNCTION IF EXISTS public.get_my_referrals(uuid, bigint);

CREATE FUNCTION public.get_my_referrals(p_profile_id uuid, p_tg_id bigint)
RETURNS TABLE(
  out_id uuid,
  out_referrer_id uuid,
  out_referred_id uuid,
  out_bonus_paid boolean,
  out_created_at timestamp with time zone,
  out_referred_username text,
  out_referred_first_name text,
  out_referred_last_name text,
  out_referred_verified_deposit boolean,
  out_referred_wallet_address text,
  out_referred_total_deposited numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles pp WHERE pp.id = p_profile_id AND pp.tg_id = p_tg_id) THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT
    r.id,
    r.referrer_id,
    r.referred_id,
    r.bonus_paid,
    r.created_at,
    rp.username,
    rp.first_name,
    rp.last_name,
    rp.verified_deposit,
    rp.wallet_address,
    rp.total_deposited
  FROM public.referrals r
  LEFT JOIN public.profiles rp ON rp.id = r.referred_id
  WHERE r.referrer_id = p_profile_id
  ORDER BY r.created_at DESC;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_my_referrals(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_referrals(uuid, bigint) TO authenticated;
