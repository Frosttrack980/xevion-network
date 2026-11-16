/*
# Count all completed spins

1. Purpose
- Make the Spin & Win total include both daily spins and bonus spins.
- Read the count from the complete spin history instead of the profile's regular-spin counter alone.

2. New Function
- `get_total_spin_count(p_profile_id, p_tg_id)`
  - Confirms the Telegram ID belongs to the requested profile.
  - Returns the number of completed rows in `spin_history`, including bonus spins.

3. Security
- The function uses `SECURITY DEFINER` with a fixed `public` search path.
- It returns zero only for a valid profile with no history and returns an authorization error for an invalid Telegram/profile pair.
- Execution is limited to the existing client roles `anon` and `authenticated`.

4. Important Notes
- No user data is deleted or changed.
- Existing spin history remains the source of truth for completed spins.
*/

CREATE OR REPLACE FUNCTION public.get_total_spin_count(
  p_profile_id uuid,
  p_tg_id bigint
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_total integer;
BEGIN
  PERFORM 1
  FROM public.profiles
  WHERE id = p_profile_id AND tg_id = p_tg_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT COUNT(*)::integer
  INTO v_total
  FROM public.spin_history
  WHERE profile_id = p_profile_id;

  RETURN v_total;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_total_spin_count(uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_total_spin_count(uuid, bigint) TO anon, authenticated;
