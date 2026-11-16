/*
# Spin & Win — Plan-tiered prizes with server-enforced probabilities

## Summary
Replaces the old fixed 8-segment wheel with a 10-prize system where each membership plan
can only win prizes assigned to its tier. Probabilities are enforced server-side.

## New Table: spin_prizes
- Stores the 10 possible prize values with their global probability weights.
- The `prize_order` field determines which segment on the wheel the prize occupies (0-9).
- Probabilities sum to 100% across all 10 prizes.

## New Table: spin_plan_prizes
- Maps each investment plan to the subset of prizes it can win.
- When a user spins, only prizes linked to their current plan are eligible.
- The server re-normalizes probabilities within the eligible subset.

## Updated Function: process_spin
- Looks up the user's current plan, fetches eligible prizes, re-normalizes probabilities,
- and selects a winner using a weighted random draw.
- Returns the prize amount AND the segment index (0-9) so the client can animate the wheel.
- Credits the prize to balance + withdrawable_balance.
*/

-- ===== SPIN PRIZES TABLE =====
CREATE TABLE IF NOT EXISTS spin_prizes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prize_value numeric(18,6) NOT NULL,
  label text NOT NULL,
  probability numeric(10,4) NOT NULL,  -- percentage weight (e.g. 30.0 = 30%)
  prize_order int NOT NULL UNIQUE,     -- 0-9, determines wheel segment position
  color text NOT NULL DEFAULT '#1a1f3a',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE spin_prizes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_spin_prizes" ON spin_prizes;
CREATE POLICY "anon_select_spin_prizes" ON spin_prizes
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_spin_prizes" ON spin_prizes;
CREATE POLICY "anon_insert_spin_prizes" ON spin_prizes
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_spin_prizes" ON spin_prizes;
CREATE POLICY "anon_update_spin_prizes" ON spin_prizes
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- Seed the 10 prizes (probabilities sum to 100)
INSERT INTO spin_prizes (prize_value, label, probability, prize_order, color) VALUES
  (0.05,  '$0.05',  30.0,  0, '#1a2a4a'),
  (0.10,  '$0.10',  25.0,  1, '#0f1f3a'),
  (0.25,  '$0.25',  18.0,  2, '#1a2a4a'),
  (0.50,  '$0.50',  12.0,  3, '#0f1f3a'),
  (1.00,  '$1.00',   7.0,  4, '#1a2a4a'),
  (2.00,  '$2.00',   4.0,  5, '#0f1f3a'),
  (5.00,  '$5.00',   2.5,  6, '#1a2a4a'),
  (10.00, '$10.00',  1.0,  7, '#0f1f3a'),
  (25.00, '$25.00',  0.4,  8, '#1a2a4a'),
  (50.00, '$50.00',  0.1,  9, '#0f1f3a')
ON CONFLICT (prize_order) DO UPDATE
  SET prize_value = EXCLUDED.prize_value,
      label = EXCLUDED.label,
      probability = EXCLUDED.probability,
      color = EXCLUDED.color;

-- ===== SPIN PLAN PRIZES TABLE =====
CREATE TABLE IF NOT EXISTS spin_plan_prizes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES investment_plans(id) ON DELETE CASCADE,
  prize_id uuid NOT NULL REFERENCES spin_prizes(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE(plan_id, prize_id)
);

ALTER TABLE spin_plan_prizes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_spin_plan_prizes" ON spin_plan_prizes;
CREATE POLICY "anon_select_spin_plan_prizes" ON spin_plan_prizes
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_spin_plan_prizes" ON spin_plan_prizes;
CREATE POLICY "anon_insert_spin_plan_prizes" ON spin_plan_prizes
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_spin_plan_prizes" ON spin_plan_prizes;
CREATE POLICY "anon_delete_spin_plan_prizes" ON spin_plan_prizes
  FOR DELETE TO anon, authenticated USING (true);

-- Seed plan-prize mappings
-- Free Members: $0.05, $0.10, $0.25
INSERT INTO spin_plan_prizes (plan_id, prize_id)
SELECT p.id, sp.id FROM investment_plans p, spin_prizes sp
WHERE p.sort_order = 0 AND sp.prize_order IN (0, 1, 2)
ON CONFLICT DO NOTHING;

