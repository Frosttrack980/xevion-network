/*
# Add bonus spins to profiles

1. New Columns
- `profiles.bonus_spins` (int, default 0): extra spins a user can spend before the daily limit kicks in.

2. Modified Operations
- `process_spin` now checks bonus_spins first. When bonus_spins > 0, it decrements by 1 and allows the spin regardless of the daily limit. When bonus_spins = 0, the existing once-daily limit applies as before.

3. Security
- No new policies. bonus_spins is only mutated inside the SECURITY DEFINER process_spin function, so the client cannot set or change it directly.

4. Important Notes
- Existing daily-spin limit, prize selection, balance crediting, and spin history behavior are preserved.
- Bonus spins are consumed first, then the daily free spin becomes available.
*/

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS bonus_spins int NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.process_spin(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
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
  v_spin_id uuid;
  v_using_bonus boolean := false;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.bonus_spins > 0 THEN
    v_using_bonus := true;
  ELSE
    IF v_profile.last_spin_at = v_today THEN
      RETURN jsonb_build_object('error', 'Already spun today');
    END IF;
  END IF;

  SELECT * INTO v_plan FROM public.investment_plans WHERE id = v_profile.plan_id AND is_active = true;
  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM public.investment_plans WHERE sort_order = 0 LIMIT 1;
  END IF;

  CREATE TEMP TABLE IF NOT EXISTS _spin_eligible (
    prize_order int,
    prize_value numeric,
    weight numeric,
    segment_index int
  );
  TRUNCATE _spin_eligible;

  INSERT INTO _spin_eligible (prize_order, prize_value, weight, segment_index)
  SELECT sp.prize_order, sp.prize_value, sp.probability, sp.prize_order
  FROM public.spin_plan_prizes spp
  JOIN public.spin_prizes sp ON spp.prize_id = sp.id
  WHERE spp.plan_id = v_plan.id AND sp.is_active = true
  ORDER BY sp.prize_order;

  SELECT count(*) INTO v_idx FROM _spin_eligible;
  IF v_idx = 0 THEN
    INSERT INTO _spin_eligible (prize_order, prize_value, weight, segment_index)
    SELECT prize_order, prize_value, probability, prize_order
    FROM public.spin_prizes
    WHERE prize_order IN (0, 1, 2) AND is_active = true
    ORDER BY prize_order;
  END IF;

  SELECT sum(weight) INTO v_total_weight FROM _spin_eligible;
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

  UPDATE public.profiles
  SET balance = balance + v_prize,
      withdrawable_balance = withdrawable_balance + v_prize,
      last_spin_at = v_today,
      spin_count = spin_count + 1,
      bonus_spins = CASE WHEN v_using_bonus THEN bonus_spins - 1 ELSE bonus_spins END
  WHERE id = p_profile_id;

  IF v_prize > 0 THEN
    INSERT INTO public.transactions (profile_id, type, amount, status, description)
    VALUES (p_profile_id, 'spin', v_prize, 'completed', 'Spin wheel reward (' || v_plan.name || ')');
  END IF;

  INSERT INTO public.spin_history (profile_id, prize_amount, spin_date, reward_status)
  VALUES (p_profile_id, v_prize, v_today, 'credited')
  RETURNING id INTO v_spin_id;

  RETURN jsonb_build_object('prize', v_prize, 'index', v_segment_index, 'plan', v_plan.name, 'spin_id', v_spin_id, 'reward_status', 'credited');
END;
$function$;
