/*
# Enable Real-Time Updates for Mining Plans (`investment_plans`)

1. Purpose
- Publishes `public.investment_plans` row changes through Supabase Realtime so open
  Telegram Mini App clients immediately reflect Admin plan status toggles (ON/OFF),
  renames, icons, prices, daily mining rates, and daily ROI updates without manual reloads.

2. Modified Tables
- `public.investment_plans`
  - Sets `REPLICA IDENTITY FULL` so `UPDATE` events include full row state.
  - Idempotently adds `public.investment_plans` to the `supabase_realtime` publication.

3. Security
- Existing read-only RLS policy and column/write revocations on `public.investment_plans`
  remain unchanged; clients continue fetching active/filtered plan data through the
  verified `public-catalog` Edge Function.
*/

ALTER TABLE public.investment_plans REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'investment_plans'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.investment_plans;
  END IF;
END
$$;
