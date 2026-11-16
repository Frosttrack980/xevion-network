/*
# Bonus Spin Grants & Audit Log

## Summary
Adds an admin-managed bonus spins grant system. Admins can grant any number
of bonus spins to all members or to selected specific members, and can
revoke unused bonus spins. Every grant and revocation is recorded in an
audit log. Bonus spins granted here adjust the existing `profiles.bonus_spins`
counter that `process_spin` already consumes — no changes to the spin
probability logic, daily limit, or prize selection.

## Tables / Columns

### bonus_spin_grants (NEW)
- `id` uuid PRIMARY KEY
- `profile_id` uuid REFERENCES profiles(id) ON DELETE CASCADE
- `amount` int NOT NULL — number of spins granted in this grant (positive)
- `remaining` int NOT NULL — spins from this grant still unused
- `reason` text — optional admin note (e.g. "promo", "compensation")
- `granted_by` text — admin identifier
- `granted_at` timestamptz NOT NULL DEFAULT now()
- `revoked_at` timestamptz — NULL while active, set when fully revoked
- `is_active` boolean NOT NULL DEFAULT true — false once revoked

### bonus_spin_grant_audit (NEW)
- `id` uuid PRIMARY KEY
- `grant_id` uuid REFERENCES bonus_spin_grants(id) ON DELETE CASCADE
- `profile_id` uuid REFERENCES profiles(id) ON DELETE CASCADE
- `action` text NOT NULL CHECK (action IN ('grant','revoke','revoke_partial','bulk_grant'))
- `amount` int NOT NULL — amount involved in this audit event
- `remaining_after` int — remaining on the grant row after this event
- `reason` text
- `actor` text
- `created_at` timestamptz NOT NULL DEFAULT now()

## Functions (SECURITY DEFINER, service-role only)

### admin_grant_bonus_spins(p_profile_ids uuid[], p_amount int, p_reason text, p_actor text)
Grants `p_amount` bonus spins to each profile in `p_profile_ids`.
- Validates amount is a positive integer (<= 1000 per call per user).
- For each target, inserts a bonus_spin_grants row and increments
  profiles.bonus_spins by p_amount.
- Writes a 'grant' audit row per target (or 'bulk_grant' when more than one).
- Returns jsonb with success, granted_count, skipped_count.
- Passing an empty array returns an error.

### admin_revoke_bonus_spins(p_profile_id uuid, p_amount int, p_actor text)
Revokes up to `p_amount` unused bonus spins from a single profile.
- Decrements profiles.bonus_spins (floor 0) and reduces `remaining`
  on active grant rows, oldest first, until p_amount is satisfied or
  no remaining spins exist.
- Writes a 'revoke' or 'revoke_partial' audit row for each touched grant.
- Returns jsonb with success, revoked_count.

### admin_list_bonus_spin_grants(p_profile_id uuid)
Returns active grant rows + the profile's current bonus_spins balance.
Service-role only.

## Security
- RLS enabled on both new tables.
- No SELECT/INSERT/UPDATE/DELETE policies for anon/authenticated — the
  tables are locked to the Postgres role. All reads/writes go through
  the SECURITY DEFINER admin functions, callable only by the service role.
- REVOKE EXECUTE on all three functions FROM PUBLIC and FROM
  anon, authenticated.
- The existing `profiles.bonus_spins` column is still only mutated inside
  SECURITY DEFINER functions (process_spin + the new admin functions),
  so clients cannot set it directly.

## Important notes
- Standard Spin & Win probabilities, daily limit, prize selection, and
  special spin access behavior are all preserved.
- `process_spin` is unchanged — it already decrements profiles.bonus_spins.
  We only track the grant rows so admins can see and revoke unused spins.
- Existing profiles.bonus_spins values are preserved. New grants add to them.
- Grant amounts are capped at 1000 per user per call to prevent accidents.
*/

CREATE TABLE IF NOT EXISTS public.bonus_spin_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount int NOT NULL CHECK (amount > 0),
  remaining int NOT NULL CHECK (remaining >= 0),
  reason text,
  granted_by text,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  is_active boolean NOT NULL DEFAULT true
);

ALTER TABLE public.bonus_spin_grants ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_bonus_spin_grants_profile
  ON public.bonus_spin_grants (profile_id, granted_at DESC);

CREATE TABLE IF NOT EXISTS public.bonus_spin_grant_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grant_id uuid REFERENCES public.bonus_spin_grants(id) ON DELETE CASCADE,
  profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('grant','revoke','revoke_partial','bulk_grant')),
  amount int NOT NULL,
  remaining_after int,
  reason text,
  actor text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bonus_spin_grant_audit ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_bonus_spin_grant_audit_profile
  ON public.bonus_spin_grant_audit (profile_id, created_at DESC);

-- Lock down direct table access
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.bonus_spin_grants FROM anon, authenticated;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.bonus_spin_grant_audit FROM anon, authenticated;

