/*
# Propagate Admin Mining Plan Rate & ROI Updates to Existing Holders

1. Problem Solved
- Previously, updating `investment_plans.mining_rate` wrote directly to `investment_plans`
  without first settling pending elapsed mining for existing plan holders. That meant:
  a) Existing holders with unsettled elapsed hours since `last_mine_at` would have the new
     rate applied retroactively to hours mined before the admin edit, or lose prior rate
     progress if the rate was lowered.
  b) Active `user_plans` rows kept the old `mining_rate` value.

2. Atomic RPC: `public.admin_update_mining_plan`
- Executable only by `service_role` (`SECURITY DEFINER`, fixed `search_path TO 'public'`).
- Locks the target `investment_plans` row `FOR UPDATE`.
- When `mining_rate` is changing (`p_mining_rate IS DISTINCT FROM v_plan.mining_rate`):
  - Locks existing wallet-connected holders of ONLY the edited plan (`profiles.plan_id = p_plan_id`,
    plus `plan_id IS NULL` only when the edited plan is the Free tier `sort_order = 0`)
    ordered by `id FOR UPDATE`, and calls `public.accrue_mining_earnings(v_holder.id)` BEFORE
    updating `investment_plans.mining_rate`.
  - This settles and preserves previously earned AVX balances at the old rate, updates
    `last_mine_at = now()` cleanly without resetting mining progress or double-crediting,
    and ensures all future accruals from that moment onward use the latest saved plan rate.
  - Updates `public.investment_plans` with the validated parameters.
  - Updates `public.user_plans.mining_rate` ONLY for currently active `user_plans` rows
    belonging to users actively holding `p_plan_id`, leaving historical `user_plans` from
    other/previous tiers, `amount_paid`, `transactions`, and users on other plans untouched.
*/

CREATE OR REPLACE FUNCTION public.admin_update_mining_plan(
  p_plan_id uuid,
  p_is_active boolean DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_icon text DEFAULT NULL,
  p_price numeric DEFAULT NULL,
  p_mining_rate numeric DEFAULT NULL,
  p_daily_roi numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_plan public.investment_plans%ROWTYPE;
  v_updated public.investment_plans%ROWTYPE;
  v_holder RECORD;
  v_rate_changed boolean := false;
  v_trimmed_name text;
  v_trimmed_icon text;
BEGIN
  IF p_plan_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Valid mining plan id is required');
  END IF;

  IF p_name IS NOT NULL THEN
    v_trimmed_name := btrim(p_name);
    IF v_trimmed_name = '' OR char_length(v_trimmed_name) > 60 THEN
      RETURN jsonb_build_object('error', 'Plan name must be between 1 and 60 characters.');
    END IF;
  END IF;

  IF p_icon IS NOT NULL THEN
    v_trimmed_icon := btrim(p_icon);
    IF v_trimmed_icon NOT IN (
      'pickaxe', 'rocket', 'award', 'star', 'crown', 'sparkles',
      'diamond', 'gem', 'zap', 'flame', 'shield', 'coins'
    ) THEN
      RETURN jsonb_build_object('error', 'Invalid mining plan icon.');
    END IF;
  END IF;

  IF p_price IS NOT NULL AND (p_price < 0 OR p_price > 1000000) THEN
    RETURN jsonb_build_object('error', 'TON price must be between 0 and 1,000,000.');
  END IF;

  IF p_mining_rate IS NOT NULL AND (p_mining_rate < 0 OR p_mining_rate > 1000000) THEN
    RETURN jsonb_build_object('error', 'Mining rate must be between 0 and 1,000,000.');
  END IF;

  IF p_daily_roi IS NOT NULL AND (p_daily_roi < 0 OR p_daily_roi > 1000) THEN
    RETURN jsonb_build_object('error', 'Daily ROI (%) must be between 0 and 1,000.');
  END IF;

  SELECT * INTO v_plan
  FROM public.investment_plans
  WHERE id = p_plan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'PLAN_NOT_FOUND');
  END IF;

  v_rate_changed := p_mining_rate IS NOT NULL AND p_mining_rate IS DISTINCT FROM v_plan.mining_rate;

  IF v_rate_changed THEN
    -- Accrue elapsed mining earnings at the old rate for every existing holder of this plan
    -- before changing investment_plans.mining_rate, so prior earnings are locked in cleanly.
    FOR v_holder IN
      SELECT id
      FROM public.profiles
      WHERE (
        plan_id = p_plan_id
        OR (plan_id IS NULL AND v_plan.sort_order = 0)
      )
        AND wallet_address IS NOT NULL
      ORDER BY id
      FOR UPDATE
    LOOP
      PERFORM public.accrue_mining_earnings(v_holder.id);
    END LOOP;
  END IF;

  UPDATE public.investment_plans
  SET is_active = COALESCE(p_is_active, is_active),
      name = COALESCE(v_trimmed_name, name),
      icon = COALESCE(v_trimmed_icon, icon),
      price = COALESCE(p_price, price),
      mining_rate = COALESCE(p_mining_rate, mining_rate),
      daily_roi = COALESCE(p_daily_roi, daily_roi)
  WHERE id = p_plan_id
  RETURNING * INTO v_updated;

  IF v_rate_changed THEN
    -- Keep active user_plans records aligned with the live plan rate only for current holders of this plan.
    UPDATE public.user_plans up
    SET mining_rate = v_updated.mining_rate
    FROM public.profiles p
    WHERE up.profile_id = p.id
      AND p.plan_id = p_plan_id
      AND up.plan_id = p_plan_id
      AND up.is_active = true;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'plan', to_jsonb(v_updated)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_update_mining_plan(uuid, boolean, text, text, numeric, numeric, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_mining_plan(uuid, boolean, text, text, numeric, numeric, numeric) TO service_role;
