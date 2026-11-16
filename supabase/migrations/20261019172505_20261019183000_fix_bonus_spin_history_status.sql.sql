/*
# Restore bonus-spin status in spin history

## Summary
Restores the `is_bonus` value when a spin consumes a claimed bonus grant.
The special-reward update replaced the spin function and accidentally omitted
that column from its history insert, so bonus spins appeared as regular spins.

## Modified Data
- `spin_history.is_bonus`
  - New bonus spins are recorded as true when a bonus grant is consumed.
  - Existing recent bonus spins are backfilled by matching their history time
    to the corresponding bonus-grant usage audit event.

## Modified Function
- `process_spin(p_profile_id uuid, p_tg_id bigint)` now includes `is_bonus`
  in every new history record while preserving the current special-access
  reward sets and bonus-grant lifecycle.

## Security
- The function remains `SECURITY DEFINER` with a fixed `public` search path.
- Existing Telegram ID verification and execute grants are preserved.
- The backfill only uses server-generated bonus usage audit records.

## Important Notes
1. No balances or rewards are changed by the backfill.
2. Normal spins remain marked as regular spins.
*/

UPDATE public.spin_history sh
SET is_bonus = true
WHERE sh.is_bonus = false
  AND EXISTS (
    SELECT 1
    FROM public.bonus_spin_grant_audit a
    WHERE a.profile_id = sh.profile_id
      AND a.action IN ('use', 'use_complete')
      AND a.created_at BETWEEN sh.spun_at - interval '5 seconds' AND sh.spun_at + interval '5 seconds'
  );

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
  v_is_bonus boolean := false;