-- Grant function: gives bonus spins to one or many profiles
CREATE OR REPLACE FUNCTION public.admin_grant_bonus_spins(
  p_profile_ids uuid[],
  p_amount int,
  p_reason text,
  p_actor text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id uuid;
  v_count int := 0;
  v_skipped int := 0;
  v_grant_id uuid;
  v_is_bulk boolean;
BEGIN
  IF p_profile_ids IS NULL OR array_length(p_profile_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('error', 'No profiles selected');
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be a positive number');
  END IF;
  IF p_amount > 1000 THEN
    RETURN jsonb_build_object('error', 'Cannot grant more than 1000 spins per user per call');
  END IF;

  v_is_bulk := array_length(p_profile_ids, 1) > 1;

  FOREACH v_id IN ARRAY p_profile_ids LOOP
    -- Confirm profile exists
    PERFORM 1 FROM public.profiles WHERE id = v_id;
    IF NOT FOUND THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.bonus_spin_grants (profile_id, amount, remaining, reason, granted_by)
    VALUES (v_id, p_amount, p_amount, p_reason, p_actor)
    RETURNING id INTO v_grant_id;

    UPDATE public.profiles
      SET bonus_spins = bonus_spins + p_amount
      WHERE id = v_id;

    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, reason, actor)
    VALUES (v_grant_id, v_id, CASE WHEN v_is_bulk THEN 'bulk_grant' ELSE 'grant' END, p_amount, p_amount, p_reason, p_actor);

    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'granted_count', v_count, 'skipped_count', v_skipped);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_grant_bonus_spins(uuid[], int, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_grant_bonus_spins(uuid[], int, text, text) FROM anon, authenticated;

-- Revoke function: removes unused bonus spins from a single profile, oldest grants first
CREATE OR REPLACE FUNCTION public.admin_revoke_bonus_spins(
  p_profile_id uuid,
  p_amount int,
  p_actor text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_target int;
  v_remaining_to_revoke int;
  v_row RECORD;
  v_take int;
  v_revoked int := 0;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('error', 'Amount must be a positive number');
  END IF;

  SELECT COALESCE(bonus_spins, 0) INTO v_target FROM public.profiles WHERE id = p_profile_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  v_remaining_to_revoke := LEAST(p_amount, v_target);
  IF v_remaining_to_revoke = 0 THEN
    RETURN jsonb_build_object('success', true, 'revoked_count', 0);
  END IF;

  FOR v_row IN
    SELECT id, remaining FROM public.bonus_spin_grants
    WHERE profile_id = p_profile_id AND is_active = true AND remaining > 0
    ORDER BY granted_at ASC
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining_to_revoke <= 0;
    v_take := LEAST(v_row.remaining, v_remaining_to_revoke);

    UPDATE public.bonus_spin_grants
      SET remaining = remaining - v_take,
          is_active = (remaining - v_take) > 0,
          revoked_at = CASE WHEN (remaining - v_take) = 0 THEN now() ELSE revoked_at END
      WHERE id = v_row.id;

    INSERT INTO public.bonus_spin_grant_audit (grant_id, profile_id, action, amount, remaining_after, actor)
    VALUES (v_row.id, p_profile_id, CASE WHEN v_take = v_row.remaining THEN 'revoke' ELSE 'revoke_partial' END, v_take, v_row.remaining - v_take, p_actor);

    v_revoked := v_revoked + v_take;
    v_remaining_to_revoke := v_remaining_to_revoke - v_take;
  END LOOP;

  UPDATE public.profiles
    SET bonus_spins = GREATEST(bonus_spins - v_revoked, 0)
    WHERE id = p_profile_id;

  RETURN jsonb_build_object('success', true, 'revoked_count', v_revoked);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_revoke_bonus_spins(uuid, int, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_revoke_bonus_spins(uuid, int, text) FROM anon, authenticated;

-- List function: returns active grants + current balance for a profile
CREATE OR REPLACE FUNCTION public.admin_list_bonus_spin_grants(
  p_profile_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_balance int;
  v_grants jsonb;
BEGIN
  SELECT COALESCE(bonus_spins, 0) INTO v_balance FROM public.profiles WHERE id = p_profile_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', g.id,
    'amount', g.amount,
    'remaining', g.remaining,
    'reason', g.reason,
    'granted_by', g.granted_by,
    'granted_at', g.granted_at,
    'is_active', g.is_active
  ) ORDER BY g.granted_at DESC), '[]'::jsonb) INTO v_grants
  FROM public.bonus_spin_grants g
  WHERE g.profile_id = p_profile_id;

  RETURN jsonb_build_object('balance', v_balance, 'grants', v_grants);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_list_bonus_spin_grants(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.admin_list_bonus_spin_grants(uuid) FROM anon, authenticated;
