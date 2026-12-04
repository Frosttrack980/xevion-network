/*
# Restore Admin Spin History Table Permissions & Indexing

## Purpose
`20261026061412_20261026062000_revoke_dangerous_table_privileges.sql` and
`20261203000000_fresh_deploy_permissions_and_rls_hardening.sql` explicitly
granted `service_role` table privileges across public tables, omitting
`public.spin_history`. Because `public.spin_history` has RLS enabled with
deny-all browser policies and `REVOKE ALL` from `anon, authenticated`,
environments without explicit `service_role` table grants block `admin-read`
queries against `spin_history`.

## Changes
1. Explicitly grants `ALL PRIVILEGES ON TABLE public.spin_history TO service_role;`
   while keeping `PUBLIC, anon, authenticated` revoked and RLS deny policies intact.
2. Adds a deterministic composite index on `(spun_at DESC, id DESC)` to support
   fast Admin Spin History pagination.
3. Does NOT delete, reset, overwrite, or recreate any existing `spin_history` rows.
*/

REVOKE ALL PRIVILEGES ON TABLE public.spin_history FROM PUBLIC, anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.spin_history TO service_role;

CREATE INDEX IF NOT EXISTS spin_history_spun_at_id_idx
  ON public.spin_history (spun_at DESC, id DESC);
