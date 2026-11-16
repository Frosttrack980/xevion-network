/*
# Guarantee special spin big prizes (v2)

## Summary
When a member has special_spin_access enabled with one or more reward
tiers (5/10/25/50 MNX), process_spin was giving those big prizes a
weight of only 1.0 while the small prizes kept their normal weights
(40, 30, 15, 8, 4, 2.82). This meant the "special" prizes had only
~1% chance of being selected — barely different from normal spins.

The fix: when special_custom config is active, set ALL non-special
prizes (prize_order 0-5) to weight 0.0 and give each enabled special
tier equal weight (1.0). This GUARANTEES the member wins one of their
enabled big prizes on every spin (normal and bonus).

## Modified Functions
- public.process_spin(uuid, bigint) — when v_config = 'special_custom',
  only the enabled special-tier prizes carry weight; all other prizes
  are zeroed out so the result is always one of the enabled big prizes.

## Security
- No security changes. Function remains SECURITY DEFINER, search_path
  locked to public. Existing EXECUTE grants preserved.

## Important Notes
1. No data is lost; this only changes prize selection probability.
2. Works identically for normal (free daily) spins and bonus spins —
   the special access check runs before prize selection in both paths.
3. If no tiers are selected (all eligible_* false), v_config stays
   'normal' and behavior is unchanged.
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
  v_total_weight numeric := 0;
  v_roll numeric;
  v_cumulative numeric := 0;
  v_prize_index int := 0;
  v_bonus_count int := 0;
  v_use_bonus boolean := false;
  v_access public.special_spin_access%ROWTYPE;
  v_config text := 'normal';
  v_prize_label text;
  v_grant public.bonus_spin_grants%ROWTYPE;
  v_grant_id uuid;
  v_selected_tiers int := 0;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_profile_id AND tg_id = p_tg_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'Profile not found'); END IF;

  PERFORM public.expire_bonus_spins(p_profile_id, p_tg_id);
  SELECT COALESCE(bonus_spins, 0) INTO v_bonus_count FROM public.profiles WHERE id = p_profile_id;
  IF v_profile.last_spin_at = v_today AND v_bonus_count <= 0 THEN RETURN jsonb_build_object('error', 'Already spun today'); END IF;

  IF v_profile.last_spin_at = v_today AND v_bonus_count > 0 THEN
    v_use_bonus := true;
    SELECT * INTO v_grant FROM public.bonus_spin_grants
    WHERE profile_id = p_profile_id AND status = 'claimed' AND remaining > 0
    AND (expires_at IS NULL OR expires_at > now())
    ORDER BY expires_at ASC NULLS LAST, claimed_at ASC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      UPDATE public.profiles SET bonus_spins = 0 WHERE id = p_profile_id AND bonus_spins > 0;
      RETURN jsonb_build_object('error', 'Already spun today');
    END IF;
  END IF;

  -- Check special spin access (applies to BOTH normal and bonus spins)
  SELECT * INTO v_access FROM public.special_spin_access WHERE profile_id = p_profile_id;
  IF FOUND AND v_access.enabled THEN
    v_selected_tiers := (CASE WHEN v_access.eligible_5 THEN 1 ELSE 0 END)
      + (CASE WHEN v_access.eligible_10 THEN 1 ELSE 0 END)
      + (CASE WHEN v_access.eligible_25 THEN 1 ELSE 0 END)
      + (CASE WHEN v_access.eligible_50 THEN 1 ELSE 0 END);
    IF v_selected_tiers > 0 THEN v_config := 'special_custom'; END IF;
  END IF;

  -- Prize selection: when special_custom is active, ONLY enabled big prizes
  -- carry weight (1.0 each); all other prizes are zeroed so the member is
  -- GUARANTEED to win one of their enabled special-tier prizes.
  FOR v_prize IN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 AS idx,
    CASE
      WHEN v_config = 'special_custom' AND prize_order = 6 AND v_access.eligible_5 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 7 AND v_access.eligible_10 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 8 AND v_access.eligible_25 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 9 AND v_access.eligible_50 THEN 1.0
      WHEN v_config = 'special_custom' THEN 0.0
      ELSE probability
    END AS effective_weight
    FROM public.spin_prizes WHERE is_active = true ORDER BY prize_order
  LOOP
    v_total_weight := v_total_weight + v_prize.effective_weight;
  END LOOP;

  IF v_total_weight <= 0 THEN RETURN jsonb_build_object('error', 'No prizes available'); END IF;
  v_roll := random() * v_total_weight;

  FOR v_prize IN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 AS idx,
    CASE
      WHEN v_config = 'special_custom' AND prize_order = 6 AND v_access.eligible_5 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 7 AND v_access.eligible_10 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 8 AND v_access.eligible_25 THEN 1.0
      WHEN v_config = 'special_custom' AND prize_order = 9 AND v_access.eligible_50 THEN 1.0
      WHEN v_config = 'special_custom' THEN 0.0
      ELSE probability
    END AS effective_weight
    FROM public.spin_prizes WHERE is_active = true ORDER BY prize_order
  LOOP
    v_cumulative := v_cumulative + v_prize.effective_weight;
    IF v_roll < v_cumulative THEN v_prize_index := v_prize.idx; v_prize_label := v_prize.label; EXIT; END IF;
  END LOOP;

  IF v_prize.id IS NULL THEN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 AS idx INTO v_prize
    FROM public.spin_prizes WHERE is_active = true ORDER BY prize_order DESC LIMIT 1;
    v_prize_index := v_prize.idx;
    v_prize_label := v_prize.label;
  END IF;

  IF v_use_bonus AND v_grant.id IS NOT NULL THEN
    v_grant_id := v_grant.id;
    UPDATE public.bonus_spin_grants SET remaining = remaining - 1, used_count = used_count + 1,
    status = CASE WHEN remaining - 1 = 0 THEN 'revoked' ELSE status END WHERE id = v_grant_id;
    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, actor)
    VALUES (v_grant_id, p_profile_id, CASE WHEN v_grant.remaining - 1 = 0 THEN 'use_complete' ELSE 'use' END, 1, v_grant.remaining - 1, 'member');
    UPDATE public.profiles SET bonus_spins = GREATEST(bonus_spins - 1, 0) WHERE id = p_profile_id;
  ELSE
    UPDATE public.profiles SET last_spin_at = v_today, spin_count = spin_count + 1 WHERE id = p_profile_id;
  END IF;

  UPDATE public.profiles SET balance = balance + v_prize.prize_value, withdrawable_balance = withdrawable_balance + v_prize.prize_value WHERE id = p_profile_id;
  INSERT INTO public.transactions (profile_id, type, amount, status, description) VALUES (p_profile_id, 'spin', v_prize.prize_value, 'completed', 'Spin & Win reward');
  INSERT INTO public.spin_history (profile_id, prize_amount, spin_date, reward_status, probability_config, prize_label) VALUES (p_profile_id, v_prize.prize_value, v_today, 'credited', v_config, v_prize_label);

  RETURN jsonb_build_object('success', true, 'prize', v_prize.prize_value, 'index', v_prize_index, 'used_bonus', v_use_bonus AND v_grant_id IS NOT NULL);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.process_spin(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_spin(uuid, bigint) TO anon, authenticated;
