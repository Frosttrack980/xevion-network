/*
# Block mutations for banned profiles

1. Purpose
- Prevent a banned Telegram user from continuing to earn, swap, connect wallets, or request withdrawals by calling database functions directly.

2. Database changes
- Adds `public.reject_banned_profile_mutation()` as a trigger function.
- Adds a trigger on `public.profiles` that rejects updates to an already-banned profile.
- Allows only the transition from banned to unbanned so administrators can restore access.

3. Security
- The guard runs inside PostgreSQL and is independent of frontend controls.
- Profile updates made by SECURITY DEFINER functions are covered because their writes still execute the trigger.
- No columns or existing user data are deleted or changed.

4. Important notes
- Banning a profile remains allowed.
- Unbanning a profile remains allowed.
- Any operation that must update a banned profile before unbanning it is rejected with `USER_BANNED`.
*/

CREATE OR REPLACE FUNCTION public.reject_banned_profile_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.is_banned IS TRUE AND NEW.is_banned IS TRUE THEN
    RAISE EXCEPTION 'USER_BANNED';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS reject_banned_profile_mutation ON public.profiles;

CREATE TRIGGER reject_banned_profile_mutation
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.reject_banned_profile_mutation();