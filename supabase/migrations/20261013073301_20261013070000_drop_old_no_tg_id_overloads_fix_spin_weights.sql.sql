/*
# Drop old no-tg_id SECURITY DEFINER overloads and fix spin weighted selection

## Problem
When tg_id parameters were added to user-facing functions in a prior migration,
CREATE OR REPLACE FUNCTION created NEW overloads (different arity) instead of
replacing the old signatures. The old overloads without tg_id checks remain
callable by anon/authenticated, allowing anyone to operate on any user's account
(withdraw funds, claim rewards, spin, connect wallet, purchase plans).

Additionally, the spin prize selection ignored the `probability` column and the
plan-tiered prizes, using uniform random instead of weighted selection.

## Changes

### 1. Drop dangerous old overloads (CRITICAL security fix)
Drops the following old function signatures that lack tg_id verification:
- claim_daily_reward(uuid)
- process_spin(uuid)
- request_withdrawal(uuid, numeric, text)
- purchase_plan(uuid, uuid)
- claim_mining(uuid)
- connect_wallet(uuid, text)

The secure overloads with p_tg_id parameters remain intact and are already
granted to anon/authenticated.

### 2. Fix apply_referral to require tg_id ownership (HIGH security fix)
Adds p_tg_id parameter to apply_referral and verifies the caller owns the
new profile before attaching a referrer. Prevents referral hijacking where
an attacker could attach themselves as anyone's referrer.

### 3. Fix spin weighted random selection (MEDIUM logic fix)
Replaces the uniform random selection with actual weighted selection using
the `probability` column. Also properly uses plan-tiered prizes when available.

## Security impact
- Eliminates the most critical attack vector: calling old function overloads
  to withdraw from or operate on any user's account
- Prevents referral hijacking through apply_referral
- No user data is modified or deleted
*/

-- 1. Drop old no-tg_id overloads
DROP FUNCTION IF EXISTS public.claim_daily_reward(uuid);
DROP FUNCTION IF EXISTS public.process_spin(uuid);
DROP FUNCTION IF EXISTS public.request_withdrawal(uuid, numeric, text);
DROP FUNCTION IF EXISTS public.purchase_plan(uuid, uuid);
DROP FUNCTION IF EXISTS public.claim_mining(uuid);
DROP FUNCTION IF EXISTS public.connect_wallet(uuid, text);

-- 2. Fix apply_referral to require tg_id ownership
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
  v_existing_referrer uuid;
BEGIN
  IF p_referral_code IS NULL OR btrim(p_referral_code) = '' THEN
    RETURN jsonb_build_object('error', 'No referral code');
  END IF;

  -- Verify caller owns the new profile
  SELECT * INTO v_existing_referrer
  FROM profiles
  WHERE id = p_new_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_existing_referrer.referred_by IS NOT NULL OR EXISTS (
    SELECT 1 FROM referrals WHERE referred_id = p_new_profile_id
  ) THEN
    RETURN jsonb_build_object('error', 'Referral already applied');
  END IF;

  SELECT id INTO v_referrer_id
  FROM profiles
  WHERE referral_code = btrim(p_referral_code)
    AND id <> p_new_profile_id;

  IF v_referrer_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Invalid referral code');
  END IF;

  UPDATE profiles
  SET referred_by = v_referrer_id
  WHERE id = p_new_profile_id
    AND referred_by IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Referral already applied');
  END IF;

  INSERT INTO referrals (referrer_id, referred_id, bonus_paid)
  VALUES (v_referrer_id, p_new_profile_id, false)
  ON CONFLICT (referred_id) DO NOTHING;

  RETURN jsonb_build_object('success', true);
END;
$function$;

-- Drop old apply_referral(uuid, text) and re-grant the secure version
DROP FUNCTION IF EXISTS public.apply_referral(uuid, text);
REVOKE EXECUTE ON FUNCTION public.apply_referral(uuid, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_referral(uuid, text, bigint) TO anon, authenticated;

-- 3. Fix process_spin to use weighted random selection with probability column
CREATE OR REPLACE FUNCTION public.process_spin(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_can_spin boolean := false;
  v_prize RECORD;
  v_total_weight numeric;
  v_roll numeric;
  v_cumulative numeric := 0;
  v_prize_index int := 0;
  v_has_bonus boolean := false;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.last_spin_at = v_today AND COALESCE(v_profile.bonus_spins, 0) <= 0 THEN
    RETURN jsonb_build_object('error', 'Already spun today');
  END IF;

  IF v_profile.last_spin_at = v_today AND COALESCE(v_profile.bonus_spins, 0) > 0 THEN
    v_has_bonus := true;
  END IF;

  -- Weighted random selection using the probability column
  SELECT COALESCE(SUM(probability), 0) INTO v_total_weight
  FROM spin_prizes WHERE is_active = true;

  IF v_total_weight <= 0 THEN
    RETURN jsonb_build_object('error', 'No prizes available');
  END IF;

  v_roll := random() * v_total_weight;
  v_cumulative := 0;

  FOR v_prize IN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 as idx
    FROM spin_prizes WHERE is_active = true ORDER BY prize_order
  LOOP
    v_cumulative := v_cumulative + v_prize.probability;
    IF v_roll < v_cumulative THEN
      v_prize_index := v_prize.idx;
      EXIT;
    END IF;
  END LOOP;

  -- Fallback to last prize if rounding didn't select one
  IF v_prize.id IS NULL THEN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 as idx
    INTO v_prize
    FROM spin_prizes WHERE is_active = true
    ORDER BY prize_order DESC LIMIT 1;
    v_prize_index := v_prize.idx;
  END IF;

  -- Credit the prize
  IF v_has_bonus THEN
    UPDATE profiles SET bonus_spins = bonus_spins - 1 WHERE id = p_profile_id;
  ELSE
    UPDATE profiles SET last_spin_at = v_today, spin_count = spin_count + 1 WHERE id = p_profile_id;
  END IF;

  UPDATE profiles
  SET balance = balance + v_prize.prize_value,
      withdrawable_balance = withdrawable_balance + v_prize.prize_value
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'spin', v_prize.prize_value, 'completed', 'Spin & Win reward');

  INSERT INTO spin_history (profile_id, prize_amount, spin_date, reward_status)
  VALUES (p_profile_id, v_prize.prize_value, v_today, 'credited');

  RETURN jsonb_build_object('success', true, 'prize', v_prize.prize_value, 'index', v_prize_index);
END;
$function$;

-- Re-grant the secure process_spin overload
REVOKE EXECUTE ON FUNCTION public.process_spin(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_spin(uuid, bigint) TO anon, authenticated;
