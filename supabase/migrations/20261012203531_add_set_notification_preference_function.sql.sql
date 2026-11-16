-- Add a SECURITY DEFINER function to let users update their own
-- notifications_enabled flag. The profiles table's column-level
-- privileges don't grant UPDATE on notifications_enabled to anon/authenticated,
-- so a direct .update() from the client is silently rejected.
-- This function verifies the caller's tg_id before updating.

CREATE OR REPLACE FUNCTION public.set_notification_preference(
  p_profile_id uuid,
  p_tg_id bigint,
  p_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_profile FROM profiles WHERE id = p_profile_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  IF v_profile.tg_id IS DISTINCT FROM p_tg_id THEN
    RETURN jsonb_build_object('error', 'Profile not found');
  END IF;

  UPDATE profiles
    SET notifications_enabled = p_enabled
    WHERE id = p_profile_id AND tg_id = p_tg_id;

  RETURN jsonb_build_object('success', true, 'notifications_enabled', p_enabled);
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_notification_preference(uuid, bigint, boolean) TO anon, authenticated;
