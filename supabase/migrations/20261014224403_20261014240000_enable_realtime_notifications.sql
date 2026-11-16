/*
# Enable live notification updates

1. Purpose
- Publishes notification row changes through Supabase Realtime so the app can update immediately when a new notification is created or changed.

2. Modified Tables
- `public.notifications`
- Adds the existing notifications table to the `supabase_realtime` publication.
- No columns, rows, notification content, or retention behavior are changed.

3. Security
- Realtime events remain filtered by the client subscription to the current profile ID.
- Existing notification access controls and service-role delivery path are unchanged.

4. Important Notes
- This migration is idempotent and only adds the table when it is not already published.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END
$$;