BEGIN
  SELECT * INTO v_profile
  FROM profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  PERFORM public.expire_bonus_spins(p_profile_id, p_tg_id);

  SELECT COALESCE(bonus_spins, 0)
  INTO v_bonus_count
  FROM profiles
  WHERE id = p_profile_id;

  IF v_profile.last_spin_at = v_today AND v_bonus_count <= 0 THEN
    RETURN jsonb_build_object('error', 'Already spun today');
  END IF;

  IF v_profile.last_spin_at = v_today AND v_bonus_count > 0 THEN
    v_use_bonus := true;
  ELSIF v_profile.last_spin_at IS DISTINCT FROM v_today THEN
    v_use_bonus := false;
  END IF;

  IF v_use_bonus THEN
    SELECT * INTO v_grant
    FROM public.bonus_spin_grants
    WHERE profile_id = p_profile_id
      AND status = 'claimed'
      AND remaining > 0
      AND (expires_at IS NULL OR expires_at > now())
    ORDER BY expires_at ASC NULLS LAST, claimed_at ASC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
      UPDATE profiles SET bonus_spins = 0 WHERE id = p_profile_id AND bonus_spins > 0;
      IF v_profile.last_spin_at = v_today THEN
        RETURN jsonb_build_object('error', 'Already spun today');
      END IF;
      v_use_bonus := false;
    END IF;
  END IF;

  SELECT * INTO v_access
  FROM public.special_spin_access
  WHERE profile_id = p_profile_id;

  IF FOUND AND v_access.enabled = true THEN
    IF v_access.eligible_25 AND v_access.eligible_50 THEN
      v_config := 'special_25_50';
    ELSIF v_access.eligible_25 THEN
      v_config := 'special_25';
    ELSIF v_access.eligible_50 THEN
      v_config := 'special_50';
    END IF;
  END IF;

  FOR v_prize IN
    SELECT *,
      ROW_NUMBER() OVER (ORDER BY prize_order) - 1 AS idx,
      CASE
        WHEN v_config = 'special_25' AND prize_order = 6 THEN 33.3334
        WHEN v_config = 'special_25' AND prize_order IN (7, 8) THEN 33.3333
        WHEN v_config = 'special_50' AND prize_order IN (6, 7) THEN 33.3333
        WHEN v_config = 'special_50' AND prize_order = 9 THEN 33.3334
        WHEN v_config = 'special_25_50' AND prize_order IN (6, 7, 8, 9) THEN 25.0000
        WHEN v_config <> 'normal' THEN 0.0000
        ELSE probability
      END AS effective_weight
    FROM spin_prizes
    WHERE is_active = true
    ORDER BY prize_order
  LOOP
    v_total_weight := v_total_weight + v_prize.effective_weight;
  END LOOP;

  IF v_total_weight <= 0 THEN
    RETURN jsonb_build_object('error', 'No prizes available');
  END IF;

  v_roll := random() * v_total_weight;

  FOR v_prize IN
    SELECT *,
      ROW_NUMBER() OVER (ORDER BY prize_order) - 1 AS idx,
      CASE
        WHEN v_config = 'special_25' AND prize_order = 6 THEN 33.3334
        WHEN v_config = 'special_25' AND prize_order IN (7, 8) THEN 33.3333
        WHEN v_config = 'special_50' AND prize_order IN (6, 7) THEN 33.3333
        WHEN v_config = 'special_50' AND prize_order = 9 THEN 33.3334
        WHEN v_config = 'special_25_50' AND prize_order IN (6, 7, 8, 9) THEN 25.0000
        WHEN v_config <> 'normal' THEN 0.0000
        ELSE probability
      END AS effective_weight
    FROM spin_prizes
    WHERE is_active = true
    ORDER BY prize_order
  LOOP
    v_cumulative := v_cumulative + v_prize.effective_weight;
    IF v_roll < v_cumulative THEN
      v_prize_index := v_prize.idx;
      v_prize_label := v_prize.label;
      EXIT;
    END IF;
  END LOOP;

  IF v_prize.id IS NULL THEN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 AS idx
    INTO v_prize
    FROM spin_prizes
    WHERE is_active = true
    ORDER BY prize_order DESC
    LIMIT 1;
    v_prize_index := v_prize.idx;
    v_prize_label := v_prize.label;
  END IF;

  IF v_use_bonus AND v_grant.id IS NOT NULL THEN
    v_grant_id := v_grant.id;
    v_is_bonus := true;

    UPDATE public.bonus_spin_grants
    SET remaining = remaining - 1,
        used_count = used_count + 1,
        status = CASE WHEN remaining - 1 = 0 THEN 'revoked' ELSE status END
    WHERE id = v_grant_id;

    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, actor)
    VALUES (
      v_grant_id,
      p_profile_id,
      CASE WHEN v_grant.remaining - 1 = 0 THEN 'use_complete' ELSE 'use' END,
      1,
      v_grant.remaining - 1,
      'member'
    );

    UPDATE profiles
    SET bonus_spins = GREATEST(bonus_spins - 1, 0)
    WHERE id = p_profile_id;
  ELSE
    UPDATE profiles
    SET last_spin_at = v_today,
        spin_count = spin_count + 1
    WHERE id = p_profile_id;
  END IF;

  UPDATE profiles
  SET balance = balance + v_prize.prize_value,
      withdrawable_balance = withdrawable_balance + v_prize.prize_value
  WHERE id = p_profile_id;

  INSERT INTO transactions (profile_id, type, amount, status, description)
  VALUES (p_profile_id, 'spin', v_prize.prize_value, 'completed', 'Spin & Win reward');

  INSERT INTO spin_history (
    profile_id, prize_amount, spin_date, reward_status, probability_config, prize_label, is_bonus
  )
  VALUES (
    p_profile_id, v_prize.prize_value, v_today, 'credited', v_config, v_prize_label, v_is_bonus
  );

  RETURN jsonb_build_object(
    'success', true,
    'prize', v_prize.prize_value,
    'index', v_prize_index,
    'used_bonus', v_is_bonus
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.process_spin(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_spin(uuid, bigint) TO anon, authenticated;
