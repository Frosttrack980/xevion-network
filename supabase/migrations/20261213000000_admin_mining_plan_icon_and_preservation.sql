/*
# Admin Mining Plan Editing & Existing Holder Preservation

1. Schema addition
- Adds nullable `icon text` column (default `'pickaxe'`) to `public.investment_plans`
  so Admins can change any existing mining plan's icon while preserving all rows,
  IDs, hierarchy (`sort_order`), active plans, balances, mining history, and transactions.
- Backfills `icon` only where currently NULL/empty based on the original tier defaults.

2. Preserve existing active plans when a plan is disabled
- Updates `public.accrue_mining_earnings(uuid)` and `public.claim_mining(uuid, bigint)`
  so users who already hold `profiles.plan_id` keep accruing and claiming at their active
  plan's `mining_rate` even if Admin turns that plan OFF (`is_active = false`).
- New purchases and upgrades (`purchase_plan`, `credit_verified_deposit`) and initial free
  plan assignment (`connect_wallet`) continue requiring `is_active = true`, so disabled
  plans cannot be newly purchased or upgraded into.
- Re-asserts `service_role`-only execute permissions on both functions.
*/

ALTER TABLE public.investment_plans
  ADD COLUMN IF NOT EXISTS icon text DEFAULT 'pickaxe';

UPDATE public.investment_plans
SET icon = CASE name
  WHEN 'Free Plan' THEN 'pickaxe'
  WHEN 'Starter' THEN 'rocket'
  WHEN 'Bronze' THEN 'award'
  WHEN 'Silver' THEN 'star'
  WHEN 'Gold' THEN 'crown'
  WHEN 'Platinum' THEN 'sparkles'
  WHEN 'Diamond' THEN 'diamond'
  WHEN 'Emerald' THEN 'gem'
  WHEN 'Ruby' THEN 'gem'
  WHEN 'Whale' THEN 'crown'
  ELSE COALESCE(NULLIF(btrim(icon), ''), 'pickaxe')
END
WHERE icon IS NULL OR btrim(icon) = '';

CREATE OR REPLACE FUNCTION public.accrue_mining_earnings(p_profile_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_now timestamptz := now();
  v_hours numeric;
  v_earned numeric := 0;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND OR v_profile.wallet_address IS NULL THEN
    RETURN 0;
  END IF;

  IF v_profile.last_mine_at IS NULL THEN
    UPDATE public.profiles SET last_mine_at = v_now WHERE id = p_profile_id;
    RETURN 0;
  END IF;

  v_hours := LEAST(GREATEST(EXTRACT(EPOCH FROM (v_now - v_profile.last_mine_at)) / 3600.0, 0), 168);

  -- Preserve existing users' assigned plan rate even if Admin disables the plan for new purchases.
  IF v_profile.plan_id IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.investment_plans WHERE id = v_profile.plan_id;
  END IF;
  IF NOT FOUND OR v_profile.plan_id IS NULL THEN
    SELECT * INTO v_plan FROM public.investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  v_earned := COALESCE(v_plan.mining_rate, 0) * v_hours;

  UPDATE public.profiles
  SET balance = balance + v_earned,
      total_mined = total_mined + v_earned,
      withdrawable_balance = withdrawable_balance + v_earned,
      eligible_mnx = eligible_mnx + v_earned,
      last_mine_at = v_now
  WHERE id = p_profile_id;

  RETURN v_earned;
END;
$function$;

REVOKE ALL ON FUNCTION public.accrue_mining_earnings(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accrue_mining_earnings(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_mining(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_earned numeric;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.wallet_address IS NULL THEN
    RETURN jsonb_build_object('error', 'WALLET_REQUIRED', 'message', 'Connect your TON wallet to start mining');
  END IF;

  v_earned := public.accrue_mining_earnings(p_profile_id);

  SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id;

  IF v_profile.plan_id IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.investment_plans WHERE id = v_profile.plan_id;
  END IF;
  IF NOT FOUND OR v_profile.plan_id IS NULL THEN
    SELECT * INTO v_plan FROM public.investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'earned', v_earned,
    'rate', COALESCE(v_plan.mining_rate, 0),
    'balance', v_profile.balance,
    'total_mined', v_profile.total_mined,
    'withdrawable_balance', v_profile.withdrawable_balance,
    'eligible_mnx', v_profile.eligible_mnx,
    'last_mine_at', v_profile.last_mine_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_mining(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_mining(uuid, bigint) TO service_role;
