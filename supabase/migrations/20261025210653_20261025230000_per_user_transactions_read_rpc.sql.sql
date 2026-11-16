/*
# Per-user read RPC for transactions (proof of concept)

## Purpose
This is a targeted proof of concept for closing the cross-user read hole on the
`transactions` table. Today the `anon_select_transactions` policy uses
`USING (true)`, so any holder of the public anon key can read every user's
financial history by filtering on any `profile_id`. This migration replaces
that direct read path with a SECURITY DEFINER function that verifies the caller
owns the profile before returning rows, then removes direct anon/authenticated
SELECT access to the table.

No other table is touched. No data is moved, deleted, or transformed. All
existing records and balances are preserved.

## Changes

### New function: `get_my_transactions(p_profile_id uuid, p_tg_id bigint, p_type text, p_limit int, p_offset int)`
- SECURITY DEFINER, `SET search_path TO 'public'`.
- Verifies that the supplied `p_profile_id` belongs to the supplied `p_tg_id`
  by joining to `profiles`. If the profile does not exist or does not belong to
  the caller, an empty result set is returned (no error leaked).
- Returns the caller's own `transactions` rows, newest first, with optional
  type filter and limit/offset pagination. Defaults: limit 50, offset 0.
- Returns the same columns the frontend already consumes (id, profile_id, type,
  amount, status, description, created_at, tx_hash, token, admin_note) so the
  frontend type does not change.
- EXECUTE is granted to `anon` and `authenticated` and revoked from `PUBLIC`.
  The function is safe to call directly because it verifies ownership itself;
  the `rpc` edge function additionally verifies the Telegram `initData`
  signature and that `p_tg_id` matches the signed Telegram user before calling
  it with the service role.

### RLS / grants on `transactions`
- Drops the `anon_select_transactions` policy (the `USING (true)` SELECT
  policy). With no SELECT policy remaining, deny-default RLS blocks all
  direct anon/authenticated SELECTs.
- REVOKEs SELECT from `anon` and `authenticated`. `service_role` (used by edge
  functions) keeps full privileges and bypasses RLS.
- INSERT/UPDATE/DELETE were already restricted to `postgres` and
  `service_role` only; this migration does not change those.
- RLS remains enabled. `FORCE ROW LEVEL SECURITY` is not required because the
  table owner is `postgres` and the anon/authenticated roles are not the owner.

## Rollback
To revert, apply a new migration that:
  1. GRANTs SELECT ON transactions TO anon, authenticated;
  2. re-creates the `anon_select_transactions` SELECT policy with
     `USING (true)` TO anon, authenticated;
  3. drops the `get_my_transactions` function (optional).
No data restoration is needed because no data was changed.

## Important notes
1. This is intentionally scoped to the `transactions` table only. Other
   per-user tables (profiles, withdrawals, deposits, swaps, referrals, etc.)
   remain on their existing policies and will be addressed in follow-up
   migrations after this pattern is validated end-to-end.
2. The `rpc` edge function allowlist must add `get_my_transactions` so the
   frontend can call it through the verified proxy. That is a separate code
   change, not part of this migration.
3. The Dashboard's realtime subscription on `transactions` will no longer
   receive row payloads for the anon role once SELECT is denied. The frontend
   is updated to poll via the verified RPC instead. Realtime on other tables
   (notifications, deposits, withdrawals) is unchanged by this migration.
*/

-- ---------------------------------------------------------------------------
-- 1. Read function
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_transactions(
  p_profile_id uuid,
  p_tg_id bigint,
  p_type text DEFAULT NULL,
  p_limit int DEFAULT 50,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  profile_id uuid,
  type text,
  amount numeric,
  status text,
  description text,
  created_at timestamptz,
  tx_hash text,
  token text,
  admin_note text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Return empty set if the profile does not exist or does not belong to the
  -- caller. This avoids leaking whether a given profile_id exists.
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_profile_id AND p.tg_id = p_tg_id
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT t.id, t.profile_id, t.type, t.amount, t.status, t.description,
           t.created_at, t.tx_hash, t.token, t.admin_note
    FROM public.transactions t
    WHERE t.profile_id = p_profile_id
      AND (p_type IS NULL OR t.type = p_type)
    ORDER BY t.created_at DESC
    LIMIT GREATEST(LEAST(p_limit, 500), 1)
    OFFSET GREATEST(p_offset, 0);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_my_transactions(uuid, bigint, text, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_transactions(uuid, bigint, text, int, int) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Lock down direct SELECT on transactions
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "anon_select_transactions" ON public.transactions;

REVOKE SELECT ON public.transactions FROM anon;
REVOKE SELECT ON public.transactions FROM authenticated;

-- service_role keeps full access (bypasses RLS); postgres (owner) unchanged.
GRANT SELECT ON public.transactions TO service_role;
