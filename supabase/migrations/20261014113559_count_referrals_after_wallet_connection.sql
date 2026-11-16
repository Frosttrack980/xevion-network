/*
# Count referrals after wallet connection

1. Purpose
- Ensure a referral is counted and shown to the referrer only after the invited user has connected a wallet.
- Keep the existing inactive/active referral behavior: a connected referral remains inactive until a confirmed, credited deposit is recorded.

2. Modified database functions
- `get_referral_stats(uuid, bigint)`
  - Keeps Telegram profile ownership verification.
  - Counts only referral relationships whose referred profile has a non-empty wallet address.
  - Counts active referrals only when the referred profile has a confirmed, credited, positive deposit.
  - Preserves referral earnings totals.

3. Data safety
- No tables, columns, or existing rows are deleted or changed.
- Existing referral relationships remain stored so a user can become visible when they connect a wallet later.

4. Security
- The function remains `SECURITY DEFINER` with a fixed `public` search path.
- The caller must still provide the matching Telegram ID for the requested profile.

5. Important notes
- Connecting a wallet makes the referral count as a total referral.
- Depositing does not create a second referral; it changes the connected referral to active.
*/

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
  FROM public.referrals r
  JOIN public.profiles referred_profile ON referred_profile.id = r.referred_id
  WHERE r.referrer_id = p_profile_id
    AND referred_profile.wallet_address IS NOT NULL
    AND btrim(referred_profile.wallet_address) <> '';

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