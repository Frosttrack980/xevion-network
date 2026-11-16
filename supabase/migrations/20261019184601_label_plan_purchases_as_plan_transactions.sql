/*
# Label plan purchases separately from deposits

## Summary
Corrects transaction history so buying a mining plan is not recorded or displayed as a deposit. A plan purchase is an outgoing payment from the member's balance and now uses its own `plan` transaction type.

## Modified Tables
- `public.transactions`
  - Extends the transaction type check constraint to allow `plan`.
  - Existing rows are preserved unchanged.

## Modified Functions
- `public.purchase_plan(p_profile_id, p_plan_id, p_tg_id)`
  - Records plan purchases with type `plan` instead of `deposit`.
  - Keeps the existing Telegram ownership check, balance deduction, plan activation, and user-plan creation behavior.

## Security
- No permissions or RLS policies are changed.
- The existing security-definer function and Telegram ID verification remain in place.

## Important Notes
1. This fixes future transaction records; it does not rewrite existing history.
2. Real wallet deposits continue using the `deposit` type.
3. Plan purchases remain excluded from earned-income totals because they are negative outgoing transactions.
*/

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_type_check;

ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_type_check
  CHECK (type IN ('deposit', 'withdraw', 'mining', 'referral', 'daily', 'spin', 'task', 'verification', 'swap', 'plan'));

CREATE OR REPLACE FUNCTION public.purchase_plan(p_profile_id uuid, p_plan_id uuid, p_tg_id bigint)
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
    SELECT * INTO v_current_plan FROM public.investment_plans WHERE id = v_profile.plan_id;
    IF FOUND AND v_plan.price <= v_current_plan.price THEN
      RETURN jsonb_build_object('error', 'You can only upgrade to a higher plan');
    END IF;
  END IF;

  v_price := v_plan.price;
  IF v_price > 0 AND v_profile.withdrawable_balance < v_price THEN
    RETURN jsonb_build_object('error', 'Insufficient withdrawable balance');
  END IF;

  IF v_price > 0 THEN
    UPDATE public.profiles
    SET balance = balance - v_price,
        withdrawable_balance = withdrawable_balance - v_price,
        plan_id = p_plan_id
    WHERE id = p_profile_id;
  ELSE
    UPDATE public.profiles SET plan_id = p_plan_id WHERE id = p_profile_id;
  END IF;

  INSERT INTO public.user_plans (profile_id, plan_id, amount_paid, mining_rate, is_active)
  VALUES (p_profile_id, p_plan_id, v_price, v_plan.mining_rate, true);

  INSERT INTO public.transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'plan', -v_price, 'completed', 'Plan purchase: ' || v_plan.name);

  RETURN jsonb_build_object('success', true, 'plan', v_plan.name);
END;
$function$;