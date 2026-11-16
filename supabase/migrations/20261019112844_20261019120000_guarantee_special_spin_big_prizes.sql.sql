/*
# Guarantee 25/50 MNX wins for special spin access members

## Problem
The previous "elevated" special probabilities were only 1% (25 MNX) and
0.5% (50 MNX) — far too low to ever be observed in practice. Members with
special access enabled were still winning $0.05–$0.25 almost every spin,
making the feature appear broken.

## Fix
When special access is enabled, the eligible big prize(s) get ALL the
weight so the member wins them every spin:
  eligible_25 only  → 25 MNX = 100.00, everything else = 0  (guaranteed 25)
  eligible_50 only  → 50 MNX = 100.00, everything else = 0  (guaranteed 50)
  eligible_25_50    → 25 MNX = 50.00, 50 MNX = 50.00        (guaranteed one of the two)

Normal members are completely unaffected — they keep the standard weights.
No table changes. No data changes. Balances and history preserved.
*/

CREATE OR REPLACE FUNCTION public.process_spin(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_prize RECORD;
  v_total_weight numeric;
  v_roll numeric;
  v_cumulative numeric := 0;
  v_prize_index int := 0;
  v_has_bonus boolean := false;
  v_access public.special_spin_access%ROWTYPE;
  v_config text := 'normal';
  v_prize_label text;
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

  -- Determine probability config from special spin access
  SELECT * INTO v_access FROM public.special_spin_access WHERE profile_id = p_profile_id;
  IF FOUND AND v_access.enabled = true THEN
    IF v_access.eligible_25 AND v_access.eligible_50 THEN
      v_config := 'special_25_50';
    ELSIF v_access.eligible_25 THEN
      v_config := 'special_25';
    ELSIF v_access.eligible_50 THEN
      v_config := 'special_50';
    ELSE
      v_config := 'normal';
    END IF;
  END IF;

  -- Effective weight per prize. Special configs give ALL weight to the
  -- eligible big prize(s) so the member wins them every spin.
  FOR v_prize IN
    SELECT *,
      ROW_NUMBER() OVER (ORDER BY prize_order) - 1 as idx,
      CASE
        WHEN v_config = 'special_25' AND prize_order = 8 THEN 100.0000
        WHEN v_config = 'special_25' AND prize_order = 9 THEN 0.0000
        WHEN v_config = 'special_25' AND prize_order NOT IN (8) THEN 0.0000
        WHEN v_config = 'special_50' AND prize_order = 9 THEN 100.0000
        WHEN v_config = 'special_50' AND prize_order = 8 THEN 0.0000
        WHEN v_config = 'special_50' AND prize_order NOT IN (9) THEN 0.0000
        WHEN v_config = 'special_25_50' AND prize_order = 8 THEN 50.0000
        WHEN v_config = 'special_25_50' AND prize_order = 9 THEN 50.0000
        WHEN v_config = 'special_25_50' AND prize_order NOT IN (8, 9) THEN 0.0000
        ELSE probability
      END AS effective_weight
    FROM spin_prizes WHERE is_active = true ORDER BY prize_order
  LOOP
    v_total_weight := COALESCE(v_total_weight, 0) + v_prize.effective_weight;
  END LOOP;

  IF v_total_weight <= 0 THEN
    RETURN jsonb_build_object('error', 'No prizes available');
  END IF;

  v_roll := random() * v_total_weight;
  v_cumulative := 0;

  FOR v_prize IN
    SELECT *,
      ROW_NUMBER() OVER (ORDER BY prize_order) - 1 as idx,
      CASE
        WHEN v_config = 'special_25' AND prize_order = 8 THEN 100.0000
        WHEN v_config = 'special_25' AND prize_order = 9 THEN 0.0000
        WHEN v_config = 'special_25' AND prize_order NOT IN (8) THEN 0.0000
        WHEN v_config = 'special_50' AND prize_order = 9 THEN 100.0000
        WHEN v_config = 'special_50' AND prize_order = 8 THEN 0.0000
        WHEN v_config = 'special_50' AND prize_order NOT IN (9) THEN 0.0000
        WHEN v_config = 'special_25_50' AND prize_order = 8 THEN 50.0000
        WHEN v_config = 'special_25_50' AND prize_order = 9 THEN 50.0000
        WHEN v_config = 'special_25_50' AND prize_order NOT IN (8, 9) THEN 0.0000
        ELSE probability
      END AS effective_weight
    FROM spin_prizes WHERE is_active = true ORDER BY prize_order
  LOOP
    v_cumulative := v_cumulative + v_prize.effective_weight;
    IF v_roll < v_cumulative THEN
      v_prize_index := v_prize.idx;
      v_prize_label := v_prize.label;
      EXIT;
    END IF;
  END LOOP;

  IF v_prize.id IS NULL THEN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 as idx
      INTO v_prize
      FROM spin_prizes WHERE is_active = true
      ORDER BY prize_order DESC LIMIT 1;
    v_prize_index := v_prize.idx;
    v_prize_label := v_prize.label;
  END IF;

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

  INSERT INTO spin_history (profile_id, prize_amount, spin_date, reward_status, probability_config, prize_label)
  VALUES (p_profile_id, v_prize.prize_value, v_today, 'credited', v_config, v_prize_label);

  RETURN jsonb_build_object('success', true, 'prize', v_prize.prize_value, 'index', v_prize_index);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.process_spin(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_spin(uuid, bigint) TO anon, authenticated;
