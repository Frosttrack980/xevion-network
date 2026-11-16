/*
# Return updated balances from claim_mining

## Purpose
The frontend polls claim_mining every 10 seconds and on screen switches.
Previously, the function only returned `earned` and `rate`. The frontend
then had to do a separate profile refresh to get the new balance/total_mined.
That refresh was throttled (skipped if <10s since last refresh), so when
switching screens or returning to the app, the displayed numbers stayed stale
even though mining had been credited server-side.

Now claim_mining also returns the post-claim balance, total_mined,
withdrawable_balance, eligible_mnx, and last_mine_at so the frontend can
update the displayed values instantly without a second round-trip.

## Changes
- Modified `claim_mining` to return `balance`, `total_mined`,
  `withdrawable_balance`, `eligible_mnx`, and `last_mine_at` in both
  the earned>0 and earned==0 branches.
- In the earned>0 branch, these are fetched after the UPDATE using
  RETURNING so they reflect the new state.
- In the earned==0 branch, they come from the already-loaded v_profile record.
- No schema changes. No security changes.

## Security
- Function is already SECURITY DEFINER with search_path = 'public'.
- EXECUTE already revoked from anon, granted to authenticated.
- No changes to grants or policies.
*/

CREATE OR REPLACE FUNCTION public.claim_mining(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_plan RECORD;
  v_elapsed_hours numeric;
  v_earned numeric;
  v_now timestamptz := now();
  v_new_balance numeric;
  v_new_total_mined numeric;
  v_new_withdrawable numeric;
  v_new_eligible_mnx numeric;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.wallet_address IS NULL THEN
    RETURN jsonb_build_object('error', 'WALLET_REQUIRED', 'message', 'Connect your TON wallet to start mining');
  END IF;

  SELECT * INTO v_plan FROM investment_plans WHERE id = v_profile.plan_id AND is_active = true;
  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  v_elapsed_hours := EXTRACT(EPOCH FROM (v_now - COALESCE(v_profile.last_mine_at, v_profile.created_at))) / 3600.0;
  IF v_elapsed_hours > 168 THEN
    v_elapsed_hours := 168;
  END IF;

  v_earned := v_plan.mining_rate * v_elapsed_hours;

  IF v_earned > 0 THEN
    UPDATE profiles
    SET balance = balance + v_earned,
        total_mined = total_mined + v_earned,
        withdrawable_balance = withdrawable_balance + v_earned,
        eligible_mnx = eligible_mnx + v_earned,
        last_mine_at = v_now
    WHERE id = p_profile_id
    RETURNING balance, total_mined, withdrawable_balance, eligible_mnx
    INTO v_new_balance, v_new_total_mined, v_new_withdrawable, v_new_eligible_mnx;

    RETURN jsonb_build_object(
      'success', true,
      'earned', v_earned,
      'rate', v_plan.mining_rate,
      'balance', v_new_balance,
      'total_mined', v_new_total_mined,
      'withdrawable_balance', v_new_withdrawable,
      'eligible_mnx', v_new_eligible_mnx,
      'last_mine_at', v_now
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'earned', 0,
    'rate', v_plan.mining_rate,
    'balance', v_profile.balance,
    'total_mined', v_profile.total_mined,
    'withdrawable_balance', v_profile.withdrawable_balance,
    'eligible_mnx', v_profile.eligible_mnx,
    'last_mine_at', v_profile.last_mine_at
  );
END;
$function$;
