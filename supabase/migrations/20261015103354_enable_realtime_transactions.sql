/*
# Enable live recent activity updates

1. Modified Tables
- `public.transactions`
  - Add the existing transactions table to the Supabase Realtime publication so new user activity can reach the dashboard immediately.

2. User Experience
- The dashboard can receive newly created transactions without a manual page refresh.
- Existing transaction rows, columns, indexes, and data remain unchanged.

3. Security
- No RLS policies, grants, or table access rules are changed.
- The client subscription is filtered to the currently loaded profile ID.

4. Important Notes
- This migration is idempotent and only adds the table if it is not already published.
- Realtime delivery does not replace the existing database query; the dashboard still reloads the latest five rows after receiving an event.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'transactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.transactions;
  END IF;
END
$$;