/*
# Fix referral application and active referral counting

1. Purpose
- Apply a referral link even when the invited user already has a profile from an earlier visit.
- Define an active referral as an invited user with at least one confirmed, credited, positive deposit.

2. Modified database functions
- `get_referral_stats(uuid, bigint)`
  - Keeps Telegram profile ownership verification.
  - Counts every referral relationship for total_referrals.
  - Counts only referred profiles with a confirmed, credited deposit greater than zero for active_referrals.
  - Preserves referral earnings totals.
- `get_referral_stats(uuid)`
  - Uses the same active-referral qualification rule for callers using the one-argument overload.

3. Data safety
- No tables, columns, or existing rows are deleted or changed.
- Existing referral relationships remain intact.

4. Important notes
- Referral application for existing profiles is handled by the client calling the existing server-side `apply_referral` function with Telegram identity verification.
- The database functions remain security-definer functions with a fixed `public` search path.
*/

CREATE OR REPLACE FUNCTION public.get_referral_stats(
  p_profile_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_total_referrals integer;
  v_active_referrals integer;
  v_total_earnings numeric;
BEGIN
  SELECT count(*) INTO v_total_referrals
  FROM public.referrals
  WHERE referrer_id = p_profile_id;

  SELECT count(DISTINCT r.referred_id) INTO v_active_referrals
  FROM public.referrals r
  WHERE r.referrer_id = p_profile_id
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

CREATE OR REPLACE FUNCTION public.get_referral_stats(
  p_profile_id uuid,
  p_tg_id bigint
) RETURNS jsonb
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

  SELECT count(*) INTO v_total_referrals
  FROM public.referrals
  WHERE referrer_id = p_profile_id;

  SELECT count(DISTINCT r.referred_id) INTO v_active_referrals
  FROM public.referrals r
  WHERE r.referrer_id = p_profile_id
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