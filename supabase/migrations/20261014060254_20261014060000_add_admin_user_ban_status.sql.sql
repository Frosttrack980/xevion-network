/*
# Add admin-controlled user ban status

1. New columns
- `profiles.is_banned` (boolean, not null, default false): stores whether an account is blocked from using Mintrix.

2. Security
- Add `set_user_ban_status` as a SECURITY DEFINER function for the admin edge function.
- Revoke function execution from PUBLIC, anon, and authenticated roles.
- Grant execution only to service_role.
- The browser cannot directly update `profiles.is_banned`.

3. Behavior
- Banning a profile sets `is_banned` to true.
- Unbanning a profile sets `is_banned` to false.
- The function returns a generic error when the requested profile does not exist.
*/

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_banned boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.set_user_ban_status(
  p_profile_id uuid,
  p_is_banned boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET is_banned = p_is_banned
  WHERE id = p_profile_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'User not found');
  END IF;

  RETURN jsonb_build_object('success', true, 'is_banned', p_is_banned);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_user_ban_status(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_ban_status(uuid, boolean) TO service_role;
