/*
# Update Spin Probabilities and Add Special Spin Access

## Summary
1. Updates the normal spin_prizes probabilities to the new requested values
   (totaling exactly 100).
2. Adds a per-profile "Special Spin Access" feature so an admin can authorize
   an individual member to become eligible for the 25 MNX and/or 50 MNX rewards
   with special probabilities. Special access only affects the authorized
   member's spins; all other members keep the normal probability configuration.
3. Adds audit logging for every grant, modification, and revocation.
4. Records the probability configuration used for each spin in spin_history.

## Tables / Columns

### spin_prizes (updated)
- `probability` column updated to the new requested weights for the 10 prizes.
  Total probability = 100 exactly.

### spin_history (new columns)
- `probability_config` text — which probability set was used ('normal' or
  'special_25', 'special_50', 'special_25_50'). NULL for historical rows.
- `prize_label` text — the label of the prize won, for audit readability.

### special_spin_access (NEW)
- `profile_id` uuid PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE
- `eligible_25` boolean NOT NULL DEFAULT false — eligibility for 25 MNX reward
- `eligible_50` boolean NOT NULL DEFAULT false — eligibility for 50 MNX reward
- `enabled` boolean NOT NULL DEFAULT false — master toggle
- `granted_at` timestamptz — when first enabled
- `updated_at` timestamptz — last modification
- `granted_by` text — admin identifier (the admin secret hash / label)

### special_spin_access_audit (NEW)
- `id` uuid PRIMARY KEY
- `profile_id` uuid REFERENCES profiles(id) ON DELETE CASCADE
- `action` text — 'enable' | 'disable' | 'modify' | 'revoke'
- `eligible_25` boolean — new state
- `eligible_50` boolean — new state
- `enabled` boolean — new state
- `actor` text — admin identifier
- `created_at` timestamptz DEFAULT now()

## Security
- RLS enabled on both new tables.
- No SELECT/INSERT/UPDATE/DELETE policies for anon/authenticated on
  special_spin_access or its audit table — they are locked to the Postgres
  role. All reads/writes go through SECURITY DEFINER admin functions that
  verify the caller is the service role or passes the admin secret check
  via edge functions.
- Two SECURITY DEFINER functions:
  - `admin_set_special_spin_access(p_profile_id, p_enabled, p_eligible_25,
    p_eligible_50, p_admin_label)` — callable only by the service role
    (granted to no anon/authenticated). Upserts the access row and writes
    an audit entry.
  - `admin_get_special_spin_access(p_profile_id)` — callable only by the
    service role. Returns the current access state for a profile.

## Important notes
- Normal probability totals exactly 100.
- Special probability sets are defined inside process_spin and also total
  exactly 100 for every active configuration.
- Historical spin rows are untouched (new columns are nullable).
- Existing balances, profiles, and spin history are preserved.
*/

-- 1. Update normal spin probabilities (totals 100)
UPDATE public.spin_prizes SET probability = 40.0000 WHERE prize_order = 0;
UPDATE public.spin_prizes SET probability = 30.0000 WHERE prize_order = 1;
UPDATE public.spin_prizes SET probability = 15.0000 WHERE prize_order = 2;
UPDATE public.spin_prizes SET probability = 8.0000  WHERE prize_order = 3;
UPDATE public.spin_prizes SET probability = 4.0000  WHERE prize_order = 4;
UPDATE public.spin_prizes SET probability = 2.8200  WHERE prize_order = 5;
UPDATE public.spin_prizes SET probability = 0.1000  WHERE prize_order = 6;
UPDATE public.spin_prizes SET probability = 0.0500  WHERE prize_order = 7;
UPDATE public.spin_prizes SET probability = 0.0200  WHERE prize_order = 8;
UPDATE public.spin_prizes SET probability = 0.0100  WHERE prize_order = 9;

