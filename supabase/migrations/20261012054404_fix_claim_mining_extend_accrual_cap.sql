CREATE OR REPLACE FUNCTION public.claim_mining(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
v_profile RECORD;
v_plan RECORD;
v_elapsed_hours numeric;
v_earned numeric;
v_now timestamptz := now();
BEGIN
SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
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
-- Cap at 168 hours (7 days) so mining accrues even when the app is closed for extended periods
IF v_elapsed_hours > 168 THEN
v_elapsed_hours := 168;
END IF;

v_earned := v_plan.mining_rate * v_elapsed_hours;

IF v_earned > 0 THEN
UPDATE profiles
SET balance = balance + v_earned,
total_mined = total_mined + v_earned,
withdrawable_balance = withdrawable_balance + v_earned,
last_mine_at = v_now
WHERE id = p_profile_id;

RETURN jsonb_build_object('success', true, 'earned', v_earned, 'rate', v_plan.mining_rate);
END IF;

RETURN jsonb_build_object('success', true, 'earned', 0, 'rate', v_plan.mining_rate);
END;
$function$;