-- Starter: $0.05, $0.10, $0.25, $0.50
INSERT INTO spin_plan_prizes (plan_id, prize_id)
SELECT p.id, sp.id FROM investment_plans p, spin_prizes sp
WHERE p.sort_order = 1 AND sp.prize_order IN (0, 1, 2, 3)
ON CONFLICT DO NOTHING;

-- Bronze: $0.05, $0.10, $0.25, $0.50, $1.00
INSERT INTO spin_plan_prizes (plan_id, prize_id)
SELECT p.id, sp.id FROM investment_plans p, spin_prizes sp
WHERE p.sort_order = 2 AND sp.prize_order IN (0, 1, 2, 3, 4)
ON CONFLICT DO NOTHING;

-- Silver: $0.10, $0.25, $0.50, $1.00, $2.00
INSERT INTO spin_plan_prizes (plan_id, prize_id)
SELECT p.id, sp.id FROM investment_plans p, spin_prizes sp
WHERE p.sort_order = 3 AND sp.prize_order IN (1, 2, 3, 4, 5)
ON CONFLICT DO NOTHING;

-- Gold: $0.10, $0.25, $0.50, $1.00, $2.00, $5.00
INSERT INTO spin_plan_prizes (plan_id, prize_id)
SELECT p.id, sp.id FROM investment_plans p, spin_prizes sp
WHERE p.sort_order = 4 AND sp.prize_order IN (1, 2, 3, 4, 5, 6)
ON CONFLICT DO NOTHING;

-- Platinum: $0.25, $0.50, $1.00, $2.00, $5.00
INSERT INTO spin_plan_prizes (plan_id, prize_id)
SELECT p.id, sp.id FROM investment_plans p, spin_prizes sp
WHERE p.sort_order = 5 AND sp.prize_order IN (2, 3, 4, 5, 6)
ON CONFLICT DO NOTHING;

-- Diamond: $0.25, $0.50, $1.00, $2.00, $5.00, $10.00
INSERT INTO spin_plan_prizes (plan_id, prize_id)
SELECT p.id, sp.id FROM investment_plans p, spin_prizes sp
WHERE p.sort_order = 6 AND sp.prize_order IN (2, 3, 4, 5, 6, 7)
ON CONFLICT DO NOTHING;

-- Emerald: $0.50, $1.00, $2.00, $5.00, $10.00
INSERT INTO spin_plan_prizes (plan_id, prize_id)
SELECT p.id, sp.id FROM investment_plans p, spin_prizes sp
WHERE p.sort_order = 7 AND sp.prize_order IN (3, 4, 5, 6, 7)
ON CONFLICT DO NOTHING;

-- Ruby: $0.50, $1.00, $2.00, $5.00, $10.00, $25.00
INSERT INTO spin_plan_prizes (plan_id, prize_id)
SELECT p.id, sp.id FROM investment_plans p, spin_prizes sp
WHERE p.sort_order = 8 AND sp.prize_order IN (3, 4, 5, 6, 7, 8)
ON CONFLICT DO NOTHING;

-- Whale: $1.00, $2.00, $5.00, $10.00, $25.00, $50.00
INSERT INTO spin_plan_prizes (plan_id, prize_id)
SELECT p.id, sp.id FROM investment_plans p, spin_prizes sp
WHERE p.sort_order = 9 AND sp.prize_order IN (4, 5, 6, 7, 8, 9)
ON CONFLICT DO NOTHING;

-- ===== UPDATED process_spin FUNCTION =====
CREATE OR REPLACE FUNCTION public.process_spin(p_profile_id uuid)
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
  -- We use a temp table to hold eligible prizes with re-normalized probabilities
  CREATE TEMP TABLE IF NOT EXISTS _spin_eligible (
    prize_order int,
    prize_value numeric,
    weight numeric,
    segment_index int
  );
  DELETE FROM _spin_eligible;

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

  DROP TABLE IF EXISTS _spin_eligible;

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
