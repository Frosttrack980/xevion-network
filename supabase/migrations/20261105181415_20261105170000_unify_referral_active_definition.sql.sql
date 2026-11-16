/*
# Unify "active referral" definition between stat card and per-row badge

## Purpose
The "Active" count in the stat card (from get_referral_stats) and the green
"Active" badge on each row in the referral list (from get_my_referrals) use
different data sources to decide whether a referral is "active":

- get_referral_stats checks deposit_verifications directly
  (status='confirmed' AND credited=true AND amount>0)
- get_my_referrals returns profiles.verified_deposit and profiles.total_deposited,
  which are denormalized summary fields that can drift from the live deposit state.

This migration adds a new OUT column `out_referred_has_confirmed_deposit` to
get_my_referrals, computed from the same deposit_verifications query as
get_referral_stats uses. The frontend will use this column for the per-row
badge so both definitions always agree.

## Changes
1. DROP and re-create get_my_referrals with one new OUT column:
   out_referred_has_confirmed_deposit (boolean)
   - Computed as EXISTS(SELECT 1 FROM deposit_verifications WHERE
     profile_id = referred_id AND status='confirmed' AND credited=true AND
     amount > 0) — identical to the active-referral check in get_referral_stats.
   - All existing OUT columns and behavior preserved.
2. Re-apply EXECUTE grants (REVOKE from PUBLIC/anon, GRANT to authenticated).

## Security
- Function remains SECURITY DEFINER with fixed search_path 'public'.
- Ownership check on (profile_id, tg_id) preserved.
- No table or data changes.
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
  out_referred_total_deposited numeric,
  out_referred_has_confirmed_deposit boolean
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
    rp.total_deposited,
    EXISTS (
      SELECT 1
      FROM public.deposit_verifications d
      WHERE d.profile_id = r.referred_id
        AND d.status = 'confirmed'
        AND d.credited = true
        AND d.amount > 0
    ) AS has_confirmed_deposit
  FROM public.referrals r
  LEFT JOIN public.profiles rp ON rp.id = r.referred_id
  WHERE r.referrer_id = p_profile_id
  ORDER BY r.created_at DESC;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_my_referrals(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_referrals(uuid, bigint) TO authenticated;
