/*
# Fix admin_set_special_spin_access to accept all four reward tiers

## Summary
The live process_spin honors eligible_5, eligible_10, eligible_25, and
eligible_50 columns on special_spin_access, and the admin edge function
already sends p_eligible_5 and p_eligible_10. But admin_set_special_spin_access
was never updated to accept those parameters, so every save from the admin
panel fails with a function-signature error and the 5/10 tiers can never be
granted. This updates the function signature and body to handle all four tiers.

## Modified Functions
- public.admin_set_special_spin_access — new params p_eligible_5, p_eligible_10;
  INSERT/UPDATE now set all four eligible_* columns.

## Security
- Still SECURITY DEFINER, service-role only. REVOKE FROM PUBLIC re-applied.
- No new grants.

## Important Notes
1. No data is lost; existing rows keep their eligible_5/eligible_10 values
   (already columns on the table).
2. The audit table already has eligible_25/eligible_50 columns; we add
   eligible_5/eligible_10 columns for completeness and record them.
*/

ALTER TABLE public.special_spin_access_audit
  ADD COLUMN IF NOT EXISTS eligible_5 boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS eligible_10 boolean NOT NULL DEFAULT false;

DROP FUNCTION IF EXISTS public.admin_set_special_spin_access(uuid, boolean, boolean, boolean, text);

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
  SELECT * INTO v_existing FROM public.special_spin_access WHERE profile_id = p_profile_id;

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

REVOKE EXECUTE ON FUNCTION public.admin_set_special_spin_access(uuid, boolean, boolean, boolean, boolean, boolean, text) FROM PUBLIC;

-- Also update admin_get_special_spin_access to return all four tiers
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

REVOKE EXECUTE ON FUNCTION public.admin_get_special_spin_access(uuid) FROM PUBLIC;