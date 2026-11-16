/*
# Fix mining plan purchases to use TON balance

1. Purpose
- Correct paid mining-plan upgrades so they charge the user's TON balance.
- Stop comparing a TON plan price against the separate MNX withdrawable balance.

2. Modified Function
- Replace `purchase_plan(uuid, uuid, bigint)`.
- Keep Telegram ownership checks, active-plan checks, upgrade-only rules, transaction records, and user-plan records.
- Check and deduct `profiles.ton_balance` for paid plans.
- Return a clear TON-specific insufficient-balance message.

3. Data Safety
- No tables, columns, or existing records are deleted.
- No user balances are changed by this migration.
- Future successful upgrades deduct only the selected plan price from TON balance.

4. Security
- Preserve SECURITY DEFINER execution and the fixed `public` search path.
- Preserve profile ownership verification through the Telegram ID argument.
*/

CREATE OR REPLACE FUNCTION public.purchase_plan(
  p_profile_id uuid,
  p_plan_id uuid,
  p_tg_id bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_current_plan RECORD;
  v_price numeric;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_plan
  FROM public.investment_plans
  WHERE id = p_plan_id AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Plan not found');
  END IF;

  IF v_profile.plan_id IS NOT NULL THEN
    SELECT * INTO v_current_plan
    FROM public.investment_plans
    WHERE id = v_profile.plan_id;

    IF FOUND AND v_plan.price <= v_current_plan.price THEN
      RETURN jsonb_build_object('error', 'You can only upgrade to a higher plan');
    END IF;
  END IF;

  v_price := v_plan.price;
  IF v_price > 0 AND v_profile.ton_balance < v_price THEN
    RETURN jsonb_build_object(
      'error', 'Insufficient TON balance',
      'message', 'You need more TON to purchase this plan.'
    );
  END IF;

  IF v_price > 0 THEN
    UPDATE public.profiles
    SET ton_balance = ton_balance - v_price,
        plan_id = p_plan_id
    WHERE id = p_profile_id;
  ELSE
    UPDATE public.profiles
    SET plan_id = p_plan_id
    WHERE id = p_profile_id;
  END IF;

  INSERT INTO public.user_plans (profile_id, plan_id, amount_paid, mining_rate, is_active)
  VALUES (p_profile_id, p_plan_id, v_price, v_plan.mining_rate, true);

  INSERT INTO public.transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'plan', -v_price, 'completed', 'Plan purchase: ' || v_plan.name);

  RETURN jsonb_build_object('success', true, 'plan', v_plan.name);
END;
$function$;