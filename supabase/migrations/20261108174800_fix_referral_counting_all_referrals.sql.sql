/*
# Fix referral counting — count ALL referrals, not just wallet-connected ones

## Purpose
The referral stats and referral list were only counting/showing referrals where
the referred user had connected a wallet. This meant that when a user invited
friends who joined but hadn't yet connected a wallet, those referrals were
invisible — the total count was lower than expected and the referral list
appeared empty. The user reported "referrals I've made aren't being counted;
even after the users connect their wallets and complete all the tasks, the
referrals still don't show up."

## Root Cause
1. `get_referral_stats` — the `total_referrals` count required the referred
   profile to have a non-empty `wallet_address`. Referrals without a connected
   wallet were excluded from the count entirely.
2. `get_my_referrals` — returned all referrals, but the frontend
   (`ReferralsScreen.tsx`) filtered the results to only show referrals with a
   `referred_wallet_address`, hiding any referred user who hadn't connected a
   wallet yet.

## Changes
1. **get_referral_stats** — `total_referrals` now counts ALL referral rows for
   the referrer, regardless of whether the referred user has connected a wallet.
   `active_referrals` still requires a wallet + confirmed deposit (unchanged),
   since "active" means the referred user has actually engaged with the platform
   financially.

## Security
- Function remains SECURITY DEFINER with fixed search_path 'public'.
- Ownership check on (profile_id, tg_id) preserved.
- No table or data changes.
*/

DROP FUNCTION IF EXISTS public.get_referral_stats(uuid, bigint);

CREATE FUNCTION public.get_referral_stats(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_total_referrals integer;
  v_active_referrals integer;
  v_total_earnings numeric;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = p_profile_id AND tg_id = p_tg_id
  ) THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  -- Count ALL referral rows, regardless of wallet connection status
  SELECT count(*) INTO v_total_referrals
  FROM public.referrals r
  WHERE r.referrer_id = p_profile_id;

  -- Active = has connected wallet AND has a confirmed credited deposit
  SELECT count(DISTINCT r.referred_id) INTO v_active_referrals
  FROM public.referrals r
  JOIN public.profiles referred_profile ON referred_profile.id = r.referred_id
  WHERE r.referrer_id = p_profile_id
  AND referred_profile.wallet_address IS NOT NULL
  AND btrim(referred_profile.wallet_address) <> ''
  AND EXISTS (
    SELECT 1
    FROM public.deposit_verifications d
    WHERE d.profile_id = r.referred_id
    AND d.status = 'confirmed'
    AND d.credited = true
    AND d.amount > 0
  );

  SELECT COALESCE(sum(amount), 0) INTO v_total_earnings
  FROM public.transactions
  WHERE profile_id = p_profile_id AND type = 'referral';

  RETURN jsonb_build_object(
    'total_referrals', v_total_referrals,
    'active_referrals', v_active_referrals,
    'total_earnings', v_total_earnings
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_referral_stats(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referral_stats(uuid, bigint) TO authenticated;
