/*
# Create unread welcome notifications for new profiles

1. Purpose
- Ensure every Telegram user receives the initial Mintrix welcome message when their profile is created.
- Keep the welcome notification unread until that user opens it or marks notifications as read.

2. Modified Data
- `notifications`
  - New rows are inserted for profiles created after this migration.
  - Existing notification rows are not changed.

3. Database Behavior
- Add a server-side trigger on `profiles` that creates one welcome notification after a new profile is inserted.
- Backfill the welcome notification for any existing profile that does not already have one.
- The trigger uses a fixed search path and runs with the database owner's permissions so the client cannot bypass notification access rules.

4. Security
- Direct anonymous notification inserts remain disabled.
- The trigger is not callable through normal client RPC execution.
- The trigger inserts only for the profile row created by the database operation.

5. Important Notes
- The welcome message is created once per profile and is unread by default because `read_at` is null.
- Existing welcome notifications, including their read state, are preserved.
*/

CREATE OR REPLACE FUNCTION public.create_welcome_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (profile_id, title, message, type)
  VALUES (
    NEW.id,
    'Welcome to Mintrix',
    'Your notifications will appear here. Stay tuned for rewards, updates, and account activity.',
    'info'
  );
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.create_welcome_notification() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'profiles_create_welcome_notification'
      AND tgrelid = 'public.profiles'::regclass
  ) THEN
    CREATE TRIGGER profiles_create_welcome_notification
    AFTER INSERT ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.create_welcome_notification();
  END IF;
END
$$;

INSERT INTO public.notifications (profile_id, title, message, type)
SELECT
  p.id,
  'Welcome to Mintrix',
  'Your notifications will appear here. Stay tuned for rewards, updates, and account activity.',
  'info'
FROM public.profiles p
WHERE NOT EXISTS (
  SELECT 1
  FROM public.notifications n
  WHERE n.profile_id = p.id
    AND n.title = 'Welcome to Mintrix'
);