/*
# Fix Spin & Win DELETE requires WHERE clause issue

## What changed
The `process_spin` function uses a temp table `_spin_eligible` to hold
eligible prizes during weighted random selection. The `DELETE FROM _spin_eligible`
statement (used to clear the temp table before inserting new rows) was triggering
a "DELETE requires a WHERE clause" error.

## Fix
Replaced `DELETE FROM _spin_eligible` with `TRUNCATE _spin_eligible`,
which is the correct way to empty a temp table and bypasses RLS entirely.

Also replaced `DROP TABLE IF EXISTS _spin_eligible` at the end with
`TRUNCATE _spin_eligible` to keep the temp table for reuse across calls
within the same session, avoiding CREATE/DROP overhead.

## Security
No security changes — the function is already SECURITY DEFINER and only
operates on a temp table.
*/

CREATE OR REPLACE FUNCTION process_spin(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_prize numeric;
  v_idx int;
  v_segment_index int;
  v_eligible RECORD;
  v_total_weight numeric;
  v_rand numeric;
  v_accumulated numeric;
  v_plan RECORD;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.last_spin_at = v_today THEN
    RETURN jsonb_build_object('error', 'Already spun today');
  END IF;

  -- Get the user's current plan
  SELECT * INTO v_plan FROM investment_plans WHERE id = v_profile.plan_id AND is_active = true;
  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  -- Fetch eligible prizes for this plan, ordered by prize_order (segment position)
  CREATE TEMP TABLE IF NOT EXISTS _spin_eligible (
    prize_order int,
    prize_value numeric,
    weight numeric,
    segment_index int
  );
  TRUNCATE _spin_eligible;

  -- Insert eligible prizes with their original probabilities
  INSERT INTO _spin_eligible (prize_order, prize_value, weight, segment_index)
  SELECT sp.prize_order, sp.prize_value, sp.probability, sp.prize_order
  FROM spin_plan_prizes spp
  JOIN spin_prizes sp ON spp.prize_id = sp.id
  WHERE spp.plan_id = v_plan.id AND sp.is_active = true
  ORDER BY sp.prize_order;

  -- Check we have eligible prizes
  SELECT count(*) INTO v_idx FROM _spin_eligible;
  IF v_idx = 0 THEN
    -- Fallback: use the 3 smallest prizes
    INSERT INTO _spin_eligible (prize_order, prize_value, weight, segment_index)
    SELECT prize_order, prize_value, probability, prize_order
    FROM spin_prizes WHERE prize_order IN (0, 1, 2) AND is_active = true
    ORDER BY prize_order;
  END IF;

  -- Re-normalize: total probability should be 100
  SELECT sum(weight) INTO v_total_weight FROM _spin_eligible;

  -- Weighted random selection
  v_rand := random() * v_total_weight;
  v_accumulated := 0;
  v_segment_index := 0;
  v_prize := 0;

  FOR v_eligible IN SELECT * FROM _spin_eligible ORDER BY prize_order LOOP
    v_accumulated := v_accumulated + v_eligible.weight;
    IF v_rand <= v_accumulated THEN
      v_prize := v_eligible.prize_value;
      v_segment_index := v_eligible.segment_index;
      EXIT;
    END IF;
  END LOOP;

  TRUNCATE _spin_eligible;

  -- Credit the prize
  UPDATE profiles
  SET balance = balance + v_prize,
      withdrawable_balance = withdrawable_balance + v_prize,
      last_spin_at = v_today,
      spin_count = spin_count + 1
  WHERE id = p_profile_id;

  IF v_prize > 0 THEN
    INSERT INTO transactions (profile_id, type, amount, status, description)
    VALUES (p_profile_id, 'spin', v_prize, 'completed', 'Spin wheel reward (' || v_plan.name || ')');
  END IF;

  RETURN jsonb_build_object('prize', v_prize, 'index', v_segment_index, 'plan', v_plan.name);
END;
$function$;