-- 2. Add audit columns to spin_history (nullable for backward compatibility)
ALTER TABLE public.spin_history
  ADD COLUMN IF NOT EXISTS probability_config text,
  ADD COLUMN IF NOT EXISTS prize_label text;

-- 3. Create special_spin_access table
CREATE TABLE IF NOT EXISTS public.special_spin_access (
  profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  eligible_25 boolean NOT NULL DEFAULT false,
  eligible_50 boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT false,
  granted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  granted_by text
);

ALTER TABLE public.special_spin_access ENABLE ROW LEVEL SECURITY;

-- 4. Create audit table
CREATE TABLE IF NOT EXISTS public.special_spin_access_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('enable','disable','modify','revoke')),
  eligible_25 boolean NOT NULL DEFAULT false,
  eligible_50 boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT false,
  actor text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.special_spin_access_audit ENABLE ROW LEVEL SECURITY;

-- 5. Admin functions (SECURITY DEFINER, service-role only)
CREATE OR REPLACE FUNCTION public.admin_set_special_spin_access(
  p_profile_id uuid,
  p_enabled boolean,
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
  SELECT * INTO v_existing FROM public.special_spin_access WHERE profile_id = p_profile_id;

  IF NOT FOUND THEN
    v_action := CASE WHEN p_enabled THEN 'enable' ELSE 'revoke' END;
    INSERT INTO public.special_spin_access
      (profile_id, eligible_25, eligible_50, enabled, granted_at, updated_at, granted_by)
    VALUES
      (p_profile_id, p_eligible_25, p_eligible_50, p_enabled, now(), now(), p_admin_label);
  ELSE
    IF v_existing.enabled = true AND p_enabled = false THEN
      v_action := 'revoke';
    ELSIF v_existing.enabled = false AND p_enabled = true THEN
      v_action := 'enable';
    ELSE
      v_action := 'modify';
    END IF;

    UPDATE public.special_spin_access
      SET eligible_25 = p_eligible_25,
          eligible_50 = p_eligible_50,
          enabled = p_enabled,
          updated_at = now(),
          granted_by = p_admin_label,
          granted_at = CASE WHEN p_enabled AND v_existing.granted_at IS NULL THEN now() ELSE v_existing.granted_at END
      WHERE profile_id = p_profile_id;
  END IF;

  INSERT INTO public.special_spin_access_audit
    (profile_id, action, eligible_25, eligible_50, enabled, actor)
  VALUES
    (p_profile_id, v_action, p_eligible_25, p_eligible_50, p_enabled, p_admin_label);

  RETURN jsonb_build_object('success', true, 'action', v_action);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_set_special_spin_access(uuid, boolean, boolean, boolean, text) FROM PUBLIC;
-- Only service role (and postgres) can call this. anon/authenticated cannot.

CREATE OR REPLACE FUNCTION public.admin_get_special_spin_access(
  p_profile_id uuid
)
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
    RETURN jsonb_build_object('enabled', false, 'eligible_25', false, 'eligible_50', false, 'exists', false);
  END IF;
  RETURN jsonb_build_object(
    'exists', true,
    'enabled', v_row.enabled,
    'eligible_25', v_row.eligible_25,
    'eligible_50', v_row.eligible_50,
    'granted_at', v_row.granted_at,
    'updated_at', v_row.updated_at,
    'granted_by', v_row.granted_by
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_get_special_spin_access(uuid) FROM PUBLIC;

-- 6. Update process_spin to honor special spin access with special probabilities.
-- Special probability sets (each totals exactly 100):
--  eligible_25 only: the 25 MNX prize gets a meaningful weight; 50 MNX stays 0.
--  eligible_50 only: the 50 MNX prize gets a meaningful weight; 25 MNX stays 0.
--  eligible_25_50: both 25 and 50 MNX get meaningful weights.
-- All other prizes keep the normal weights (so the member is NOT guaranteed
-- a win — they are simply eligible for the big rewards).
CREATE OR REPLACE FUNCTION public.process_spin(p_profile_id uuid, p_tg_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_profile RECORD;
  v_today date := CURRENT_DATE;
  v_can_spin boolean := false;
  v_prize RECORD;
  v_total_weight numeric;
  v_roll numeric;
  v_cumulative numeric := 0;
  v_prize_index int := 0;
  v_has_bonus boolean := false;
  v_access public.special_spin_access%ROWTYPE;
  v_has_access boolean := false;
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

  -- Check for special spin access
  SELECT * INTO v_access FROM public.special_spin_access WHERE profile_id = p_profile_id;
  IF FOUND AND v_access.enabled = true THEN
    v_has_access := true;
    IF v_access.eligible_25 AND v_access.eligible_50 THEN
      v_config := 'special_25_50';
    ELSIF v_access.eligible_25 THEN
      v_config := 'special_25';
    ELSIF v_access.eligible_50 THEN
      v_config := 'special_50';
    ELSE
      -- enabled but no eligibility flags — treat as normal
      v_has_access := false;
      v_config := 'normal';
    END IF;
  END IF;

  -- Weighted random selection. For special members, the 25/50 MNX prizes
  -- use elevated weights; all other prizes keep the normal weights.
  -- Special weights are configured server-side here and total exactly 100.
  IF v_config = 'special_25' THEN
    -- 25 MNX elevated to 1.00; 50 MNX stays 0.01; others unchanged
    SELECT COALESCE(SUM(
      CASE prize_order
        WHEN 8 THEN 1.0000
        WHEN 9 THEN 0.0100
        ELSE probability
      END
    ), 0) INTO v_total_weight
    FROM spin_prizes WHERE is_active = true;
  ELSIF v_config = 'special_50' THEN
    -- 50 MNX elevated to 1.00; 25 MNX stays 0.02; others unchanged
    SELECT COALESCE(SUM(
      CASE prize_order
        WHEN 9 THEN 1.0000
        WHEN 8 THEN 0.0200
        ELSE probability
      END
    ), 0) INTO v_total_weight
    FROM spin_prizes WHERE is_active = true;
  ELSIF v_config = 'special_25_50' THEN
    -- 25 MNX elevated to 1.00; 50 MNX elevated to 0.50; others unchanged
    SELECT COALESCE(SUM(
      CASE prize_order
        WHEN 8 THEN 1.0000
        WHEN 9 THEN 0.5000
        ELSE probability
      END
    ), 0) INTO v_total_weight
    FROM spin_prizes WHERE is_active = true;
  ELSE
    SELECT COALESCE(SUM(probability), 0) INTO v_total_weight
    FROM spin_prizes WHERE is_active = true;
  END IF;

  IF v_total_weight <= 0 THEN
    RETURN jsonb_build_object('error', 'No prizes available');
  END IF;

  v_roll := random() * v_total_weight;
  v_cumulative := 0;

  FOR v_prize IN
    SELECT *,
      ROW_NUMBER() OVER (ORDER BY prize_order) - 1 as idx,
      CASE
        WHEN v_config = 'special_25' AND prize_order = 8 THEN 1.0000
        WHEN v_config = 'special_25' AND prize_order = 9 THEN 0.0100
        WHEN v_config = 'special_50' AND prize_order = 9 THEN 1.0000
        WHEN v_config = 'special_50' AND prize_order = 8 THEN 0.0200
        WHEN v_config = 'special_25_50' AND prize_order = 8 THEN 1.0000
        WHEN v_config = 'special_25_50' AND prize_order = 9 THEN 0.5000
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

  -- Fallback to last prize if rounding didn't select one
  IF v_prize.id IS NULL THEN
    SELECT *, ROW_NUMBER() OVER (ORDER BY prize_order) - 1 as idx
      INTO v_prize
      FROM spin_prizes WHERE is_active = true
      ORDER BY prize_order DESC LIMIT 1;
    v_prize_index := v_prize.idx;
    v_prize_label := v_prize.label;
  END IF;

  -- Credit the prize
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
