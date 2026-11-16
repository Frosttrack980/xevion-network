-- Critical security fix: swap_settings had RLS disabled with full CRUD grants.
-- Anyone with the anon key could read, insert, update, or delete swap rates/fees.
-- The app only needs SELECT on this table (fetchSwapSettings reads the single row).

-- Enable RLS and lock the table down to SELECT-only for anon/authenticated.
ALTER TABLE public.swap_settings ENABLE ROW LEVEL SECURITY;

-- Revoke all write privileges from client roles; keep SELECT only.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES ON public.swap_settings FROM anon, authenticated;
GRANT SELECT ON public.swap_settings TO anon, authenticated;

-- Allow anyone to read the settings row (it is public configuration).
DROP POLICY IF EXISTS select_swap_settings ON public.swap_settings;
CREATE POLICY select_swap_settings ON public.swap_settings
  FOR SELECT TO anon, authenticated USING (true);

-- Deny all direct writes via RLS (no INSERT/UPDATE/DELETE policies).
-- service_role bypasses RLS so admin edge functions can still manage settings.