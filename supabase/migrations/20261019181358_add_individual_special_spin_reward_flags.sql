/*
# Add individual special-spin reward controls

## Summary
Adds independent admin-controlled eligibility switches for the 5, 10, 25, and 50 MNX special-spin rewards. Existing members keep their current access behavior by defaulting the new 5 and 10 MNX switches to enabled.

## Modified Tables
- `public.special_spin_access`
  - Adds `eligible_5` for the 5 MNX tier.
  - Adds `eligible_10` for the 10 MNX tier.
- `public.special_spin_access_audit`
  - Adds `eligible_5` and `eligible_10` so audit entries preserve every selected tier.

## Modified Functions
- Adds a service-role-only `admin_set_special_spin_access` overload accepting all four tier flags.
- Updates `admin_get_special_spin_access` to return all four flags.
- Updates `process_spin` so enabled members receive a reward only from the selected tiers, distributed evenly among those tiers. Normal members retain the existing probability table.

## Security
- RLS remains enabled on the existing tables.
- The administrative mutation and read functions remain `SECURITY DEFINER` with a fixed `public` search path and are not executable by public roles.
- The public spin function continues to require the profile ID and Telegram ID pair.

## Important Notes
1. Existing special-access rows default to eligible for 5 and 10 MNX to preserve the behavior already shown to members.
2. The admin interface prevents saving enabled access with no selected reward tier.
3. No balances, profiles, or spin history rows are deleted or rewritten.
*/

ALTER TABLE public.special_spin_access
  ADD COLUMN IF NOT EXISTS eligible_5 boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS eligible_10 boolean NOT NULL DEFAULT true;

ALTER TABLE public.special_spin_access_audit
  ADD COLUMN IF NOT EXISTS eligible_5 boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS eligible_10 boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.admin_set_special_spin_access(
  p_profile_id uuid,
  p_enabled boolean,
  p_eligible_5 boolean,
  p_eligible_10 boolean,
  p_eligible_25 boolean,
  p_eligible_50 boolean,
  p_admin_label text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_existing public.special_spin_access%ROWTYPE;
  v_action text;
BEGIN
  SELECT * INTO v_existing
  FROM public.special_spin_access
  WHERE profile_id = p_profile_id;

  IF NOT FOUND THEN
    v_action := CASE WHEN p_enabled THEN 'enable' ELSE 'revoke' END;
    INSERT INTO public.special_spin_access
      (profile_id, eligible_5, eligible_10, eligible_25, eligible_50, enabled, granted_at, updated_at, granted_by)
    VALUES
      (p_profile_id, p_eligible_5, p_eligible_10, p_eligible_25, p_eligible_50, p_enabled, now(), now(), p_admin_label);
  ELSE
    IF v_existing.enabled = true AND p_enabled = false THEN
      v_action := 'revoke';
    ELSIF v_existing.enabled = false AND p_enabled = true THEN
      v_action := 'enable';
    ELSE
      v_action := 'modify';
    END IF;

    UPDATE public.special_spin_access
    SET eligible_5 = p_eligible_5,
        eligible_10 = p_eligible_10,
        eligible_25 = p_eligible_25,
        eligible_50 = p_eligible_50,
        enabled = p_enabled,
        updated_at = now(),
        granted_by = p_admin_label,
        granted_at = CASE WHEN p_enabled AND v_existing.granted_at IS NULL THEN now() ELSE v_existing.granted_at END
    WHERE profile_id = p_profile_id;
  END IF;

  INSERT INTO public.special_spin_access_audit
    (profile_id, action, eligible_5, eligible_10, eligible_25, eligible_50, enabled, actor)
  VALUES
    (p_profile_id, v_action, p_eligible_5, p_eligible_10, p_eligible_25, p_eligible_50, p_enabled, p_admin_label);

  RETURN jsonb_build_object('success', true, 'action', v_action);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_set_special_spin_access(uuid, boolean, boolean, boolean, boolean, boolean, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_get_special_spin_access(p_profile_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_row public.special_spin_access%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.special_spin_access WHERE profile_id = p_profile_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('enabled', false, 'eligible_5', false, 'eligible_10', false, 'eligible_25', false, 'eligible_50', false, 'exists', false);
  END IF;
  RETURN jsonb_build_object(
    'exists', true,
    'enabled', v_row.enabled,
    'eligible_5', v_row.eligible_5,
    'eligible_10', v_row.eligible_10,
    'eligible_25', v_row.eligible_25,
    'eligible_50', v_row.eligible_50,
    'granted_at', v_row.granted_at,
    'updated_at', v_row.updated_at,
    'granted_by', v_row.granted_by
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_get_special_spin_access(uuid) FROM PUBLIC, anon, authenticated;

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

  SELECT * INTO v_access FROM public.special_spin_access WHERE profile_id = p_profile_id;
  IF FOUND AND v_access.enabled THEN
    v_selected_tiers := (CASE WHEN v_access.eligible_5 THEN 1 ELSE 0 END)
      + (CASE WHEN v_access.eligible_10 THEN 1 ELSE 0 END)
      + (CASE WHEN v_access.eligible_25 THEN 1 ELSE 0 END)
      + (CASE WHEN v_access.eligible_50 THEN 1 ELSE 0 END);
    IF v_selected_tiers > 0 THEN v_config := 'special_custom'; END IF;
  END IF;

  FOR v_prize IN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 AS idx,
      CASE
        WHEN v_config = 'special_custom' AND prize_order = 6 AND v_access.eligible_5 THEN 1.0
        WHEN v_config = 'special_custom' AND prize_order = 7 AND v_access.eligible_10 THEN 1.0
        WHEN v_config = 'special_custom' AND prize_order = 8 AND v_access.eligible_25 THEN 1.0
        WHEN v_config = 'special_custom' AND prize_order = 9 AND v_access.eligible_50 THEN 1.0
        WHEN v_config <> 'normal' THEN 0.0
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
        WHEN v_config <> 'normal' THEN 0.0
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
    v_prize_index := v_prize.idx; v_prize_label := v_prize.label;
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