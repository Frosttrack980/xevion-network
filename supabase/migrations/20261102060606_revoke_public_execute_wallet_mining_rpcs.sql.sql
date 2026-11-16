/*
# Revoke direct public EXECUTE on wallet/mining RPC functions

## Purpose
Three SECURITY DEFINER RPC functions — `claim_mining`, `connect_wallet`, and
`disconnect_wallet` — were still EXECUTE-able by the `PUBLIC` role, which means
anyone holding the project's anon key (a public, non-secret value) could call
them directly through the PostgREST Data API and bypass the Telegram identity
verification that the `rpc` Edge Function enforces. An attacker who knew (or
guessed) a user's `profile_id` and `tg_id` could:
  - disconnect that user's wallet,
  - connect an attacker-controlled wallet to that user's profile,
  - trigger mining accruals.

The internal helper `accrue_mining_earnings` was already locked to
`service_role`/`postgres` only. This migration extends the same lockdown to the
three user-facing functions.

## Changes
1. `REVOKE EXECUTE` on `claim_mining(uuid, bigint)`, `connect_wallet(uuid, text, bigint)`,
   and `disconnect_wallet(uuid, bigint)` from `PUBLIC`, `anon`, and `authenticated`.
2. `GRANT EXECUTE` on the same three functions to `service_role` so the existing
   verified `rpc` Edge Function (which authenticates with the service role key)
   continues to work unchanged.
3. No changes to function bodies, mining calculations, wallet logic, balances,
   rewards, user data, or the Telegram verification flow.

## Security impact
- Direct callers using the anon or authenticated role now receive
  `42501 permission denied for function` and cannot reach the functions.
- The `rpc` Edge Function uses `SUPABASE_SERVICE_ROLE_KEY`, which still has
  EXECUTE, so the verified app path is unaffected.
*/

REVOKE EXECUTE ON FUNCTION public.claim_mining(uuid, bigint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.connect_wallet(uuid, text, bigint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.disconnect_wallet(uuid, bigint) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.claim_mining(uuid, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.connect_wallet(uuid, text, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.disconnect_wallet(uuid, bigint) TO service_role;
