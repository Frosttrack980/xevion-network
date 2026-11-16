/*
# Add secure Spin & Win history and atomic reward records

1. New Tables
- `spin_history`
- `id` (uuid primary key): unique identifier for each completed spin.
- `profile_id` (uuid): the Telegram profile that completed the spin.
- `prize_amount` (numeric): the server-selected MNX reward.
- `spun_at` (timestamptz): the database timestamp when the spin completed.
- `spin_date` (date): the server date used for the daily uniqueness guard.
- `reward_status` (text): the crediting result, currently recorded as `credited` only after the balance update succeeds.

2. Modified Operations
- `process_spin` continues to select prizes, enforce daily eligibility, update the profile balance, and add the transaction record.
- `process_spin` now also inserts one unique history row in the same database operation.
- A unique profile/date index prevents a second history record for the same user's daily spin.
- `fetch_spin_history` returns only paginated records for a profile whose Telegram ID also matches the caller-supplied Telegram identity.

3. Security
- Row-level security is enabled on `spin_history`.
- Direct table access is denied to anonymous and authenticated browser roles through deny-by-default policies.
- History reads are exposed only through a `SECURITY DEFINER` function with a fixed search path and bounded pagination.
- The history reader is granted to the browser roles because the app uses verified Telegram identity rather than Supabase login sessions.

4. Important Notes
- Existing plan eligibility, weighted prize selection, daily limits, balance updates, and transaction history behavior are preserved.
- A failed history insert causes the complete spin operation to fail rather than crediting a reward without a history record.
- No existing records are deleted or modified by this migration.
*/

CREATE TABLE IF NOT EXISTS public.spin_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  prize_amount numeric(18,6) NOT NULL CHECK (prize_amount >= 0),
  spun_at timestamptz NOT NULL DEFAULT now(),
  spin_date date NOT NULL DEFAULT CURRENT_DATE,
  reward_status text NOT NULL DEFAULT 'credited' CHECK (reward_status IN ('credited', 'pending', 'failed'))
);

CREATE INDEX IF NOT EXISTS spin_history_profile_time_idx
  ON public.spin_history (profile_id, spun_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS spin_history_profile_date_key
  ON public.spin_history (profile_id, spin_date);

ALTER TABLE public.spin_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "spin_history_direct_select_denied" ON public.spin_history;
CREATE POLICY "spin_history_direct_select_denied" ON public.spin_history
  FOR SELECT TO anon, authenticated USING (false);

DROP POLICY IF EXISTS "spin_history_direct_insert_denied" ON public.spin_history;
CREATE POLICY "spin_history_direct_insert_denied" ON public.spin_history
  FOR INSERT TO anon, authenticated WITH CHECK (false);

DROP POLICY IF EXISTS "spin_history_direct_update_denied" ON public.spin_history;
CREATE POLICY "spin_history_direct_update_denied" ON public.spin_history
  FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "spin_history_direct_delete_denied" ON public.spin_history;
CREATE POLICY "spin_history_direct_delete_denied" ON public.spin_history
  FOR DELETE TO anon, authenticated USING (false);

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
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.last_spin_at = v_today THEN
    RETURN jsonb_build_object('error', 'Already spun today');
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
      spin_count = spin_count + 1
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

CREATE OR REPLACE FUNCTION public.fetch_spin_history(
  p_profile_id uuid,
  p_tg_id bigint,
  p_limit int DEFAULT 5,
  p_offset int DEFAULT 0
)
RETURNS SETOF public.spin_history
LANGUAGE sql
SECURITY DEFINER SET search_path = public
AS $function$
  SELECT sh.*
  FROM public.spin_history sh
  WHERE sh.profile_id = p_profile_id
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = p_profile_id
        AND p.tg_id = p_tg_id
    )
  ORDER BY sh.spun_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 5), 1), 50)
  OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$function$;

REVOKE ALL ON TABLE public.spin_history FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.fetch_spin_history(uuid, bigint, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fetch_spin_history(uuid, bigint, int, int) TO anon, authenticated;
