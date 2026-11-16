/*
# Enforce lower-to-higher plan upgrades only

## Changes
- Updates the `purchase_plan` function to prevent users from activating a plan
  that costs less than or equal to their current plan's price.
- Users can only upgrade from a lower-priced plan to a higher-priced plan.
- Once a plan is activated, it cannot be re-activated or downgraded.
- The Free plan (price = 0) can always be assigned if the user has no current plan.

## Why
Previously users could switch from a higher-tier plan back to a lower-tier plan,
which is not intended behavior. Plans should only go up, never down.

## Notes
1. The function now fetches the current plan's price and compares it to the
   target plan's price. If the target price is not strictly greater than the
   current price (and the current plan is not free/unset), the purchase is rejected.
2. The Free plan is only auto-assigned when the user has no plan_id set.
*/

CREATE OR REPLACE FUNCTION purchase_plan(
  p_profile_id uuid,
  p_plan_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_current_plan RECORD;
  v_expires_at timestamptz;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT * INTO v_plan FROM investment_plans WHERE id = p_plan_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Plan not found');
  END IF;

  -- Free plan: only assign if user has no plan yet
  IF v_plan.price = 0 THEN
    IF v_profile.plan_id IS NULL THEN
      UPDATE profiles SET plan_id = p_plan_id WHERE id = p_profile_id;
      RETURN jsonb_build_object('success', true, 'plan', v_plan.name);
    ELSE
      RETURN jsonb_build_object('error', 'You already have an active plan');
    END IF;
  END IF;

  -- Prevent re-activating the same plan
  IF v_profile.plan_id = p_plan_id THEN
    RETURN jsonb_build_object('error', 'This plan is already active');
  END IF;

  -- Check upgrade direction: target plan must be more expensive than current
  IF v_profile.plan_id IS NOT NULL THEN
    SELECT * INTO v_current_plan FROM investment_plans WHERE id = v_profile.plan_id;
    IF FOUND AND v_current_plan.price >= v_plan.price THEN
      RETURN jsonb_build_object(
        'error', 'You can only upgrade to a higher plan',
        'current_plan', v_current_plan.name,
        'current_price', v_current_plan.price
      );
    END IF;
  END IF;

  -- Check sufficient balance
  IF v_profile.balance < v_plan.price THEN
    RETURN jsonb_build_object('error', 'Insufficient balance', 'required', v_plan.price);
  END IF;

  -- Deduct from balance
  UPDATE profiles
  SET balance = balance - v_plan.price,
      total_deposited = total_deposited + v_plan.price,
      plan_id = p_plan_id,
      withdrawable_balance = withdrawable_balance + v_plan.price
  WHERE id = p_profile_id;

  -- Set expiry
  IF v_plan.duration_days > 0 THEN
    v_expires_at := now() + (v_plan.duration_days || ' days')::interval;
  ELSE
    v_expires_at := NULL;
  END IF;

  -- Record the plan purchase
  INSERT INTO user_plans (profile_id, plan_id, amount_paid, mining_rate, expires_at)
  VALUES (p_profile_id, p_plan_id, v_plan.price, v_plan.mining_rate, v_expires_at);

  -- Transaction record
  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'deposit', -v_plan.price, 'completed', 'Investment: ' || v_plan.name);

  RETURN jsonb_build_object('success', true, 'plan', v_plan.name);
END;
$$;
