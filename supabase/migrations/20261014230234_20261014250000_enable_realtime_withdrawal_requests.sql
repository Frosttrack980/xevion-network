/*
# Enable live withdrawal request updates

1. Purpose
- Publishes withdrawal_requests row changes through Supabase Realtime so the app can refresh notification detail (e.g. corrected transaction hash) immediately.

2. Modified Tables
- `public.withdrawal_requests`
- Adds the existing table to the `supabase_realtime` publication.
- No columns, rows, or retention behavior are changed.

3. Security
- Realtime events remain filtered by the client subscription to the current profile ID.
- Existing access controls are unchanged.

4. Important Notes
- Idempotent: only adds the table when not already published.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'withdrawal_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.withdrawal_requests;
  END IF;
END
$$;
